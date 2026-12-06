import { describe, expect, it } from 'vitest';

import {
  ledgerIncomeAndBills,
  monthVerdict,
  myGroupShares,
  type GroupShare,
  type PersonalTxn,
  type ShareGroup,
  type VerdictInput,
} from '../src/personal/index.js';

let n = 0;
const txn = (over: Partial<PersonalTxn>): PersonalTxn => ({
  id: `t${(n += 1)}`,
  kind: 'expense',
  amount: 0n,
  currency: 'USD',
  category: 'food',
  note: null,
  date: '2026-12-01',
  loanId: null,
  recurringId: null,
  ...over,
});
/** `count` expenses of `each` (cents), on days 1..count of `month`. */
const spend = (month: string, count: number, each: bigint, category = 'food'): PersonalTxn[] =>
  Array.from({ length: count }, (_, i) =>
    txn({ amount: each, category, date: `${month}-${String(i + 1).padStart(2, '0')}` }),
  );
const share = (over: Partial<GroupShare>): GroupShare => ({
  id: `s${(n += 1)}`,
  groupId: 'g1',
  groupName: 'Goa trip',
  date: '2026-12-05',
  currency: 'USD',
  share: 0n,
  category: 'travel',
  ...over,
});

// Three earlier months of ~$1,000 each, so the usual month is known.
const history = [
  ...spend('2026-09', 10, 10000n),
  ...spend('2026-10', 10, 10000n),
  ...spend('2026-11', 10, 10000n),
];
const input = (over: Partial<VerdictInput>): VerdictInput => ({
  today: '2026-12-15',
  currency: 'USD',
  txns: history,
  shares: [],
  income: 0n,
  billsDue: 0n,
  budgets: [],
  smsOffer: false,
  ...over,
});

describe('monthVerdict: coverage', () => {
  it('is low with no earlier month, and shows what is known', () => {
    const v = monthVerdict(input({ txns: spend('2026-12', 6, 5000n), income: 400000n }));
    expect(v.status).toBe('low');
    expect(v.lowReason).toBe('noHistory');
    expect(v.spent).toBe(30000n);
    expect(v.safeToday).toBeNull();
    expect(v.projection).toBeNull();
    expect(v.paceLine).toBeNull();
    expect(v.nudge).toBeNull();
  });

  it('is low under five entries, and offers the SMS link only when SMS reading is available', () => {
    const txns = [...history, ...spend('2026-12', 4, 20000n)];
    const v = monthVerdict(input({ txns }));
    expect(v.status).toBe('low');
    expect(v.lowReason).toBe('fewEntries');
    expect(v.smsLink).toBe(false);
    expect(monthVerdict(input({ txns, smsOffer: true })).smsLink).toBe(true);
    // A full verdict never carries the link.
    expect(
      monthVerdict(input({ txns: [...history, ...spend('2026-12', 8, 10000n)], smsOffer: true }))
        .smsLink,
    ).toBe(false);
  });

  it('is low under 40% of the usual month by this day', () => {
    // usual $1,000; by day 15 of 31 the even pace is ~$484, 40% of it ~$194.
    const v = monthVerdict(input({ txns: [...history, ...spend('2026-12', 6, 3000n)] }));
    expect(v.spent).toBe(18000n);
    expect(v.lowReason).toBe('thin');
    const ok = monthVerdict(input({ txns: [...history, ...spend('2026-12', 6, 3500n)] }));
    expect(ok.status).not.toBe('low');
  });

  it('counts group shares towards coverage and breaks them out', () => {
    const v = monthVerdict(
      input({
        txns: [...history, ...spend('2026-12', 3, 1000n)],
        shares: [
          share({ share: 34000n }),
          share({ share: 6000n, groupId: 'g2', groupName: 'Flat' }),
        ],
      }),
    );
    expect(v.status).not.toBe('low');
    expect(v.sharesSpent).toBe(40000n);
    expect(v.groups[0]).toMatchObject({ groupName: 'Goa trip', share: 34000n });
  });
});

describe('monthVerdict: full verdict', () => {
  // Income $3,000, bills still due $400, spent $800 by day 15 (17 days left including today).
  const base = {
    txns: [...history, ...spend('2026-12', 8, 10000n)],
    income: 300000n,
    billsDue: 40000n,
  };

  it('is on track and shows safe-to-spend, pace and projection', () => {
    const v = monthVerdict(input(base));
    // left = 3000 - 400 - 800 = 1800 → /17 = 105.88 → 10588 cents.
    expect(v.status).toBe('onTrack');
    expect(v.safeToday).toBe(180000n / 17n);
    // projection = 1800 - 800/15*16 = 1800 - 853.33 = 946.67 (truncated cents).
    expect(v.projection).toBe(180000n - (80000n * 16n) / 15n);
    expect(v.pool).toBe(260000n);
    expect(v.paceLine).toBe((260000n * 15n) / 31n);
  });

  it('heads for a negative month when the pace is too high', () => {
    const v = monthVerdict(
      input({ ...base, txns: [...history, ...spend('2026-12', 12, 10000n)], income: 250000n }),
    );
    // left = 2500 - 400 - 1200 = 900; projection = 900 - 1200/15*16 = -380.
    expect(v.status).toBe('heading');
    expect(v.projection).toBe(90000n - (120000n * 16n) / 15n);
    expect(v.projection! < 0n).toBe(true);
    expect(v.safeToday).toBe(90000n / 17n);
  });

  it('is over when nothing is left: safe-to-spend clamps at 0, the deficit shows in the projection', () => {
    const v = monthVerdict(input({ ...base, income: 100000n }));
    expect(v.status).toBe('over');
    expect(v.safeToday).toBe(0n);
    expect(v.projection! < 0n).toBe(true);
  });

  it('without income uses the usual month as the baseline and asks for income', () => {
    const v = monthVerdict(input({ ...base, income: 0n, billsDue: 0n }));
    expect(v.status).toBe('noIncome');
    expect(v.safeToday).toBeNull();
    expect(v.projection).toBeNull();
    expect(v.pool).toBe(100000n);
    expect(v.paceLine).toBe((100000n * 15n) / 31n);
  });

  it('on the last day divides by one day; on day one nothing is projected out', () => {
    const last = monthVerdict(
      input({ ...base, today: '2026-12-31', txns: [...history, ...spend('2026-12', 8, 10000n)] }),
    );
    expect(last.safeToday).toBe(180000n);
    expect(last.projection).toBe(180000n);
    const first = monthVerdict(
      input({ ...base, today: '2026-12-01', txns: [...history, ...spend('2026-12', 1, 10000n)] }),
    );
    // Day one has one entry: low coverage, never a verdict.
    expect(first.status).toBe('low');
  });

  it('a refund gives spending back and a month of only a refund spends nothing', () => {
    const refund = txn({
      kind: 'income',
      amount: 20000n,
      category: 'inc.refund',
      date: '2026-12-10',
    });
    const v = monthVerdict(input({ ...base, txns: [...base.txns, refund] }));
    expect(v.spent).toBe(60000n);
    const only = monthVerdict(input({ txns: [refund], income: 1n }));
    expect(only.spent).toBe(0n);
  });

  it('an empty month is low coverage, not a crash', () => {
    const v = monthVerdict(input({ txns: [] }));
    expect(v.status).toBe('low');
    expect(v.spent).toBe(0n);
    expect(v.usual).toBeNull();
  });

  it('ignores other currencies', () => {
    const v = monthVerdict(
      input({ ...base, txns: [...base.txns, txn({ currency: 'EUR', amount: 999999n })] }),
    );
    expect(v.spent).toBe(80000n);
  });
});

describe('monthVerdict: nudge', () => {
  const food = (month: string) => spend(month, 5, 2000n, 'food');
  const hist = [
    ...food('2026-09'),
    ...food('2026-10'),
    ...food('2026-11'),
    ...spend('2026-11', 10, 5000n, 'bills'),
  ];

  it('picks the category furthest over its usual and says how many to skip', () => {
    const txns = [
      ...hist,
      ...spend('2026-12', 5, 5000n, 'food'),
      ...spend('2026-12', 3, 5000n, 'bills'),
    ];
    const v = monthVerdict(input({ txns, income: 300000n }));
    expect(v.nudge).toMatchObject({ kind: 'over', category: 'food' });
    // food by day 15: 5 × 5000 = 25000 vs usual 5 × 2000 = 10000 → over 15000; typical 2000.
    expect(v.nudge!.amount).toBe(15000n);
    expect(v.nudge!.skip).toBe(5);
  });

  it('uses the category budget when one is set', () => {
    const txns = [...hist, ...spend('2026-12', 6, 5000n, 'food')];
    const v = monthVerdict(
      input({
        txns,
        income: 300000n,
        budgets: [{ id: 'b', category: 'food', currency: 'USD', limit: 20000n } as never],
      }),
    );
    expect(v.nudge).toMatchObject({ kind: 'over', category: 'food', amount: 10000n });
  });

  it('offers a positive nudge when spending is lighter than usual, or nothing', () => {
    const light = monthVerdict(
      input({ txns: [...history, ...spend('2026-12', 6, 4000n)], income: 500000n }),
    );
    expect(light.nudge?.kind).toBe('lighter');
    expect(light.nudge!.amount > 0n).toBe(true);
    const none = monthVerdict(
      input({ txns: [...history, ...spend('2026-12', 8, 10000n)], income: 100000n }),
    );
    expect(none.nudge).toBeNull();
  });
});

describe('myGroupShares', () => {
  const group = (over: Partial<ShareGroup>): ShareGroup => ({
    id: 'g1',
    name: 'Goa trip',
    type: 'trip',
    myMemberIds: ['me'],
    expenses: [
      {
        id: 'e1',
        deleted: false,
        date: '2026-12-05',
        currency: 'USD',
        category: 'travel',
        shares: [
          { memberId: 'me', amount: '34000' },
          { memberId: 'ravi', amount: '34000' },
        ],
      },
    ],
    ...over,
  });

  it('counts my share once per expense', () => {
    const rows = myGroupShares([group({})]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ share: 34000n, groupName: 'Goa trip' });
    // The same group passed to the verdict is counted once, not per member.
    const v = monthVerdict(input({ txns: [], shares: rows }));
    expect(v.sharesSpent).toBe(34000n);
  });

  it('leaves out settlements, company groups, deleted and synced-loan expenses', () => {
    const withSettlement = group({
      settlements: [{ id: 's', amount: '99900', status: 'confirmed' }],
    });
    expect(myGroupShares([withSettlement]).reduce((s, r) => s + r.share, 0n)).toBe(34000n);
    expect(myGroupShares([group({ type: 'company' })])).toEqual([]);
    const deleted = group({ expenses: [{ ...group({}).expenses[0]!, deleted: true }] });
    expect(myGroupShares([deleted])).toEqual([]);
    expect(myGroupShares([group({})], new Set(['e1']))).toEqual([]);
  });

  it('adds several member ids of mine into one row', () => {
    const rows = myGroupShares([group({ myMemberIds: ['me', 'ravi'] })]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.share).toBe(68000n);
  });
});

describe('ledgerIncomeAndBills', () => {
  it('sums income received this month and leaves refunds out', () => {
    const txns = [
      txn({ kind: 'income', amount: 300000n, category: 'inc.salary', date: '2026-12-01' }),
      txn({ kind: 'income', amount: 20000n, category: 'inc.refund', date: '2026-12-03' }),
    ];
    expect(ledgerIncomeAndBills(txns, [], '2026-12-15', 'USD')).toEqual({
      income: 300000n,
      billsDue: 0n,
    });
  });
});
