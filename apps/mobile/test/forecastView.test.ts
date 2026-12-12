import { describe, expect, it } from 'vitest';

import type { CashForecast, Goal, GoalPlan } from '@waves/core';

import { bandGeometry, thin } from '../src/lib/forecast/chartPath';
import { chipDefaults, daysBetween, GOAL_CHIPS, monthsUntil } from '../src/lib/forecast/goalChips';
import {
  confirmStream,
  firstOfNextMonth,
  formFromStream,
  formValid,
  streamFromForm,
  type IncomeForm,
} from '../src/lib/forecast/incomeForm';
import { asksFrom, buildForecastView, homeNeeds, homeSummary } from '../src/lib/forecast/viewModel';

const goal = (id: string, over: Partial<Goal> = {}): Goal => ({
  id,
  name: id,
  currency: 'INR',
  target: 100_000n,
  dueDate: '2027-06-01',
  saved: 25_000n,
  startFrom: null,
  priority: null,
  icon: 'diamond-outline',
  ...over,
});

const plan = (goalId: string, over: Partial<GoalPlan> = {}): GoalPlan => ({
  goalId,
  remaining: 75_000n,
  daysLeft: 100,
  perMonth: 25_000n,
  perWeek: 6_000n,
  perDay: 800n,
  status: 'onTrack',
  shortBy: 0n,
  levers: [],
  unclosedPerMonth: 0n,
  explain: [],
  ...over,
});

function forecastOf(over: Partial<CashForecast> = {}): CashForecast {
  const days = [0, 1, 2].map((i) => ({
    date: `2027-01-0${i + 1}`,
    income: { low: 0n, expected: 0n },
    fixed: 0n,
    variable: 0n,
    low: BigInt(100 - i * 10),
    expected: BigInt(120 - i * 10),
    committed: 0n,
  }));
  return {
    limits: { maxGoals: 2, maxHorizonDays: 90, pooling: false },
    streams: [{ id: 's' } as never],
    baseline: {} as never,
    fixed: [],
    ledger: {
      days,
      opening: 0n,
      openingKnown: false,
      tightest: { date: '2027-01-03', low: 80n, expected: 100n },
    },
    goals: [],
    goalsLocked: 0,
    target: null,
    confidence: 'high',
    dataNeeded: [],
    ignoredCurrencies: [],
    ...over,
  };
}

describe('asksFrom', () => {
  it('orders income, then history, then cash', () => {
    const asks = asksFrom([{ kind: 'cash' }, { kind: 'history', weeks: 2 }, { kind: 'income' }]);
    expect(asks.map((a) => a.kind)).toEqual(['income', 'history', 'cash']);
    expect(asks[1]).toEqual({ kind: 'history', weeks: 2 });
  });

  it('keeps Home needs to income and spending history, ignoring cash', () => {
    expect(
      homeNeeds([{ kind: 'income' }, { kind: 'history', weeks: 2 }, { kind: 'cash' }]),
    ).toEqual({ income: true, historyWeeks: 2 });
    expect(homeNeeds([{ kind: 'cash' }])).toEqual({ income: false, historyWeeks: null });
  });
});

describe('buildForecastView', () => {
  it('puts short goals first, names them from the goal list and flags kids', () => {
    const goals = [
      goal('gold'),
      goal('child:c1:i1', { name: 'Asha fees', icon: undefined }),
      goal('trip', { saved: 0n }),
    ];
    const view = buildForecastView(
      forecastOf({
        goals: [
          plan('gold'),
          plan('child:c1:i1', { status: 'tight', shortBy: 5_000n }),
          plan('trip', { status: 'short', shortBy: 9_000n }),
        ],
        goalsLocked: 1,
      }),
      goals,
    );
    expect(view.goals.map((g) => g.id)).toEqual(['trip', 'child:c1:i1', 'gold']);
    expect(view.goals[1]!.fromKid).toBe(true);
    expect(view.goals[2]!.progress).toBe(0.25);
    expect(view.goals[2]!.shortBy).toBe(0n);
    expect(view.goals[0]!.shortBy).toBe(9_000n);
    expect(view.goalsLocked).toBe(1);
  });

  it('drops a plan whose goal is unknown and hides the chart without income', () => {
    const view = buildForecastView(forecastOf({ goals: [plan('ghost')], streams: [] }), []);
    expect(view.goals).toEqual([]);
    expect(view.chart).toBeNull();
  });

  it('marks a negative left as a little over', () => {
    const t = { today: 500n, left: -20n, week: 2_000n, confidence: 'low' } as never;
    expect(buildForecastView(forecastOf({ target: t }), []).target?.over).toBe(true);
  });

  it('summarises for Home: the target and the first goal not done', () => {
    const view = buildForecastView(
      forecastOf({
        target: { today: 700n, left: 700n, week: 4_000n, confidence: 'high' } as never,
        goals: [plan('a', { status: 'done' }), plan('b', { status: 'tight', shortBy: 1n })],
      }),
      [goal('a'), goal('b')],
    );
    expect(homeSummary(view)).toEqual({ today: 700n, goal: { name: 'b', status: 'tight' } });
    expect(homeSummary(buildForecastView(forecastOf(), []))).toEqual({ today: null, goal: null });
  });
});

describe('income form', () => {
  const base: IncomeForm = {
    id: 'i1',
    shape: 'fixed',
    name: ' Salary ',
    amount: 60_000n,
    nextDate: '2027-01-01',
    everyMonths: 3,
    workDays: [0, 1, 2],
    endDate: null,
  };

  it('validates per shape', () => {
    expect(formValid(base)).toBe(true);
    expect(formValid({ ...base, amount: 0n })).toBe(false);
    expect(formValid({ ...base, nextDate: null })).toBe(false);
    expect(formValid({ ...base, shape: 'periodic', everyMonths: 1 })).toBe(false);
    expect(formValid({ ...base, shape: 'periodic', everyMonths: 3 })).toBe(true);
    expect(formValid({ ...base, shape: 'daily', nextDate: null, workDays: [] })).toBe(false);
    expect(formValid({ ...base, shape: 'irregular', nextDate: null })).toBe(true);
  });

  it('builds a declared stream and reads it back', () => {
    const s = streamFromForm(base, 'INR');
    expect(s).toMatchObject({
      shape: 'fixed',
      source: 'declared',
      name: 'Salary',
      amount: 60_000n,
    });
    expect(formFromStream(s).amount).toBe(60_000n);
    const p = streamFromForm({ ...base, shape: 'periodic', everyMonths: 4 }, 'INR');
    expect(p.interval).toBe(4);
    expect(formFromStream(p).everyMonths).toBe(4);
  });

  it('keeps daily wages per day and learns a business month at 60%', () => {
    const d = streamFromForm({ ...base, shape: 'daily', workDays: [4, 0, 2] }, 'INR');
    expect(d.workDays).toEqual([0, 2, 4]);
    expect(d.anchorDate).toBeNull();
    const b = streamFromForm({ ...base, shape: 'irregular', amount: 100_000n }, 'INR');
    expect(b).toMatchObject({ amount: null, expected: 100_000n, low: 60_000n });
    expect(formFromStream(b).amount).toBe(100_000n);
  });

  it('confirms a detected stream as declared', () => {
    const detected = { ...streamFromForm(base, 'INR'), source: 'detected' as const };
    expect(confirmStream(detected).source).toBe('declared');
  });
});

describe('first payday guess', () => {
  it('is the 1st of next month, across a year end too', () => {
    expect(firstOfNextMonth('2027-01-15')).toBe('2027-02-01');
    expect(firstOfNextMonth('2027-12-31')).toBe('2028-01-01');
  });
});

describe('goal chips', () => {
  it('has the eight ready chips and dates them from today', () => {
    expect(GOAL_CHIPS.map((c) => c.key)).toEqual([
      'school',
      'vacation',
      'house',
      'gold',
      'emergency',
      'gadget',
      'wedding',
      'festival',
    ]);
    expect(chipDefaults('gold', '2027-01-01', 'Gold')).toEqual({
      name: 'Gold',
      icon: 'diamond-outline',
      dueDate: '2028-01-01',
    });
  });

  it('counts whole months and days', () => {
    expect(monthsUntil('2027-01-15', '2027-01-20')).toBe(1);
    expect(monthsUntil('2027-01-15', '2027-04-10')).toBe(3);
    expect(monthsUntil('2027-01-15', '2027-04-20')).toBe(4);
    expect(daysBetween('2027-01-01', '2027-01-31')).toBe(30);
  });
});

describe('band geometry', () => {
  const pts = [0, 1, 2, 3].map((i) => ({
    date: `2027-01-0${i + 1}`,
    low: i * 10 - 5,
    expected: i * 10 + 5,
  }));

  it('draws a closed band and a dot on the lowest day', () => {
    const g = bandGeometry(pts, 200, 100, '2027-01-01')!;
    expect(g.band.startsWith('M ')).toBe(true);
    expect(g.band.endsWith('Z')).toBe(true);
    expect(g.lowest).not.toBeNull();
    expect(g.zeroY).not.toBeNull();
  });

  it('draws nothing before it has a width or two points', () => {
    expect(bandGeometry(pts, 0, 100, null)).toBeNull();
    expect(bandGeometry(pts.slice(0, 1), 200, 100, null)).toBeNull();
  });

  it('thins long series but keeps both ends', () => {
    const many = Array.from({ length: 365 }, (_, i) => i);
    const out = thin(many);
    expect(out).toHaveLength(120);
    expect(out[0]).toBe(0);
    expect(out[119]).toBe(364);
  });
});
