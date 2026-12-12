import { describe, expect, it } from 'vitest';

import { PlanTier } from '../src/billing/plans.js';
import {
  buildCashForecast,
  detectIncomeStreams,
  forecastLimits,
  type CashForecastInput,
  type Goal,
  type IncomeStream,
} from '../src/forecast/index.js';
import type { PersonalChild } from '../src/personal/children.js';
import type { PersonalRecurring, PersonalTxn } from '../src/personal/types.js';

// Saturday 12 Dec 2026. Money in minor units: R(n) = n whole rupees.
const TODAY = '2026-12-12';
const R = (n: number): bigint => BigInt(n) * 100n;

let seq = 0;
const txn = (o: Partial<PersonalTxn> & { date: string; amount: bigint }): PersonalTxn => ({
  id: o.id ?? `t${(seq += 1)}`,
  kind: o.kind ?? 'expense',
  amount: o.amount,
  currency: o.currency ?? 'INR',
  category: o.category ?? null,
  note: o.note ?? null,
  date: o.date,
  loanId: null,
  recurringId: o.recurringId ?? null,
});

const rule = (
  o: Partial<PersonalRecurring> & { id: string; amount: bigint; anchorDate: string },
): PersonalRecurring => ({
  txnKind: 'expense',
  currency: 'INR',
  category: null,
  note: o.id,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  nextDate: o.anchorDate,
  endDate: null,
  autoPost: false,
  active: true,
  ...o,
});

const stream = (
  o: Partial<IncomeStream> & { id: string; shape: IncomeStream['shape'] },
): IncomeStream => ({
  name: o.id,
  currency: 'INR',
  amount: null,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: null,
  endDate: null,
  workDays: [],
  low: null,
  expected: null,
  source: 'declared',
  ...o,
});

/** One everyday entry in each of the 8 weekly buckets before today (the 1st day after each bucket start). */
const weeklySpend = (category: string, amounts: readonly number[]): PersonalTxn[] =>
  amounts.map((n, k) => {
    const d = new Date(Date.UTC(2026, 9, 18 + 7 * k)); // 2026-10-18 + 7k
    return txn({ date: d.toISOString().slice(0, 10), amount: R(n), category });
  });

const base = (o: Partial<CashForecastInput>): CashForecastInput => ({
  today: TODAY,
  currency: 'INR',
  plan: PlanTier.Free,
  txns: [],
  recurrings: [],
  children: [],
  declaredStreams: [],
  goals: [],
  openingBalance: null,
  ...o,
});

const goal = (o: Partial<Goal> & { id: string; target: bigint; dueDate: string }): Goal => ({
  name: o.id,
  currency: 'INR',
  saved: 0n,
  startFrom: null,
  priority: null,
  ...o,
});

const salary = (amount: number, anchor = '2026-12-01'): IncomeStream =>
  stream({ id: 'salary', shape: 'fixed', amount: R(amount), anchorDate: anchor });

describe('forecast scenarios', () => {
  it('salaried monthly: 1,500 a day until payday after the gold goal share, goal on track', () => {
    // Food 1,500 a week (8 weeks) -> 214/day. Rent 18,000 on the 5th, EMI 7,000 on the 8th, both paid for Nov and Dec.
    const rent = rule({ id: 'rent', amount: R(18000), anchorDate: '2026-11-05' });
    const emi = rule({ id: 'emi', amount: R(7000), anchorDate: '2026-11-08' });
    const out = buildCashForecast(
      base({
        txns: [
          ...weeklySpend('food', [1500, 1500, 1500, 1500, 1500, 1500, 1500, 1500]),
          txn({ date: '2026-11-05', amount: R(18000), recurringId: 'rent' }),
          txn({ date: '2026-12-05', amount: R(18000), recurringId: 'rent' }),
          txn({ date: '2026-11-08', amount: R(7000), recurringId: 'emi' }),
          txn({ date: '2026-12-08', amount: R(7000), recurringId: 'emi' }),
        ],
        recurrings: [rent, emi],
        declaredStreams: [salary(60000)],
        openingBalance: R(40000),
        goals: [goal({ id: 'gold', target: R(30000), dueDate: '2027-03-12' })],
      }),
    );
    expect(out.baseline.variablePerDay).toBe(21428n); // 150,000 paise / 7
    // Next payday is 2027-01-01 (20 days on): the stretch is 12-12..12-31, 20 days.
    expect(out.target?.horizonEnd).toBe('2026-12-31');
    // Buffer: 5% of 60,000 = 3,000. (40,000 - 3,000) / 20 days = 1,850 a day.
    // Gold: 30,000 over 91 days = ceil(3,000,000 / 91) = 32,968 paise (329.68) a day.
    expect(out.target?.goalPerDay).toBe(32968n);
    // 1,850 - 329.68 = 1,520.32 -> rounds down to 1,500.
    expect(out.target?.today).toBe(R(1500));
    expect(out.target?.mode).toBe('daily');
    // Sat + Sun: 2 x 1,520.32 = 3,040.64 -> 3,000.
    expect(out.target?.week).toBe(R(3000));
    // Safe money by 12 Mar: 40,000 + 3 salaries 180,000 - 3 x (18,000 + 7,000) - 91 days x 235.70 - buffer 3,000.
    expect(out.goals[0]?.explain[1]).toContain('12055130');
    expect(out.goals[0]?.status).toBe('onTrack');
    expect(out.goals[0]?.levers).toEqual([]);
    expect(out.confidence).toBe('high');
  });

  it('quarterly salary: lowest point just before the lump, then a tight dip with less cash', () => {
    // Food 4,200 a week -> 600/day expected, 660/day conservative. Rent 25,000 on the 1st (Dec paid).
    const rent = rule({ id: 'rent', amount: R(25000), anchorDate: '2026-12-01' });
    const hist = [
      ...weeklySpend('food', [4200, 4200, 4200, 4200, 4200, 4200, 4200, 4200]),
      txn({ date: '2026-12-01', amount: R(25000), recurringId: 'rent' }),
    ];
    const lump = stream({
      id: 'q',
      shape: 'periodic',
      amount: R(180000),
      interval: 3,
      anchorDate: '2027-01-01',
    });
    const roomy = buildCashForecast(
      base({ txns: hist, recurrings: [rent], declaredStreams: [lump], openingBalance: R(70000) }),
    );
    // 20 days (12-12..12-31) at 660 = 13,200 -> 70,000 - 13,200 = 56,800 on 12-31.
    expect(roomy.ledger.tightest).toEqual({
      date: '2026-12-31',
      low: R(56800),
      expected: R(70000 - 12000),
    });
    // 1 Jan: +180,000 - 25,000 rent - 660.
    expect(roomy.ledger.days[20]!.low).toBe(R(56800) + R(180000) - R(25000) - R(660));
    // Target: buffer 5% of 180,000 = 9,000; (70,000 - 9,000) / 20 = 3,050 -> 3,000.
    expect(roomy.target?.today).toBe(R(3000));

    // 13,000 in hand: the conservative band dips under zero on 12-31 (13,000 - 13,200 = -200).
    const thin = buildCashForecast(
      base({
        txns: hist,
        recurrings: [rent],
        declaredStreams: [lump],
        openingBalance: R(13000),
        goals: [goal({ id: 'g', target: R(300), dueDate: '2027-01-10' })],
      }),
    );
    expect(thin.ledger.tightest.low).toBe(-R(200));
    // The goal (300 over 30 days) fits the expected band (1,000 spare on 12-31) but not the
    // conservative one (-200).
    expect(thin.goals[0]?.status).toBe('tight');
    // (13,000 - 9,000) / 20 = 200 a day, less the goal's 10 a day (ceil 300 / 30) -> 190.
    expect(thin.target?.today).toBe(R(190));
  });

  it('rental landlord: conservative income stops at lease end', () => {
    const rent = rule({ id: 'fixed', amount: R(12000), anchorDate: '2026-12-01' });
    const hist = [
      ...weeklySpend('food', [1400, 1400, 1400, 1400, 1400, 1400, 1400, 1400]),
      txn({ date: '2026-12-01', amount: R(12000), recurringId: 'fixed' }),
    ];
    const lease = stream({
      id: 'rent-in',
      shape: 'rental',
      amount: R(30000),
      anchorDate: '2026-12-05',
      endDate: '2027-02-28',
    });
    const out = buildCashForecast(
      base({
        txns: hist,
        recurrings: [rent],
        declaredStreams: [lease],
        openingBalance: R(20000),
        goals: [
          goal({ id: 'early', target: R(5000), dueDate: '2027-02-20' }),
          goal({ id: 'late', target: R(5000), dueDate: '2027-05-30' }),
        ],
      }),
    );
    // Free keeps only the first 2 goals: both are here. Early: low balance on 02-20 =
    // 20,000 + 2 x 30,000 (5 Jan, 5 Feb) - 24,000 (1 Jan, 1 Feb) - 71 x 220 = 40,380.
    expect(out.ledger.days[70]!.low).toBe(R(40380));
    expect(out.goals.find((g) => g.goalId === 'early')?.status).toBe('onTrack');
    // Late: no conservative rent after Feb, so only the expected band (renewal) covers it.
    const late = out.goals.find((g) => g.goalId === 'late')!;
    expect(late.status).toBe('tight');
    expect(late.shortBy).toBeGreaterThan(0n);
  });

  it('daily-wage worker (6 days a week): the weekly pattern sets a weekly stretch', () => {
    // Mon-Sat at 800/day; lowest week 2,400, usual week 4,800. Sat 12-12 is a work day.
    const wage = stream({
      id: 'wage',
      shape: 'daily',
      amount: R(800),
      workDays: [0, 1, 2, 3, 4, 5],
      low: R(2400),
      expected: R(4800),
    });
    const out = buildCashForecast(
      base({
        txns: weeklySpend('food', [1750, 1750, 1750, 1750, 1750, 1750, 1750, 1750]),
        declaredStreams: [wage],
        openingBalance: R(1000),
        goals: [goal({ id: 'g', target: R(6000), dueDate: '2027-02-06' })],
      }),
    );
    expect(out.target?.mode).toBe('weekly');
    expect(out.target?.horizonEnd).toBe('2026-12-13');
    // Low week 2,400 over 6 days = 400 on Saturday. Cash 1,000 + 400 = 1,400 by Sat and by Sun.
    // Buffer 5% of the 30-day conservative income (400 + 4 x 2,400 = 10,000) = 500.
    // (1,400 - 500) / 2 days = 450 a day, less the goal: ceil(6,000 / 57 days) = 105.27 -> 344.73 -> 340.
    expect(out.target?.today).toBe(R(340));
    // Two days at 344.73 = 689.46 -> 680.
    expect(out.target?.week).toBe(R(680));
    // Lowest-week income cannot carry the goal, the usual week can.
    expect(out.goals[0]?.status).toBe('tight');
  });

  it('irregular business: lean months set the conservative figure', () => {
    // Monthly takings Jun..Nov 2026 = 20k, 55k, 0, 90k, 30k, 45k (Aug had none).
    const takings: Array<[string, number]> = [
      ['2026-06-10', 20000],
      ['2026-07-10', 55000],
      ['2026-09-10', 90000],
      ['2026-10-10', 30000],
      ['2026-11-10', 45000],
    ];
    const txns = takings.map(([date, n]) => txn({ date, amount: R(n), kind: 'income' }));
    const found = detectIncomeStreams(txns, [], TODAY, 'INR');
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ shape: 'irregular', source: 'detected' });
    // p25 of [0,20k,30k,45k,55k,90k] at position 1.25 = 20k + 0.25 x 10k = 22,500.
    expect(found[0]!.low).toBe(R(22500));
    // Trimmed mean drops 0 and 90k: (20+30+45+55)/4 = 37,500.
    expect(found[0]!.expected).toBe(R(37500));

    // 30,000 rent on the 1st (Dec paid), 100 a day variable, 10,000 in hand.
    const rent = rule({ id: 'shop', amount: R(30000), anchorDate: '2026-12-01' });
    const out = buildCashForecast(
      base({
        txns: [
          ...txns,
          ...weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
          txn({ date: '2026-12-01', amount: R(30000), recurringId: 'shop' }),
        ],
        recurrings: [rent],
        openingBalance: R(10000),
      }),
    );
    const last = out.ledger.days[out.ledger.days.length - 1]!;
    expect(last.low).toBeLessThan(0n); // conservative band runs short
    expect(last.expected).toBeGreaterThan(R(10000)); // the usual months do not
    expect(out.ledger.tightest.low).toBeLessThan(0n);
  });

  it('mixed household: salary + rent received + a side gig add up; declared wins over detected', () => {
    const gig = [
      ['2026-06-12', 6000],
      ['2026-07-12', 10000],
      ['2026-08-12', 4000],
      ['2026-11-12', 8000],
    ].map(([date, n]) => txn({ date: date as string, amount: R(n as number), kind: 'income' }));
    const found = detectIncomeStreams(gig, [], TODAY, 'INR');
    // Months Jun..Nov = [6,10,4,0,0,8] thousand. p25 of [0,0,4k,6k,8k,10k] = 0 + 4k / 4 = 1,000;
    // trimmed mean drops one 0 and 10k: (0+4+6+8)/4 = 4,500.
    expect(found[0]?.low).toBe(R(1000));
    expect(found[0]?.expected).toBe(R(4500));
    // Declared irregular figure replaces the detected one.
    const out = buildCashForecast(
      base({
        txns: gig,
        declaredStreams: [
          salary(40000),
          stream({ id: 'rentin', shape: 'rental', amount: R(12000), anchorDate: '2026-12-05' }),
          stream({ id: 'gig', shape: 'irregular', low: R(1000), expected: R(4500) }),
        ],
      }),
    );
    expect(out.streams.map((s) => s.id)).toEqual(['gig', 'rentin', 'salary']);
    expect(out.streams[0]!.low).toBe(R(1000));
  });

  it('thin data: no income means nothing to plan from; 9 days with income is low confidence', () => {
    const nine = Array.from({ length: 5 }, (_, k) =>
      txn({ date: `2026-12-0${k + 5}`, amount: R(200), category: 'food' }),
    );
    const none = buildCashForecast(base({ txns: nine }));
    expect(none.target).toBeNull();
    expect(none.goals).toEqual([]);
    expect(none.confidence).toBe('low');
    expect(none.dataNeeded[0]).toEqual({ kind: 'income' });

    const some = buildCashForecast(base({ txns: nine, declaredStreams: [salary(30000)] }));
    expect(some.confidence).toBe('low');
    expect(some.dataNeeded[0]).toEqual({ kind: 'history', weeks: 1 });
    expect(some.dataNeeded).toContainEqual({ kind: 'cash' });
    expect(some.target).not.toBeNull();
  });

  it('goal levers: tight closes with a trim; short leaves a "short by" and still offers a later date', () => {
    // Salary 60,000 on the 1st, rent 18,000 + EMI 7,000 (paid up). Food alternates 3,000 / 1,000 a week
    // (usual 2,000, lowest 1,000), shopping 1,500 / 500 (usual 1,000, lowest 500).
    const rent = rule({ id: 'rent', amount: R(18000), anchorDate: '2026-11-05' });
    const emi = rule({ id: 'emi', amount: R(7000), anchorDate: '2026-11-08' });
    const txns = [
      ...weeklySpend('food', [3000, 1000, 3000, 1000, 3000, 1000, 3000, 1000]),
      ...weeklySpend('shopping', [1500, 500, 1500, 500, 1500, 500, 1500, 500]),
      txn({ date: '2026-11-05', amount: R(18000), recurringId: 'rent' }),
      txn({ date: '2026-12-05', amount: R(18000), recurringId: 'rent' }),
      txn({ date: '2026-11-08', amount: R(7000), recurringId: 'emi' }),
      txn({ date: '2026-12-08', amount: R(7000), recurringId: 'emi' }),
    ];
    const run = (target: number): ReturnType<typeof buildCashForecast> =>
      buildCashForecast(
        base({
          txns,
          recurrings: [rent, emi],
          declaredStreams: [salary(60000)],
          openingBalance: R(40000),
          goals: [goal({ id: 'g', target: R(target), dueDate: '2027-03-12' })],
        }),
      );
    // Conservative safe money by 12 Mar: 40,000 + 180,000 - 75,000 - 91 x 235.70 - 3,000 buffer = 99,101.30;
    // expected: 40,000 + 180,000 - 75,000 - 91 x 214.28 - 3,000 = 103,000.13.
    // Putting 87,000 aside evenly, the 28 Feb balance (before the 1 Mar salary) is 72,757.82 conservative
    // (aside so far 75,527.47: short by 2,769.65) but 76,142 expected: tight, not short.
    expect(run(60000).goals[0]!.status).toBe('onTrack');

    const tight = run(87000).goals[0]!;
    expect(tight.status).toBe('tight');
    expect(tight.shortBy).toBe(276965n);
    const trim = tight.levers.find((l) => l.kind === 'trim')!;
    if (trim.kind !== 'trim') throw new Error('trim lever');
    // The 2,769.65 dip over 4 months is 692.42 a month: one trim of food, rounded up to 700, closes it.
    expect(trim.items).toHaveLength(1);
    expect(trim.items[0]).toMatchObject({ category: 'food', saves: R(700) });
    expect(trim.savesPerMonth).toBe(R(700));
    expect(trim.remainderPerMonth).toBe(0n);
    expect(tight.unclosedPerMonth).toBe(0n);

    const short = run(300000).goals[0]!;
    expect(short.status).toBe('short');
    const big = short.levers.find((l) => l.kind === 'trim')!;
    if (big.kind !== 'trim') throw new Error('trim lever');
    // Caps: food 30% of 8,690.47 = 2,607 -> 2,600; shopping 30% of 4,345.23 = 1,303 -> 1,300.
    expect(big.items.map((i) => [i.category, i.saves])).toEqual([
      ['food', R(2600)],
      ['shopping', R(1300)],
    ]);
    // What the caps cannot close is left as "short by" per month.
    expect(short.unclosedPerMonth).toBeGreaterThan(0n);
    expect(short.unclosedPerMonth).toBe(big.remainderPerMonth);
    const lower = short.levers.find((l) => l.kind === 'lowerTarget');
    expect(lower).toMatchObject({ newTarget: R(99100) });
    const later = short.levers.find((l) => l.kind === 'moveDate');
    expect(later?.kind === 'moveDate' && later.extraMonths).toBeGreaterThan(0);
  });

  it('school fees due in 6 weeks: a saving plan is a goal; an unplanned term is a bill', () => {
    const child = (withPlan: boolean): PersonalChild => ({
      id: 'c1',
      name: 'Asha',
      birthYear: null,
      birthDate: null,
      school: null,
      grade: null,
      yearStartMonth: null,
      currency: 'INR',
      notes: null,
      customFields: [],
      items: [
        {
          id: 'fees',
          name: 'School fees',
          preset: null,
          remindDaysBefore: 7,
          terms: [
            {
              id: 't1',
              name: 'Term 2',
              dueDate: '2027-01-23',
              amount: R(120000),
              paidOn: null,
              txnId: null,
            },
          ],
          plan: withPlan
            ? {
                target: R(120000),
                dueDate: '2027-01-23',
                startFrom: '2026-12-12',
                cadence: 'monthly',
                nudge: false,
                termId: 't1',
                setAside: [{ id: 's1', date: '2026-12-01', amount: R(30000) }],
              }
            : null,
        },
      ],
    });
    const common = {
      declaredStreams: [salary(150000)],
      openingBalance: R(10000),
      txns: weeklySpend('food', [2100, 2100, 2100, 2100, 2100, 2100, 2100, 2100]),
    };
    // With a plan: 90,000 still to save over 43 days (12 Dec to 23 Jan, both counted): 2 months -> 45,000,
    // 7 weeks -> ceil(9,000,000 / 7) = 12,857.15, ceil(9,000,000 / 43) = 2,093.03 a day.
    const planned = buildCashForecast(base({ ...common, children: [child(true)] }));
    expect(planned.fixed).toEqual([]);
    expect(planned.goals[0]).toMatchObject({
      goalId: 'child:c1:fees',
      remaining: R(90000),
      daysLeft: 43,
      perMonth: R(45000),
      perWeek: 1285715n,
      perDay: 209303n,
    });
    // Without a plan the whole fee is a bill on its due date.
    const bill = buildCashForecast(base({ ...common, children: [child(false)] }));
    expect(bill.goals).toEqual([]);
    expect(bill.fixed).toHaveLength(1);
    expect(bill.fixed[0]).toMatchObject({ date: '2027-01-23', amount: R(120000), source: 'child' });
  });

  it("gold goal: a daily share comes off today's target", () => {
    const out = buildCashForecast(
      base({
        txns: weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
        declaredStreams: [salary(60000)],
        openingBalance: R(30000),
        goals: [goal({ id: 'gold', name: 'Gold', target: R(30000), dueDate: '2027-03-12' })],
      }),
    );
    const g = out.goals[0]!;
    // 90 days (12-12..03-12 is 90 days + 1 inclusive = 91): ceil(30,000 / 91) per day.
    expect(g.daysLeft).toBe(91);
    expect(g.perDay).toBe(32968n); // ceil(3,000,000 / 91)
    expect(out.target?.goalPerDay).toBe(32968n);
    // (30,000 - 3,000) / 20 = 1,350 a day, less 329.68 = 1,020.32 -> 1,000.
    expect(out.target?.today).toBe(R(1000));
  });

  it('a negative balance day before payday caps today at zero ("tight until payday")', () => {
    const rent = rule({ id: 'rent', amount: R(2000), anchorDate: '2026-12-15' });
    const out = buildCashForecast(
      base({
        txns: weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
        recurrings: [rent],
        declaredStreams: [salary(30000, '2027-01-01')],
        openingBalance: R(2000),
      }),
    );
    // 2,000 leaves on 12-15 against 2,000 in hand and a 1,500 buffer: by that 4th day the cover is
    // -1,500, so the cap is negative and nothing is spendable.
    expect(out.target?.today).toBe(0n);
    expect(out.target?.tightestDate).toBe('2026-12-15');
    expect(out.target?.explain.some((l) => l.key === 'tightUntilPayday')).toBe(true);
  });

  it('salary arriving tomorrow does not raise today: the cap rests on the cash in hand', () => {
    const out = buildCashForecast(
      base({
        txns: weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
        declaredStreams: [salary(30000, '2026-12-13')],
        openingBalance: R(500),
      }),
    );
    // Horizon is today only: (500 - buffer 1,500 x ... ) buffer = 5% of 30,000 = 1,500 > 500, so 0.
    expect(out.target?.horizonEnd).toBe('2026-12-12');
    expect(out.target?.today).toBe(0n);
    const richer = buildCashForecast(
      base({
        txns: weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
        declaredStreams: [salary(30000, '2026-12-13')],
        openingBalance: R(2500),
      }),
    );
    // (2,500 - 1,500) / 1 day = 1,000 -> rounds to 1,000.
    expect(richer.target?.today).toBe(R(1000));
    expect(richer.target?.left).toBe(R(1000));
  });

  it('multi-currency: only the home currency is used, others are listed', () => {
    const out = buildCashForecast(
      base({
        txns: [
          txn({ date: '2026-12-10', amount: R(900), currency: 'USD' }),
          ...weeklySpend('food', [700, 700, 700, 700, 700, 700, 700, 700]),
        ],
        declaredStreams: [
          salary(30000),
          stream({
            id: 'usd',
            shape: 'fixed',
            currency: 'USD',
            amount: R(5000),
            anchorDate: '2026-12-20',
          }),
        ],
        openingBalance: R(5000),
      }),
    );
    expect(out.ignoredCurrencies).toEqual(['USD']);
    expect(out.streams.map((s) => s.id)).toEqual(['salary']);
  });

  it('Free vs Pro: limits, horizon and goal count go through one function', () => {
    expect(forecastLimits(PlanTier.Free)).toEqual({
      maxGoals: 2,
      maxHorizonDays: 90,
      pooling: false,
    });
    expect(forecastLimits(PlanTier.Pro)).toEqual({
      maxGoals: null,
      maxHorizonDays: 365,
      pooling: true,
    });
    const goals = [1, 2, 3].map((n) =>
      goal({ id: `g${n}`, target: R(1000), dueDate: `2027-0${n}-28` }),
    );
    const input = base({
      declaredStreams: [salary(30000)],
      goals,
      horizonDays: 365,
      openingBalance: R(1000),
    });
    const free = buildCashForecast(input);
    expect(free.ledger.days).toHaveLength(90);
    expect(free.goals).toHaveLength(2);
    expect(free.goalsLocked).toBe(1);
    const pro = buildCashForecast({ ...input, plan: PlanTier.Pro });
    expect(pro.ledger.days).toHaveLength(365);
    expect(pro.goals).toHaveLength(3);
    expect(pro.goalsLocked).toBe(0);
  });

  it('is deterministic: same input twice, shuffled txns, same output', () => {
    const txns = weeklySpend('food', [700, 900, 700, 1200, 700, 700, 800, 700]);
    const mk = (t: PersonalTxn[]): ReturnType<typeof buildCashForecast> =>
      buildCashForecast(
        base({ txns: t, declaredStreams: [salary(30000)], openingBalance: R(9000) }),
      );
    expect(mk(txns)).toEqual(mk([...txns].reverse()));
    expect(mk(txns)).toEqual(mk(txns));
  });

  it('bills past the shown horizon still count for goals; a bill paid today still leaves today', () => {
    // Rent 5,000 every month on the 20th; a goal due 2027-04-20 (129 days) sees the Mar 20 rent although
    // the Free ledger shows only 90 days.
    const rent = rule({ id: 'rent', amount: R(5000), anchorDate: '2026-11-20' });
    const paid = txn({ date: '2026-12-12', amount: R(5000), recurringId: 'today' });
    const today = rule({ id: 'today', amount: R(5000), anchorDate: '2026-12-12' });
    const out = buildCashForecast(
      base({
        txns: [
          txn({ date: '2026-11-20', amount: R(5000), recurringId: 'rent' }),
          txn({ date: '2026-12-20', amount: R(5000), recurringId: 'rent' }),
          paid,
        ],
        recurrings: [rent, today],
        declaredStreams: [salary(30000)],
        openingBalance: R(10000),
        goals: [goal({ id: 'far', target: R(1000), dueDate: '2027-04-20' })],
      }),
    );
    expect(out.ledger.days).toHaveLength(90);
    // Shown fixed costs stop at the horizon (rent on 20 Jan, 20 Feb, plus today's 5,000 payment).
    expect(out.fixed.filter((f) => f.id.startsWith('rent')).map((f) => f.date)).toEqual([
      '2027-01-20',
      '2027-02-20',
    ]);
    expect(out.ledger.days[0]!.fixed).toBe(R(5000)); // paid today, so it leaves today's cash
    expect(out.goals[0]!.status).toBe('onTrack');
  });

  it('a Free plan keeps the highest-priority goal when due dates tie', () => {
    const due = '2027-02-01';
    const out = buildCashForecast(
      base({
        declaredStreams: [salary(30000)],
        openingBalance: R(9000),
        goals: [
          goal({ id: 'a', target: R(100), dueDate: due, priority: 3 }),
          goal({ id: 'b', target: R(100), dueDate: due, priority: 1 }),
          goal({ id: 'c', target: R(100), dueDate: due, priority: 2 }),
        ],
      }),
    );
    expect(out.goals.map((g) => g.goalId)).toEqual(['b', 'c']);
    expect(out.goalsLocked).toBe(1);
  });

  it('a goal stops charging today once its whole amount is set aside', () => {
    // 500 due in 5 days: 100 a day for the 5 days it needs, nothing after. Payday is 20 days away.
    const out = buildCashForecast(
      base({
        declaredStreams: [salary(60000)],
        openingBalance: R(40000),
        goals: [goal({ id: 'soon', target: R(500), dueDate: '2026-12-16' })],
      }),
    );
    expect(out.goals[0]).toMatchObject({ daysLeft: 5, perDay: R(100) });
    // Cover by day 20 = 40,000 - 3,000 buffer - 500 = 36,500 -> 1,825 a day (not 1,850 - 100).
    expect(out.target?.today).toBe(R(1800));
  });

  it('a weekly income rule anchored years ago still projects', () => {
    const rule = stream({
      id: 'old',
      shape: 'fixed',
      amount: R(1000),
      cadence: 'weekly',
      anchorDate: '2013-01-04',
    });
    const out = buildCashForecast(base({ declaredStreams: [rule], openingBalance: R(0) }));
    expect(out.ledger.days.filter((d) => d.income.low > 0n).length).toBeGreaterThan(10);
  });
});
