import { describe, expect, it } from 'vitest';
import { evaluateGoals } from '../src/forecast/goals.js';
import type { Goal, IncomeStream } from '../src/forecast/types.js';

const salary: IncomeStream = {
  id: 'salary',
  name: 'Salary',
  shape: 'fixed',
  currency: 'INR',
  amount: 100_000n,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-01',
  endDate: null,
  workDays: [],
  low: null,
  expected: null,
  source: 'declared',
};
const goal = (id: string, o: Partial<Goal> = {}): Goal => ({
  id,
  name: id,
  currency: 'INR',
  target: 50_000n,
  dueDate: '2026-02-01',
  saved: 0n,
  startFrom: null,
  priority: null,
  ...o,
});
const input = (goals: Goal[]) =>
  evaluateGoals({
    today: '2026-01-01',
    currency: 'INR',
    goals,
    ledgerInput: {
      today: '2026-01-01',
      days: 32,
      streams: [salary],
      fixed: [],
      variablePerDay: 0n,
      openingBalance: 0n,
    },
    baseline: {
      lines: [{ category: 'fun', weekly: 100_000n, floorWeekly: 0n, essential: false }],
      variablePerDay: 0n,
      weeksWithData: 8,
      lookbackWeeks: 12,
    },
  });

describe('forecast goals', () => {
  it('orders by due date and priority, recognizes done and overdue goals', () => {
    const plans = input([
      goal('later', { dueDate: '2026-03-01' }),
      goal('low', { priority: 2 }),
      goal('high', { priority: 1 }),
      goal('done', { target: 10n, saved: 10n }),
      goal('overdue', { dueDate: '2025-12-01' }),
    ]);
    expect(plans.map((p) => p.goalId)).toEqual(['overdue', 'high', 'low', 'done', 'later']);
    expect(plans[3]!.status).toBe('done');
    expect(plans[0]!.daysLeft).toBe(1);
  });

  it('returns onTrack and recommendation levers when money is insufficient', () => {
    const plans = input([
      goal('a-small', { target: 1000n }),
      goal('z-large', { target: 10_000_000n }),
    ]);
    expect(plans[0]!.status).toBe('onTrack');
    expect(['tight', 'short']).toContain(plans[1]!.status);
    expect(plans[1]!.levers.map((l) => l.kind)).toContain('trim');
    expect(plans[1]!.levers.map((l) => l.kind)).toContain('lowerTarget');
  });

  it('offers a later due date when the same goal becomes fundable', () => {
    const plan = input([goal('move', { target: 150_000n, dueDate: '2026-01-02' })])[0]!;
    expect(plan.status).toBe('short');
    expect(plan.levers.find((l) => l.kind === 'moveDate')).toMatchObject({ kind: 'moveDate' });
  });
});
