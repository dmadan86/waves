// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { seedGroup } from '../fixtures';

beforeAll(installDom);

const now = new Date().toISOString();
const entry = (over: Record<string, unknown>) => ({
  id: 'a1',
  group_id: 'g1',
  actor_member_id: 'm2',
  actor: { id: 'm2', profile_id: 'p2', ghost_name: null, profile: { display_name: 'Bo' } },
  verb: 'added',
  object_type: 'expense',
  object_id: 'e1',
  payload: { description: 'Dinner' },
  created_at: now,
  group: { id: 'g1', name: 'Goa trip' },
  ...over,
});

async function open() {
  const Page = (await import('../../../src/app/activity/page')).default;
  return mount(<Page />);
}

describe('activity feed', () => {
  it('shows the empty state', async () => {
    seedGroup();
    api.handlers.recentActivity = () => [];
    await open();
    expect(await screen.findByText('Nothing has happened yet.')).toBeTruthy();
  });

  it('heads today, links expense rows, filters by group and date, and restores', async () => {
    seedGroup();
    api.handlers.recentActivity = () => [
      entry({}),
      entry({ id: 'a2', verb: 'deleted', object_id: 'e2', payload: { description: 'Taxi' } }),
      entry({
        id: 'a3',
        group_id: 'g2',
        group: { id: 'g2', name: ' ' },
        verb: 'joined',
        object_type: 'member',
        object_id: null,
        payload: {},
        created_at: '2025-06-01T10:00:00Z',
      }),
    ];
    api.handlers.restoreExpense = () => ({});
    await open();
    expect(await screen.findByText('Bo added Dinner')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Today' })).toBeTruthy();
    expect(screen.getByText('Bo added Dinner').closest('a')?.getAttribute('href')).toBe(
      '/g/g1/expense/e1',
    );
    expect(screen.getByText('Bo joined').closest('a')).toBeNull();

    const [datePick, groupPick] = screen.getAllByRole('combobox');
    expect(groupPick!.textContent).toContain('a group');
    fireEvent.change(groupPick!, { target: { value: 'g2' } });
    expect(screen.queryByText('Bo added Dinner')).toBeNull();
    expect(screen.getByText('Bo joined')).toBeTruthy();
    fireEvent.change(datePick!, { target: { value: 'today' } });
    expect(screen.getByText('Nothing matches these filters.')).toBeTruthy();
    fireEvent.change(groupPick!, { target: { value: '' } });
    fireEvent.change(datePick!, { target: { value: 'range' } });
    const dates = document.querySelectorAll('input[type="date"]');
    expect(dates).toHaveLength(2);
    fireEvent.change(dates[0]!, { target: { value: '2025-05-01' } });
    fireEvent.change(dates[1]!, { target: { value: '2025-07-01' } });
    expect(screen.getByText('Bo joined')).toBeTruthy();
    expect(screen.queryByText('Bo added Dinner')).toBeNull();
    fireEvent.change(datePick!, { target: { value: 'all' } });

    fireEvent.click(screen.getByText('Restore'));
    await waitFor(() => expect(screen.queryByText('Restore')).toBeNull());
    expect(api.calls.find((c) => c.path === 'restoreExpense')?.args[0]).toBe('e2');
  });

  it('keeps the plain feed when the extras fail, and reports a failed restore', async () => {
    seedGroup();
    api.handlers.recentActivity = () => [entry({ verb: 'deleted', payload: {} })];
    api.handlers.membersByGroup = () => {
      throw new Error('x');
    };
    api.handlers.restoreExpense = () => {
      throw new Error('x');
    };
    await open();
    expect(await screen.findByText('Bo deleted an expense')).toBeTruthy();
    fireEvent.click(screen.getByText('Restore'));
    await waitFor(() => expect(document.querySelector('.error')).toBeTruthy());
    expect(screen.getByText('Restore')).toBeTruthy();
  });
});
