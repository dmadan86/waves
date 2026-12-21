// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/departed/[memberId]/page')).default;
  return mount(<Page />);
}

const calls = (name: string) => api.calls.filter((c) => c.path === name);
const button = (re: RegExp) =>
  screen.getAllByRole('button').find((b) => re.test(b.textContent ?? '')) as HTMLButtonElement;

function seed(role = 'admin') {
  seedGroup();
  api.params = { ...api.params, memberId: 'm2' };
  api.handlers.allMembers = () =>
    MEMBERS.map((m) =>
      m.id === 'm2'
        ? { ...m, left_at: '2026-01-05T00:00:00Z' }
        : m.id === 'm1'
          ? { ...m, role }
          : m,
    );
}

describe('a departed member’s bills', () => {
  it('re-splits the chosen bill, then undoes it', async () => {
    seed();
    api.handlers.resplitDeparted = () => ({ batchId: 'b1', count: 1 });
    api.handlers.undoResplit = () => ({ restored: 1 });
    await open();
    expect(await screen.findByText("Bo's bills")).toBeTruthy();
    expect(screen.getByText('Dinner at Zeta')).toBeTruthy();
    const apply = button(/^Re-split/);
    expect(apply.disabled).toBe(true);
    fireEvent.click(screen.getByText('Select all'));
    await waitFor(() => expect(button(/^Re-split 1 bills$/).disabled).toBe(false));
    fireEvent.click(screen.getByText('Select all'));
    await waitFor(() => expect(button(/^Re-split 0 bills$/)).toBeTruthy());
    fireEvent.click(screen.getByText('Dinner at Zeta'));
    for (const mode of [
      /^Leave as is$/,
      /^Split the whole bill equally$/,
      /^Share their part equally$/,
    ]) {
      fireEvent.click(button(mode));
    }
    fireEvent.click(button(/^Re-split 1 bills$/));
    await waitFor(() => expect(calls('resplitDeparted')).toHaveLength(1));
    const [group, member, items] = calls('resplitDeparted')[0]!.args as [string, string, unknown[]];
    expect([group, member, items.length]).toEqual(['g1', 'm2', 1]);
    expect(await screen.findByText(/Re-split 1 bills\./)).toBeTruthy();
    fireEvent.click(button(/^Undo$/));
    expect(await screen.findByText('Restored 1 bills.')).toBeTruthy();
  });

  it('shows a failed undo', async () => {
    seed();
    api.handlers.resplitDeparted = () => ({ batchId: 'b1', count: 1 });
    api.handlers.undoResplit = () => {
      throw new Error('no');
    };
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(screen.getByText('Dinner at Zeta'));
    fireEvent.click(button(/^Re-split 1 bills$/));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByText(/couldn.t|could not|try again/i)).toBeTruthy();
  });

  it('reports a refused re-split', async () => {
    seed();
    api.handlers.resplitDeparted = () => {
      throw new Error('no');
    };
    await open();
    await screen.findByText('Dinner at Zeta');
    fireEvent.click(screen.getByText('Dinner at Zeta'));
    fireEvent.click(button(/^Re-split 1 bills$/));
    expect(await screen.findByText(/couldn.t|could not|try again/i)).toBeTruthy();
  });

  it('tells a non-admin only an admin can re-split', async () => {
    seed('member');
    await open();
    expect(await screen.findByText('Only an admin can re-split.')).toBeTruthy();
  });

  it('says when the person is not in the group', async () => {
    seed();
    api.params = { ...api.params, memberId: 'nobody' };
    await open();
    expect(await screen.findByText('This person is not in the group.')).toBeTruthy();
  });

  it('says there is nothing to move', async () => {
    seed();
    api.handlers.expenses = () => [];
    await open();
    expect(await screen.findByText('No bills have a share to move.')).toBeTruthy();
  });

  it('shows a load error', async () => {
    seed();
    api.handlers.expenses = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });
});
