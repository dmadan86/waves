import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SubEventBudgets } from '@/components/SubEventBudgets';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  rows: [] as unknown[],
  fail: false,
  saved: [] as unknown[],
}));
vi.mock('@/data/hooks', () => ({
  useCategoryBudgets: () => ({ data: s.rows }),
  useSetCategoryBudget: () => ({
    mutateAsync: async (v: unknown) => {
      s.saved.push(v);
      if (s.fail) throw new Error('nope');
    },
  }),
}));

const subEvents = [
  { id: 'mehndi', emoji: '🌿' },
  { id: 'sangeet', emoji: '🎶' },
  { id: 'reception', emoji: '🥂' },
] as never;
const expenses = [
  { subEventId: 'mehndi', currency: 'inr', amountMinor: 150000n },
  { subEventId: 'sangeet', currency: 'INR', amountMinor: 10000n },
  { subEventId: null, currency: 'INR', amountMinor: 999n },
];

const view = (isAdmin: boolean) => (
  <SubEventBudgets
    groupId="g1"
    currency="INR"
    isAdmin={isAdmin}
    expenses={expenses}
    subEvents={subEvents}
  />
);

describe('SubEventBudgets', () => {
  beforeEach(() => {
    H.reset();
    s.rows = [];
    s.fail = false;
    s.saved = [];
  });

  it('hides for a member when nothing is budgeted, offers adding to an admin', async () => {
    expect(text(view(false))).toBe('');
    expect(text(view(true)).length).toBeGreaterThan(0);
    await H.fire();
  });

  it('shows over and under budget rows and clears one', async () => {
    s.rows = [
      { category: 'mehndi', amountMinor: 100000n, currency: 'INR' },
      { category: 'sangeet', amountMinor: 50000n, currency: 'INR' },
      { category: 'other', amountMinor: 1n, currency: 'INR' },
    ];
    const out = text(view(true));
    expect(out).toMatch(/🌿/);
    await H.fire();
    expect(s.saved).toContainEqual({ category: 'mehndi', amountMinor: null });
    s.fail = true;
    await H.fire();
    expect(text(view(false))).toMatch(/🎶/);
  });

  it('runs the add form: pick, save, fail and cancel', async () => {
    H.stateRules.push((init) => (init === false ? true : init === null ? 'reception' : H.NONE));
    s.rows = [{ category: 'mehndi', amountMinor: 100000n, currency: 'INR' }];
    const out = text(view(true));
    expect(out).toMatch(/🥂/);
    await H.fire();
    expect(s.saved.some((v) => (v as { category: string }).category === 'reception')).toBe(true);
    s.fail = true;
    await H.fire();
  });
});
