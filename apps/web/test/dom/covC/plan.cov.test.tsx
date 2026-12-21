// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { GROUP, seedGroup } from '../fixtures';

beforeAll(installDom);

async function open() {
  const Page = (await import('../../../src/app/g/[groupId]/plan/page')).default;
  return mount(<Page />);
}

const item = (over: Record<string, unknown>) => ({
  starts_at: null,
  note: null,
  category: null,
  planned_minor: null,
  currency: 'INR',
  done_at: null,
  expense_id: null,
  position: 0,
  ...over,
});

const calls = (name: string) => api.calls.filter((c) => c.path === name);

function seedTrip(over: Record<string, unknown> = {}) {
  seedGroup();
  api.handlers.groupRow = () => ({
    ...GROUP,
    time_zone: 'Asia/Kolkata',
    budget_minor: '50000',
    budget_currency: 'INR',
    ...over,
  });
  api.handlers.planItems = () => [
    item({
      id: 'i1',
      day: '2026-01-03',
      title: 'Boat ride',
      starts_at: '09:30:00',
      note: 'bring cash',
      planned_minor: '200000',
    }),
    item({ id: 'i2', day: '2026-01-04', title: 'Museum', done_at: '2026-01-04T10:00:00Z' }),
  ];
  api.handlers.memberBudgets = () => [
    { member_id: 'm1', amount_minor: '100000', currency: 'INR', visibility: 'private' },
    { member_id: 'm2', amount_minor: '10000', currency: 'INR', visibility: 'group' },
    { member_id: 'gone', amount_minor: '10000', currency: 'INR', visibility: 'group' },
  ];
}

describe('trip plan', () => {
  it('draws the days, the plan, what was spent and the totals', async () => {
    seedTrip();
    await open();
    expect(await screen.findByText('Boat ride')).toBeTruthy();
    expect(screen.getByText('09:30')).toBeTruthy();
    expect(screen.getByText('bring cash')).toBeTruthy();
    expect(screen.getByText('Dinner at Zeta')).toBeTruthy();
    expect(screen.getByText('Taxi to airport')).toBeTruthy();
    expect(screen.getAllByText('Planned').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Over|Under/).length).toBeGreaterThan(0);
    expect(screen.getAllByText('Nothing on this day yet.').length).toBeGreaterThan(0);
  });

  it('adds an item, ticks one and removes one', async () => {
    seedTrip();
    await open();
    await screen.findByText('Boat ride');
    const adds = screen.getAllByRole('button', { name: /^Add — / });
    fireEvent.click(adds[0]!);
    const field = await screen.findByPlaceholderText('What are you doing?');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByPlaceholderText('What are you doing?')).toBeNull();
    fireEvent.click(adds[0]!);
    fireEvent.change(await screen.findByPlaceholderText('What are you doing?'), {
      target: { value: 'Beach' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(calls('addPlanItem').length).toBe(1));
    expect((calls('addPlanItem')[0]!.args[0] as { title: string }).title).toBe('Beach');
    await waitFor(() => expect(screen.queryByPlaceholderText('What are you doing?')).toBeNull());

    const tick = screen.getByText('Boat ride').closest('label')!.querySelector('input')!;
    fireEvent.click(tick);
    await waitFor(() => expect(calls('setPlanItemDone')[0]!.args).toEqual(['i1', true]));
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Museum' }));
    await waitFor(() => expect(calls('removePlanItem')[0]!.args).toEqual(['i2']));
  });

  it('keeps the typed words when an add fails', async () => {
    seedTrip();
    api.handlers.addPlanItem = () => {
      throw new Error('nope');
    };
    await open();
    await screen.findByText('Boat ride');
    fireEvent.click(screen.getAllByRole('button', { name: /^Add — / })[0]!);
    const field = await screen.findByPlaceholderText('What are you doing?');
    fireEvent.change(field, { target: { value: 'Dive' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Add — / })[0]!);
    fireEvent.change(await screen.findByPlaceholderText('What are you doing?'), {
      target: { value: 'Dive' },
    });
    fireEvent.submit(document.querySelector('form.plan-add')!);
    await waitFor(() => expect(calls('addPlanItem').length).toBe(1));
    expect(
      ((await screen.findByPlaceholderText('What are you doing?')) as HTMLInputElement).value,
    ).toBe('Dive');
    expect(document.body.textContent).toMatch(/couldn.t|could not|try again/i);
  });

  it('offers today on an empty undated trip', async () => {
    seedGroup();
    api.handlers.groupRow = () => ({ ...GROUP, start_date: null, end_date: null });
    api.handlers.expenses = () => [];
    await open();
    expect(await screen.findByText('Nothing planned yet')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^Add — / }).length).toBe(1);
  });

  it('only shows a plan on a group that is not a trip', async () => {
    seedTrip({ type: 'home', start_date: null, end_date: null });
    api.handlers.planItems = () => [];
    api.handlers.expenses = () => [];
    await open();
    expect(await screen.findByText('Planning is for trips')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /^Add — / })).toHaveLength(0);
  });

  it('says it could not load', async () => {
    seedGroup();
    api.handlers.planItems = () => {
      throw new Error('down');
    };
    await open();
    expect(await screen.findByText(/couldn.t|could not/i)).toBeTruthy();
  });
});
