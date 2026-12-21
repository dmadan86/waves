// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, MEMBERS, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/page')).default;
  return mount(<Page params={Promise.resolve({ groupId: 'g1' })} />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const tab = (name: string) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });

const activity = (over: Record<string, unknown>) => ({
  id: 'a1',
  group_id: 'g1',
  actor_member_id: 'm1',
  actor: { id: 'm1', profile_id: 'p1', ghost_name: null, profile: { display_name: 'Ana' } },
  verb: 'added',
  object_type: 'expense',
  object_id: 'e1',
  payload: { amount: '90000', currency: 'INR' },
  created_at: '2026-01-03T10:00:00Z',
  ...over,
});

describe('group page', () => {
  it('sends a company to its own screens', async () => {
    seedGroup();
    api.handlers.group = () => ({ ...GROUP, type: 'company', members: MEMBERS });
    await open();
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/c/g1'));
  });

  it('says it could not load', async () => {
    seedGroup();
    api.handlers.group = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });

  it('filters rows, deletes one with undo, and duplicates from the row menu', async () => {
    seedGroup();
    await open();
    expect(await screen.findByText('Dinner at Zeta')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Others' }));
    await waitFor(() => expect(screen.queryByText('Dinner at Zeta')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Mine' }));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    await screen.findByText('Dinner at Zeta');

    const menu = screen.getByRole('button', { name: 'More actions for Dinner at Zeta' });
    fireEvent.click(menu);
    expect(screen.getByRole('menu')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.click(menu);
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    fireEvent.click(menu);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    expect(api.router.push).toHaveBeenCalledWith('/g/g1/add?from=e1');

    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }));
    await waitFor(() => expect(calls('deleteExpense')[0]!.args).toEqual(['e1']));
    await waitFor(() => expect(screen.queryByText('Dinner at Zeta')).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(calls('restoreExpense')[0]!.args).toEqual(['e1']));
    expect(await screen.findByText('Dinner at Zeta')).toBeTruthy();
  });

  it('says so when a delete fails', async () => {
    seedGroup();
    api.handlers.deleteExpense = () => {
      throw new Error('no');
    };
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(screen.getByRole('button', { name: 'More actions for Taxi to airport' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Delete/ }));
    expect(await screen.findByText('That did not work. Please try again.')).toBeTruthy();
    expect(screen.getByText('Taxi to airport')).toBeTruthy();
  });

  it('shows the activity feed and its failure', async () => {
    seedGroup();
    api.handlers.groupActivity = () => [
      activity({}),
      activity({
        id: 'a2',
        verb: 'joined',
        object_type: 'member',
        object_id: 'm2',
        created_at: null,
        payload: {},
      }),
    ];
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(tab('Activity'));
    await waitFor(() => expect(document.querySelector('a[href*="/expense/e1"]')).toBeTruthy());
  });

  it('shows the activity tab as unavailable when its read fails', async () => {
    seedGroup();
    api.handlers.groupActivity = () => {
      throw new Error('x');
    };
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(tab('Activity'));
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });
});
