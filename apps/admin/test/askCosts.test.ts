import { describe, expect, it } from 'vitest';

import {
  activeUsers,
  askAdsWatched,
  askCostSeries,
  askCostTotals,
  formatCost,
  sourceCount,
  toMajor,
  topUserRows,
  type AskCostDay,
} from '../src/lib/askCosts';

const day = (over: Partial<AskCostDay>): AskCostDay => ({
  day: '2026-12-10',
  questions: 0,
  ai_calls: 0,
  input_tokens: 0,
  output_tokens: 0,
  cost_minor: 0,
  credits_spent: 0,
  users: 0,
  ...over,
});

describe('askCostTotals', () => {
  it('sums bigint strings, reads sources nested or as columns, and splits phone from AI', () => {
    const t = askCostTotals([
      day({
        questions: '10',
        by_source: { chip: '3', phone: 2, ai: '4', no_match: 1 },
        ai_calls: '4',
        cost_minor: '120',
        credits_spent: 2,
        users: 3,
        input_tokens: '1000',
        output_tokens: '200',
      }),
      day({
        day: '2026-12-11',
        questions: 5,
        action: 1,
        export: '1',
        ai: 2,
        pro_prompt: 1,
        ai_calls: 2,
        cost_minor: 60,
        users: 2,
        cost_currency: 'INR',
      }),
    ]);
    expect(t.questions).toBe(15);
    expect(t.phone).toBe(3 + 2 + 1 + 1);
    expect(t.bySource.ai).toBe(6);
    expect(t.bySource.no_match).toBe(1);
    expect(t.bySource.pro_prompt).toBe(1);
    expect(t.aiCalls).toBe(6);
    expect(t.costMinor).toBe(180);
    expect(t.creditsSpent).toBe(2);
    expect(t.userDays).toBe(5);
    expect(t.inputTokens).toBe(1000);
    expect(t.currency).toBe('INR');
  });

  it('is all zero with no days, in USD', () => {
    const t = askCostTotals([]);
    expect(t.questions).toBe(0);
    expect(t.currency).toBe('USD');
  });

  it('prefers by_source over a column', () => {
    expect(sourceCount(day({ by_source: { ai: 2 }, ai: 9 }), 'ai')).toBe(2);
    expect(sourceCount(day({ ai: 'x' }), 'ai')).toBe(0);
  });
});

describe('activeUsers', () => {
  it('is exact when the list came back short of the limit', () => {
    expect(activeUsers([{} as never, {} as never], 500, { userDays: 9 })).toEqual({
      n: 2,
      exact: true,
    });
  });
  it('is a floor when the list is full', () => {
    expect(activeUsers([{} as never], 1, { userDays: 9 })).toEqual({ n: 9, exact: false });
  });
});

describe('askCostSeries', () => {
  it('zero-fills the window, oldest first, with an AI share per day', () => {
    const s = askCostSeries(
      [day({ day: '2026-12-10', questions: 4, by_source: { ai: 1 }, cost_minor: 30 })],
      3,
      '2026-12-11',
    );
    expect(s).toEqual([
      { day: '2026-12-09', costMinor: 0, aiShare: null, questions: 0 },
      { day: '2026-12-10', costMinor: 30, aiShare: 0.25, questions: 4 },
      { day: '2026-12-11', costMinor: 0, aiShare: null, questions: 0 },
    ]);
  });
});

describe('topUserRows', () => {
  it('reads numbers, computes the AI share and sorts by cost', () => {
    const rows = topUserRows([
      {
        profile_id: 'a',
        display_name: ' ',
        questions: '10',
        ai_calls: '5',
        cost_minor: '5',
        credits_spent: 1,
        last_at: null,
      },
      {
        profile_id: 'b',
        display_name: 'Ravi',
        questions: 4,
        ai_calls: 4,
        cost_minor: 40,
        credits_spent: '3',
        last_at: '2026-12-10T00:00:00Z',
      },
    ]);
    expect(rows.map((r) => r.profileId)).toEqual(['b', 'a']);
    expect(rows[0]).toMatchObject({ name: 'Ravi', aiShare: 1, creditsSpent: 3 });
    expect(rows[1]).toMatchObject({ name: null, aiShare: 0.5 });
  });
});

describe('askAdsWatched', () => {
  it('adds the Ask placements and says null when there are none', () => {
    expect(
      askAdsWatched([
        { placement: 'ask_rewarded', completed: '3' },
        { placement: 'credit_ask', completed: 2 },
        { placement: 'task_rewarded', completed: 9 },
        { placement: 'credit_voluntary', completed: 4 },
      ]),
    ).toBe(5);
    expect(askAdsWatched([{ placement: 'credit_voluntary', completed: 4 }])).toBeNull();
  });
});

describe('formatCost / toMajor', () => {
  it('uses the currency exponent and keeps fractions of a cent visible', () => {
    expect(formatCost(1234, 'USD')).toBe('$12.34');
    expect(formatCost(0.5, 'USD')).toBe('$0.005');
    expect(formatCost(1500, 'JPY')).toBe('¥1,500');
    expect(toMajor(1234, 'KWD')).toBeCloseTo(1.234);
  });
});
