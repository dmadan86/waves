// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { EXPENSES, MEMBERS, seedGroup } from '../fixtures';

beforeAll(installDom);
const realConfirm = window.confirm;
afterEach(() => {
  window.confirm = realConfirm;
});

type Loader = () => Promise<{ default: React.ComponentType<Record<string, unknown>> }>;
const loaders = import.meta.glob('../../../src/app/**/page.tsx') as Record<string, Loader>;
async function open(route: string) {
  const Page = (await loaders[`../../../src/app${route}/page.tsx`]!()).default;
  return mount(<Page params={Promise.resolve(api.params)} searchParams={Promise.resolve({})} />);
}
const calls = (name: string) => api.calls.filter((c) => c.path === name);

describe('sign-in callback', () => {
  it('exchanges the code and goes home', async () => {
    window.history.pushState({}, '', '/auth/callback?code=abc123');
    api.handlers['auth.exchangeCodeForSession'] = () => ({ data: {}, error: null });
    await open('/auth/callback');
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/'));
    expect(calls('auth.exchangeCodeForSession')[0]!.args).toEqual(['abc123']);
  });

  it('says so when the provider sent an error', async () => {
    window.history.pushState({}, '', '/auth/callback?error=access_denied&error_description=Nope');
    await open('/auth/callback');
    expect((await screen.findAllByText(/Could not sign in|try again/i)).length).toBeGreaterThan(0);
    expect(api.router.replace).not.toHaveBeenCalled();
  });

  it('says so when no session came back', async () => {
    window.history.pushState({}, '', '/auth/callback');
    api.handlers['auth.getSession'] = () => ({ data: { session: null }, error: null });
    await open('/auth/callback');
    expect((await screen.findAllByText(/Could not sign in|try again/i)).length).toBeGreaterThan(0);
  });
});

describe('month drill', () => {
  it('lists the month’s bills', async () => {
    seedGroup();
    api.search = new URLSearchParams('month=2026-01-01&currency=INR');
    await open('/g/[groupId]/month');
    expect((await screen.findAllByText(/Dinner at Zeta/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Taxi to airport/).length).toBeGreaterThan(0);
  });

  it('can be narrowed to what is mine', async () => {
    seedGroup();
    api.search = new URLSearchParams('month=2026-01-01&currency=INR&scope=mine');
    const noMe = {
      ...EXPENSES[1]!,
      id: 'e3',
      currentVersion: {
        ...EXPENSES[1]!.currentVersion!,
        description: 'Cy and Bo lunch',
        payers: [{ member_id: 'm2', amount: '100' }],
        shares: [
          { member_id: 'm2', amount: '50' },
          { member_id: 'm3', amount: '50' },
        ],
      },
    };
    api.handlers.expenses = () => [...EXPENSES, noMe];
    await open('/g/[groupId]/month');
    expect((await screen.findAllByText(/Dinner at Zeta/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/Cy and Bo lunch/)).toBeNull();
  });
});

describe('departed member', () => {
  it('offers the bills the person was in, to re-split', async () => {
    seedGroup();
    const gone = { ...MEMBERS[2]!, left_at: '2026-01-06T00:00:00Z' };
    api.handlers.allMembers = () => [MEMBERS[0], MEMBERS[1], gone];
    api.handlers.expenses = () => EXPENSES;
    api.params = { ...api.params, memberId: 'm3' };
    await open('/g/[groupId]/departed/[memberId]');
    expect((await screen.findAllByText(/Dinner at Zeta/)).length).toBeGreaterThan(0);
  });
});

describe('delete account', () => {
  it('shows what would be erased before anything happens', async () => {
    seedGroup();
    api.handlers.erasurePreview = () => ({
      groups_count: 7,
      expenses_authored: 42,
      settlements_involved: 3,
      outstanding_currencies: ['INR'],
    });
    await open('/settings/delete-account');
    await waitFor(() => expect(document.body.textContent).toContain('42'));
    expect(document.body.textContent).toContain('INR');
    expect(calls('deleteMyAccount')).toHaveLength(0);
  });
});

describe('group settings', () => {
  it('renames the group and saves', async () => {
    seedGroup();
    api.handlers.updateGroup = () => ({});
    await open('/g/[groupId]/settings');
    const name = (await screen.findAllByRole('textbox'))[0] as HTMLInputElement;
    await waitFor(() => expect(name.value).toBe('Goa trip'));
    fireEvent.change(name, { target: { value: 'Goa 2026' } });
    fireEvent.click(screen.getAllByText('Save')[0]!);
    await waitFor(() => expect(JSON.stringify(calls('updateGroup'))).toContain('Goa 2026'));
  });

  it('asks before deleting for everybody, and does nothing on no', async () => {
    seedGroup();
    api.handlers.deleteGroup = () => ({});
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    window.confirm = ask;
    await open('/g/[groupId]/settings');
    fireEvent.click((await screen.findAllByText('Delete for everybody'))[0]!);
    expect(ask).toHaveBeenCalled();
    expect(calls('deleteGroup')).toHaveLength(0);
    ask.mockReturnValue(true as never);
    fireEvent.click(screen.getAllByText('Delete for everybody')[0]!);
    await waitFor(() => expect(calls('deleteGroup')).toHaveLength(1));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/groups'));
  });

  it('archives the group', async () => {
    seedGroup();
    api.handlers.updateGroup = () => ({});
    await open('/g/[groupId]/settings');
    fireEvent.click((await screen.findAllByText('Archive group'))[0]!);
    await waitFor(() => expect(calls('updateGroup').length).toBeGreaterThan(0));
  });
});

describe('expense page', () => {
  it('needs a second tap to delete, then goes back to the group', async () => {
    seedGroup();
    api.handlers.deleteExpense = () => ({});
    await open('/g/[groupId]/expense/[expenseId]');
    fireEvent.click((await screen.findAllByText('Delete'))[0]!);
    expect(calls('deleteExpense')).toHaveLength(0);
    fireEvent.click((await screen.findAllByText('Tap again to delete'))[0]!);
    await waitFor(() => expect(calls('deleteExpense')[0]?.args).toEqual(['e1']));
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/g/g1'));
  });
});
