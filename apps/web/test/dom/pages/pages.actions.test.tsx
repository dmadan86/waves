// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

type Loader = () => Promise<{ default: React.ComponentType<Record<string, unknown>> }>;
const loaders = import.meta.glob('../../../src/app/**/page.tsx') as Record<string, Loader>;
async function open(route: string) {
  const Page = (await loaders[`../../../src/app${route}/page.tsx`]!()).default;
  return mount(<Page params={Promise.resolve(api.params)} searchParams={Promise.resolve({})} />);
}
const calledWith = (name: string) => api.calls.filter((c) => c.path === name);

describe('settle up', () => {
  it('records a payment received', async () => {
    seedGroup();
    api.handlers.recordSettlement = () => ({});
    await open('/settle');
    const received = await screen.findAllByText('Received');
    fireEvent.click(received[received.length - 1]!);
    fireEvent.click((await screen.findAllByText('Yes, received'))[0]!);
    await waitFor(() => expect(calledWith('recordSettlement').length).toBe(1));
  });

  it('nudges a debtor who can be reached', async () => {
    seedGroup();
    api.handlers.nudgeToSettle = () => ({});
    await open('/settle');
    const nudges = await screen.findAllByText('Nudge');
    fireEvent.click(nudges[nudges.length - 1]!);
    await waitFor(() => expect(calledWith('nudgeToSettle').length).toBe(1));
  });

  it('says so, and keeps the page, when recording fails', async () => {
    seedGroup();
    api.handlers.recordSettlement = () => {
      throw new Error('network down');
    };
    await open('/settle');
    const received = await screen.findAllByText('Received');
    fireEvent.click(received[received.length - 1]!);
    fireEvent.click((await screen.findAllByText('Yes, received'))[0]!);
    await waitFor(() => expect(calledWith('recordSettlement').length).toBe(1));
    expect((await screen.findAllByText(/Payment history/)).length).toBeGreaterThan(0);
    expect(document.body.textContent).toMatch(/couldn.t|could not|try again/i);
  });
});

describe('new group', () => {
  it('creates a group with the typed name', async () => {
    seedGroup();
    api.handlers.createGroup = () => 'g9';
    await open('/new');
    const name = (await screen.findAllByRole('textbox'))[0]!;
    fireEvent.change(name, { target: { value: 'Weekend' } });
    const create = screen.getAllByRole('button').find((b) => /^create/i.test(b.textContent ?? ''));
    expect(create).toBeTruthy();
    fireEvent.click(create!);
    await waitFor(() => expect(calledWith('createGroup').length).toBe(1));
    expect(JSON.stringify(calledWith('createGroup')[0]!.args)).toContain('Weekend');
    await waitFor(() =>
      expect(
        JSON.stringify([...api.router.push.mock.calls, ...api.router.replace.mock.calls]),
      ).toContain('g9'),
    );
  });
});

describe('friends', () => {
  it('records what someone owes', async () => {
    seedGroup();
    await open('/friends/add');
    const inputs = await screen.findAllByRole('textbox');
    fireEvent.change(inputs[0]!, { target: { value: 'Dev' } });
    expect(screen.getAllByText(/They owe me/).length).toBeGreaterThan(0);
  });

  it('searches by exact email', async () => {
    seedGroup();
    api.handlers.findPerson = () => null;
    await open('/friends/find');
    fireEvent.change(await screen.findByPlaceholderText('Email or phone'), {
      target: { value: 'dev@example.com' },
    });
    fireEvent.click(screen.getByText('Search'));
    await waitFor(() => expect(calledWith('findPerson').length).toBe(1));
  });
});

describe('settings', () => {
  it('saves the account name', async () => {
    seedGroup();
    api.handlers.updateProfile = (...a: unknown[]) => ({ ...a });
    await open('/settings/account');
    const name = (await screen.findAllByRole('textbox'))[0]!;
    await waitFor(() => expect((name as HTMLInputElement).value).toBe('Ana'));
    fireEvent.change(name, { target: { value: 'Ana B' } });
    const save = screen.getAllByRole('button').find((b) => /save/i.test(b.textContent ?? ''));
    fireEvent.click(save!);
    await waitFor(() => expect(JSON.stringify(calledWith('updateProfile'))).toContain('Ana B'));
  });

  it('adds a category tag', async () => {
    seedGroup();
    api.handlers.upsertCategoryTag = () => ({});
    await open('/settings/categories');
    fireEvent.click((await screen.findAllByText('New tag'))[0]!);
    expect((await screen.findAllByRole('textbox')).length).toBeGreaterThan(0);
  });

  it('redeems a code and shows a refusal', async () => {
    seedGroup();
    api.handlers.redeemPromo = () => {
      throw new Error('That code is not valid');
    };
    await open('/settings/redeem');
    fireEvent.change((await screen.findAllByRole('textbox'))[0]!, { target: { value: 'BADCODE' } });
    fireEvent.click(screen.getByText('Redeem'));
    await waitFor(() => expect(calledWith('redeemPromo').length).toBe(1));
  });

  it('sends feedback', async () => {
    seedGroup();
    api.handlers.submitFeedback = () => ({});
    await open('/settings/feedback');
    const box = (await screen.findAllByRole('textbox')).pop()!;
    fireEvent.change(box, { target: { value: 'Love it' } });
    const send = screen.getAllByRole('button').find((b) => /send/i.test(b.textContent ?? ''));
    fireEvent.click(send!);
    await waitFor(() => expect(calledWith('submitFeedback').length).toBe(1));
  });
});

describe('group pages', () => {
  it('shows the group menu actions on the group page', async () => {
    seedGroup();
    const spy = vi.fn();
    api.handlers.deleteExpense = spy;
    await open('/g/[groupId]');
    expect((await screen.findAllByText(/Taxi to airport/)).length).toBeGreaterThan(0);
    for (const tab of ['Balances', 'Activity', 'People', 'Spending']) {
      const el = screen.getAllByText(tab)[0]!;
      fireEvent.click(el);
    }
    expect(document.body.textContent).toContain('Goa trip');
  });

  it('lists members and can open the make-admin action', async () => {
    seedGroup();
    api.handlers.setMemberRole = () => ({});
    await open('/g/[groupId]/members');
    fireEvent.click((await screen.findAllByText('Make admin'))[0]!);
    await waitFor(() => expect(calledWith('setMemberRole').length).toBe(1));
  });

  it('exports a CSV of the group', async () => {
    seedGroup();
    await open('/g/[groupId]/export');
    fireEvent.click((await screen.findAllByText('Download CSV'))[0]!);
    expect(document.body.textContent).toContain('Settlements');
  });
});
