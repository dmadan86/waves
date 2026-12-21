// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { EXPENSES, GROUP, MEMBERS, SETTLEMENTS, seedGroup } from '../fixtures';

beforeAll(installDom);
afterEach(() => vi.restoreAllMocks());

async function open() {
  const Page = (await import('../../../src/app/settle/page')).default;
  return mount(<Page />);
}
const called = (p: string) => api.calls.filter((c) => c.path === p);
const text = () => document.body.textContent ?? '';

/** An expense paid by one member and split equally among others. */
function bill(id: string, payer: string, amount: number, on: string[], over: object = {}) {
  const each = amount / on.length;
  return {
    ...EXPENSES[0],
    id,
    currentVersion: {
      ...EXPENSES[0]!.currentVersion,
      id: `v-${id}`,
      description: `Bill ${id}`,
      amount: String(amount),
      payers: [{ member_id: payer, amount: String(amount) }],
      shares: on.map((m) => ({ member_id: m, amount: String(each) })),
      ...over,
    },
  };
}
const settlement = (id: string, from: string, to: string, status: string, at = '05') => ({
  ...SETTLEMENTS[0],
  id,
  from_member_id: from,
  to_member_id: to,
  status,
  initiated_at: `2026-01-${at}T10:00:00Z`,
});

describe('settle page', () => {
  it('says when the groups cannot load', async () => {
    api.handlers.myGroups = () => {
      throw new Error('down');
    };
    await open();
    await waitFor(() => expect(document.querySelector('p.error')).toBeTruthy());
  });

  it('says there are no groups', async () => {
    api.handlers.myGroups = () => [];
    await open();
    await waitFor(() => expect(text()).toMatch(/group/i));
    expect(document.querySelector('.chip')).toBeNull();
  });

  it('switches between groups and says a square group is settled', async () => {
    seedGroup();
    const other = { ...GROUP, id: 'g2', name: '', cover_emoji: null };
    api.handlers.myGroups = () => [GROUP, other];
    api.handlers.membersByGroup = () =>
      new Map([
        ['g1', MEMBERS],
        ['g2', MEMBERS],
      ]);
    api.handlers.expenses = (id: unknown) => (id === 'g2' ? [] : EXPENSES);
    api.handlers.settlements = (id: unknown) => (id === 'g2' ? [] : SETTLEMENTS);
    api.search = new URLSearchParams('group=g1');
    await open();
    const chips = await screen.findAllByRole('button', { pressed: false });
    const pick = chips.find((c) => c.textContent === 'Pick a group')!;
    fireEvent.click(pick);
    await screen.findByText("Everyone's square here. Nothing to settle.");
    expect(pick.getAttribute('aria-pressed')).toBe('true');
  });

  it('tells a name-only member has no inbox, and treats the daily limit as nudged', async () => {
    seedGroup();
    api.handlers.settlements = () => [];
    api.handlers.nudgeToSettle = () => {
      throw new Error('NUDGE_RATE_LIMIT');
    };
    await open();
    await screen.findByText('Owes you');
    const nudges = screen.getAllByText('Nudge');
    // Bo, then Cy (a ghost) — order follows the ledger, so find by row.
    const rowOf = (name: string) =>
      nudges.find((b) => b.closest('.item')?.textContent?.includes(name))!;
    fireEvent.click(rowOf('Cy'));
    await screen.findByText('Add Cy’s email or phone to nudge them.');
    expect(screen.getByText('Invite Cy').getAttribute('href')).toBe('/g/g1/invite');
    expect(called('nudgeToSettle')).toHaveLength(0);
    fireEvent.click(rowOf('Bo'));
    await screen.findByText('Nudged');
    expect(called('nudgeToSettle')[0]!.args[0]).toMatchObject({ toMemberId: 'm2' });
  });

  it('reports a nudge that failed for another reason', async () => {
    seedGroup();
    api.handlers.settlements = () => [];
    api.handlers.nudgeToSettle = () => {
      throw new Error('boom');
    };
    await open();
    await screen.findByText('Owes you');
    const bo = screen
      .getAllByText('Nudge')
      .find((b) => b.closest('.item')?.textContent?.includes('Bo'))!;
    fireEvent.click(bo);
    await waitFor(() => expect(document.querySelector('p.error')).toBeTruthy());
    expect(screen.queryByText('Nudged')).toBeNull();
  });

  it('records a part payment received, refusing more than owed', async () => {
    seedGroup();
    api.handlers.settlements = () => [];
    api.handlers.recordSettlement = () => ({});
    await open();
    await screen.findByText('Owes you');
    const bo = screen
      .getAllByText('Received')
      .find((b) => b.closest('.item')?.textContent?.includes('Bo'))!;
    fireEvent.click(bo);
    const input = await screen.findByRole('textbox', { name: 'Amount' });
    fireEvent.change(input, { target: { value: '99999' } });
    expect(text()).toMatch(/More than the .* owed/);
    const yes = screen.getByText('Yes, received') as HTMLButtonElement;
    expect(yes.disabled).toBe(true);
    fireEvent.change(input, { target: { value: '10' } });
    fireEvent.click(yes);
    await waitFor(() => expect(called('recordSettlement')).toHaveLength(1));
    expect(
      JSON.stringify(called('recordSettlement')[0]!.args, (_k, v) =>
        typeof v === 'bigint' ? v.toString() : v,
      ),
    ).toContain('1000');
  });

  it('settles what I owe with a pay link, a part amount and a failed record', async () => {
    seedGroup();
    const members = MEMBERS.map((m) =>
      m.id === 'm2'
        ? {
            ...m,
            profile: { ...m.profile!, payment_rail: 'upi', payment_handle: 'bo@upi' },
          }
        : m,
    );
    api.handlers.membersByGroup = () => new Map([['g1', members]]);
    api.handlers.expenses = () => [bill('x1', 'm2', 60000, ['m1', 'm2'])];
    api.handlers.settlements = () => [];
    let fail = true;
    api.handlers.recordSettlement = () => {
      if (fail) {
        fail = false;
        throw new Error('down');
      }
      return {};
    };
    await open();
    await screen.findByText('You owe');
    fireEvent.click(screen.getByRole('button', { name: 'Settle up' }));
    await screen.findByText('How did you pay?');
    const link = screen.getByText(/^Open /).closest('a')!;
    expect(link.getAttribute('href')).toMatch(/^upi:\/\/pay\?.*bo%40upi|^upi:\/\/pay\?.*bo@upi/);
    const amount = screen.getByRole('textbox', { name: 'Amount' });
    fireEvent.change(amount, { target: { value: '100' } });
    expect(text()).toMatch(/left/);
    fireEvent.change(amount, { target: { value: '9999' } });
    expect((screen.getByText('Mark as paid') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(amount, { target: { value: '100' } });
    fireEvent.click(screen.getByText('Mark as paid'));
    await waitFor(() => expect(document.querySelector('.settle-form p.error')).toBeTruthy());
    const firstKey = (called('recordSettlement')[0]!.args[0] as { clientMutationId: string })
      .clientMutationId;
    fireEvent.click(screen.getByText('Mark as paid'));
    await waitFor(() => expect(called('recordSettlement')).toHaveLength(2));
    const second = called('recordSettlement')[1]!.args[0] as {
      clientMutationId: string;
      toMemberId: string;
      rail: string;
    };
    expect(second.clientMutationId).toBe(firstKey);
    expect(second).toMatchObject({ toMemberId: 'm2', rail: 'upi' });
    await waitFor(() => expect(screen.queryByText('How did you pay?')).toBeNull());
  });

  it('cancels the form, and says a payee has no handle on a rail that needs one', async () => {
    seedGroup();
    api.handlers.expenses = () => [bill('x1', 'm2', 60000, ['m1', 'm2'])];
    api.handlers.settlements = () => [];
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Settle up' }));
    const select = (await screen.findByRole('combobox')) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'upi' } });
    expect(text()).toContain("Bo hasn't shared how they're paid");
    fireEvent.click(
      within(document.querySelector('.settle-form') as HTMLElement).getByText('Cancel'),
    );
    expect(screen.queryByText('How did you pay?')).toBeNull();
  });

  it('confirms, disputes, withdraws and confirms all, asking first', async () => {
    seedGroup();
    api.handlers.expenses = () => [];
    api.handlers.settlements = () => [
      settlement('a', 'm2', 'm1', 'initiated', '05'),
      settlement('b', 'm3', 'm1', 'initiated', '06'),
      settlement('c', 'm1', 'm2', 'initiated', '07'),
      settlement('d', 'm2', 'm3', 'initiated', '08'),
    ];
    const ask = vi.fn(() => true);
    window.confirm = ask;
    await open();
    await screen.findByText('Waiting to be confirmed');
    ask.mockReturnValueOnce(false);
    fireEvent.click(screen.getAllByText('It never arrived')[0]!);
    expect(called('disputeSettlement')).toHaveLength(0);
    ask.mockReturnValueOnce(true);
    fireEvent.click(screen.getAllByText('It never arrived')[0]!);
    await waitFor(() => expect(called('disputeSettlement')).toHaveLength(1));
    ask.mockReturnValueOnce(true);
    fireEvent.click(await screen.findByText('Withdraw'));
    await waitFor(() => expect(called('cancelSettlement')[0]!.args[0]).toBe('c'));
    fireEvent.click(screen.getAllByText('Confirm it reached you')[0]!);
    await waitFor(() => expect(called('confirmSettlement')).toHaveLength(1));
    expect(text()).toContain('Waiting for Bo to confirm');
    ask.mockReturnValueOnce(true);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm all (2)' }));
    await waitFor(() => expect(called('confirmSettlement')).toHaveLength(3));
  });

  it('reports a refused answer and keeps the row', async () => {
    seedGroup();
    api.handlers.expenses = () => [];
    api.handlers.settlements = () => [settlement('a', 'm2', 'm1', 'initiated')];
    api.handlers.confirmSettlement = () => {
      throw new Error('nope');
    };
    await open();
    fireEvent.click(await screen.findByText('Confirm it reached you'));
    await waitFor(() => expect(document.querySelector('p.error')).toBeTruthy());
    expect(screen.getByText('Confirm it reached you')).toBeTruthy();
  });

  it('shows debts between others, unsimplified, and pages a long history', async () => {
    seedGroup();
    api.handlers.membersByGroup = () => new Map([['g1', MEMBERS]]);
    api.handlers.myGroups = () => [{ ...GROUP, simplify_debts: false }];
    api.handlers.expenses = () => [bill('x1', 'm2', 60000, ['m2', 'm3'])];
    api.handlers.settlements = () =>
      ['01', '02', '03', '04', '05', '06', '07'].map((d, i) =>
        settlement(`h${i}`, 'm2', 'm3', i % 2 ? 'confirmed' : 'disputed', d),
      );
    await open();
    await screen.findByText('Between other people');
    expect(screen.getAllByText('Bo paid Cy')).toHaveLength(5);
    fireEvent.click(screen.getByText('Show all'));
    await screen.findByText('Show less');
    expect(screen.getAllByText('Bo paid Cy')).toHaveLength(7);
  });

  it('holds a debt in a currency with no rate in a converting group', async () => {
    seedGroup();
    api.handlers.myGroups = () => [{ ...GROUP, convert_to_group_currency: true }];
    api.handlers.expenses = () => [
      bill('usd', 'm2', 6000, ['m1', 'm2'], { currency: 'USD', fx: null }),
      bill('usd2', 'm1', 6000, ['m1', 'm3'], { currency: 'USD', fx: null }),
    ];
    api.handlers.settlements = () => [];
    await open();
    await screen.findAllByText(/No rate yet/);
    const links = screen.getAllByText('Open bill').map((a) => a.getAttribute('href'));
    expect(links).toContain('/g/g1/expense/usd');
    expect(screen.queryByRole('button', { name: 'Settle up' })).toBeNull();
  });
});
