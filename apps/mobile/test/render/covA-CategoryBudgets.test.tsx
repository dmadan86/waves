// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { buildCatalog } from '@waves/core';

import { CategoryBudgets } from '@/components/CategoryBudgets';
import { cleanup, find, flush, mount, press, type } from './covA-dom';

const s = vi.hoisted(() => ({
  rows: [] as { category: string; amountMinor: bigint; currency: string }[],
  mutateAsync: vi.fn(async (_v: unknown) => undefined),
}));

vi.mock('@/data/hooks', () => ({
  useCategoryCatalog: (label: (id: string) => string) => ({
    ...buildCatalog([], label as never),
    loading: false,
  }),
  useCategoryBudgets: () => ({ data: s.rows }),
  useSetCategoryBudget: () => ({ mutateAsync: s.mutateAsync }),
}));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: { tables: { expenses: {} } } }) }));

afterEach(async () => {
  await cleanup();
  s.rows = [];
  s.mutateAsync.mockReset();
  s.mutateAsync.mockImplementation(async () => undefined);
});

const expenses = [
  { category: 'food', currency: 'INR', amountMinor: 15000n },
  { category: 'travel', currency: 'INR', amountMinor: 1000n },
];

describe('CategoryBudgets', () => {
  it('draws nothing for a member when no budget is set', async () => {
    const m = await mount(
      <CategoryBudgets groupId="g" currency="INR" isAdmin={false} expenses={expenses} />,
    );
    expect(m.el.innerHTML).toBe('');
  });

  it('shows over and under budgets and lets an admin clear one', async () => {
    s.rows = [
      { category: 'food', amountMinor: 10000n, currency: 'INR' },
      { category: 'travel', amountMinor: 5000n, currency: 'INR' },
      { category: 'my-tag', amountMinor: 5000n, currency: 'INR' },
    ];
    const m = await mount(
      <CategoryBudgets groupId="g" currency="INR" isAdmin expenses={expenses} />,
    );
    const t = m.text();
    expect(t).toContain('Category budgets');
    expect(t).toContain('over');
    expect(t).toContain('left');
    await press(/^Clear — Food & drink/);
    expect(s.mutateAsync).toHaveBeenCalledWith({ category: 'food', amountMinor: null });
  });

  it('shows the error when clearing fails', async () => {
    s.rows = [{ category: 'food', amountMinor: 10000n, currency: 'INR' }];
    s.mutateAsync.mockRejectedValue(new Error('boom'));
    const m = await mount(
      <CategoryBudgets groupId="g" currency="INR" isAdmin expenses={expenses} />,
    );
    await press(/^Clear — /);
    await flush();
    expect(m.text()).toContain('Could not save');
  });

  it('adds a budget: pick a category, enter an amount, save', async () => {
    const m = await mount(
      <CategoryBudgets groupId="g" currency="INR" isAdmin expenses={expenses} />,
    );
    await press(/\+ Category budgets/);
    expect(find('Save')).not.toBeNull();
    await press('Food & drink');
    await type(0, '250');
    await press('Save');
    await flush();
    expect(s.mutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'food', currency: 'INR' }),
    );
    // Saved: back to the add link.
    expect(m.text()).toContain('+ Category budgets');
  });

  it('keeps the form and shows the error when saving fails, and cancel closes it', async () => {
    s.mutateAsync.mockRejectedValue(new Error('boom'));
    const m = await mount(
      <CategoryBudgets groupId="g" currency="INR" isAdmin expenses={expenses} />,
    );
    await press(/\+ Category budgets/);
    await press('Food & drink');
    await press('Save');
    await flush();
    expect(m.text()).toContain('Could not save');
    await press('Cancel');
    expect(find('Save')).toBeNull();
  });
});
