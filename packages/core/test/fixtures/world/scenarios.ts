/**
 * Four groups people really have: a trip, a flat, a couple and a dinner.
 *
 * Each is written as facts (who paid, how it was split) and the shares come from
 * `computeShares`, as in the app. Ids and dates are fixed, so two runs, or two
 * test files, always see the same world. A person's membership id is
 * `group.m.<key>`.
 */

import { computeShares, type SplitParams } from '../../../src/split/index.js';
import type { ExpenseSnapshot, SettlementSnapshot } from '../../../src/balances/index.js';
import { PEOPLE, testUuid, type PersonKey } from './people.js';

export interface TestMember {
  readonly id: string;
  readonly groupId: string;
  /** Null for a ghost: named in the group, no account. */
  readonly profileId: string | null;
  readonly name: string;
  readonly role: 'admin' | 'member';
}

export interface TestExpense {
  readonly id: string;
  readonly groupId: string;
  readonly description: string;
  readonly category: string | null;
  readonly date: string;
  readonly currency: string;
  readonly amount: bigint;
  readonly params: SplitParams;
  readonly participants: readonly string[];
  readonly payers: Readonly<Record<string, bigint>>;
  readonly shares: Readonly<Record<string, bigint>>;
  readonly deletedAt: string | null;
}

export type TestSettlement = SettlementSnapshot & { readonly groupId: string };

export interface TestGroup<K extends string = string> {
  readonly id: string;
  readonly name: string;
  readonly type: 'trip' | 'home' | 'couple' | 'other';
  readonly currency: string;
  readonly country: string;
  readonly members: readonly TestMember[];
  /** Membership id by person. */
  readonly m: Readonly<Record<K, string>>;
  readonly expenses: readonly TestExpense[];
  readonly settlements: readonly TestSettlement[];
}

interface Bill {
  description: string;
  category?: string;
  date: string;
  currency?: string;
  amount: bigint;
  /** Omitted: an equal split. */
  params?: SplitParams;
  /** Omitted: everybody. */
  among?: readonly string[];
  payers: Record<string, bigint>;
  deletedAt?: string;
}

interface Payment {
  from: string;
  to: string;
  currency?: string;
  amount: bigint;
  status: `${SettlementSnapshot['status']}`;
  at: string;
}

function group<K extends PersonKey>(
  n: number,
  head: Pick<TestGroup, 'name' | 'type' | 'currency' | 'country'>,
  /** The first is the admin. */
  people: readonly K[],
  ghosts: readonly K[],
  fill: (m: Readonly<Record<K, string>>) => { bills: Bill[]; payments?: Payment[] },
): TestGroup<K> {
  const id = testUuid(0xb, n);
  const members = people.map((key, i): TestMember => ({
    id: testUuid(0xc, n * 0x100 + i + 1),
    groupId: id,
    profileId: ghosts.includes(key) ? null : PEOPLE[key].id,
    name: PEOPLE[key].name,
    role: i === 0 ? 'admin' : 'member',
  }));
  const m = Object.fromEntries(people.map((key, i) => [key, members[i]!.id])) as Record<K, string>;
  const { bills, payments = [] } = fill(m);
  return {
    id,
    ...head,
    members,
    m,
    expenses: bills.map((bill, i): TestExpense => {
      const expenseId = testUuid(0xd, n * 0x100 + i + 1);
      const currency = bill.currency ?? head.currency;
      const params = bill.params ?? { kind: 'equal' };
      const participants = bill.among ?? Object.values<string>(m);
      return {
        id: expenseId,
        groupId: id,
        description: bill.description,
        category: bill.category ?? null,
        date: bill.date,
        currency,
        amount: bill.amount,
        params,
        participants,
        payers: bill.payers,
        shares: Object.fromEntries(
          computeShares({
            amount: bill.amount,
            currency,
            params,
            participants: [...participants],
            seed: expenseId,
          }),
        ),
        deletedAt: bill.deletedAt ?? null,
      };
    }),
    settlements: payments.map((payment, i) => ({
      id: testUuid(0xe, n * 0x100 + i + 1),
      groupId: id,
      from: payment.from,
      to: payment.to,
      currency: payment.currency ?? head.currency,
      amount: payment.amount,
      status: payment.status as SettlementSnapshot['status'],
      at: payment.at,
    })),
  };
}

/** Three currencies with 0, 2 and 3 decimals; a ghost; a deleted bill; payments in three states. */
export const TRIP = group(
  1,
  { name: '京都の秋 2026', type: 'trip', currency: 'JPY', country: 'JP' },
  ['aiko', 'fatima', 'kavin', 'maya'],
  ['maya'],
  (m) => ({
    bills: [
      {
        description: '旅館 二泊',
        category: 'stay',
        date: '2026-11-02',
        amount: 100_000n,
        payers: { [m.aiko]: 100_000n },
      },
      {
        // 4001 yen among three: there is no half yen to share.
        description: 'ராமன் இரவு உணவு',
        category: 'food',
        date: '2026-11-02',
        amount: 4_001n,
        among: [m.aiko, m.fatima, m.kavin],
        payers: { [m.kavin]: 4_001n },
      },
      {
        // KWD 12.345, three decimals.
        description: 'تاكسي المطار',
        category: 'transport',
        date: '2026-11-01',
        currency: 'KWD',
        amount: 12_345n,
        among: [m.aiko, m.fatima, m.kavin],
        payers: { [m.fatima]: 12_345n },
      },
      {
        description: 'Museum passes',
        category: 'activities',
        date: '2026-11-03',
        currency: 'USD',
        amount: 5_000n,
        among: [m.aiko, m.maya],
        params: { kind: 'exact', amounts: { [m.aiko]: 3_000n, [m.maya]: 2_000n } },
        payers: { [m.maya]: 5_000n },
      },
      {
        description: 'Entered twice by mistake',
        date: '2026-11-03',
        amount: 9_999n,
        payers: { [m.aiko]: 9_999n },
        deletedAt: '2026-11-03T12:00:00.000Z',
      },
    ],
    payments: [
      {
        from: m.fatima,
        to: m.aiko,
        amount: 25_000n,
        status: 'confirmed',
        at: '2026-11-05T09:00:00.000Z',
      },
      {
        from: m.kavin,
        to: m.aiko,
        amount: 10_000n,
        status: 'initiated',
        at: '2026-11-06T09:00:00.000Z',
      },
      {
        from: m.maya,
        to: m.aiko,
        amount: 5_000n,
        status: 'cancelled',
        at: '2026-11-07T09:00:00.000Z',
      },
    ],
  }),
);

/**
 * Rent by percent, a power bill with a leftover cent, and a refund. Waves takes no
 * negative bill: a refund goes in as a bill the other way round (those who got the
 * money back "paid", the person who had covered it takes the share).
 */
export const FLAT = group(
  2,
  { name: 'WG Gartenstraße', type: 'home', currency: 'EUR', country: 'DE' },
  ['lena', 'tomas', 'aarav'],
  [],
  (m) => ({
    bills: [
      {
        description: 'Miete Oktober',
        category: 'rent',
        date: '2026-10-01',
        amount: 120_000n,
        params: {
          kind: 'percent',
          basisPoints: { [m.lena]: 5_000, [m.tomas]: 3_000, [m.aarav]: 2_000 },
        },
        payers: { [m.lena]: 120_000n },
      },
      {
        description: 'बिजली का बिल',
        category: 'utilities',
        date: '2026-10-05',
        amount: 10_000n,
        payers: { [m.aarav]: 10_000n },
      },
      {
        description: 'Refund: internet overcharge',
        category: 'utilities',
        date: '2026-10-09',
        amount: 2_000n,
        among: [m.lena],
        params: { kind: 'exact', amounts: { [m.lena]: 2_000n } },
        payers: { [m.tomas]: 1_000n, [m.aarav]: 1_000n },
      },
    ],
    payments: [
      {
        from: m.tomas,
        to: m.lena,
        amount: 36_000n,
        status: 'auto_confirmed',
        at: '2026-10-12T18:00:00.000Z',
      },
    ],
  }),
);

/** Two people, uneven weights, three decimals. */
export const COUPLE = group(
  3,
  { name: 'أنا وعمر', type: 'couple', currency: 'KWD', country: 'KW' },
  ['fatima', 'omar'],
  [],
  (m) => ({
    bills: [
      {
        description: 'بقالة الأسبوع',
        category: 'groceries',
        date: '2026-09-04',
        amount: 7_250n,
        payers: { [m.omar]: 7_250n },
      },
      {
        // 2 : 1 of KWD 30.000.
        description: 'أثاث',
        category: 'home',
        date: '2026-09-10',
        amount: 30_000n,
        params: { kind: 'shares', weights: { [m.fatima]: 1, [m.omar]: 2 } },
        payers: { [m.fatima]: 30_000n },
      },
    ],
  }),
);

/** One itemised bill, service charge included, put on two cards. */
export const DINNER = group(
  4,
  { name: "Jack's leaving dinner", type: 'other', currency: 'GBP', country: 'GB' },
  ['grace', 'jack', 'maya'],
  ['jack'],
  (m) => ({
    bills: [
      {
        description: 'The Copper Lantern',
        category: 'food',
        date: '2026-08-21',
        amount: 9_000n,
        params: {
          kind: 'itemized',
          items: [
            { label: 'Sharing platter', total: 3_000n },
            { label: 'Steak', total: 3_200n },
            { label: 'Risotto', total: 1_800n },
          ],
          claims: { 0: [m.grace, m.jack, m.maya], 1: [m.jack], 2: [m.maya] },
          serviceCharge: 1_000n,
        },
        payers: { [m.grace]: 6_000n, [m.maya]: 3_000n },
      },
    ],
  }),
);

export const WORLD = { trip: TRIP, flat: FLAT, couple: COUPLE, dinner: DINNER } as const;

/** What `computeNetBalances` and friends take. */
export function snapshotsOf(from: Pick<TestGroup, 'expenses' | 'settlements'>): {
  expenses: ExpenseSnapshot[];
  settlements: SettlementSnapshot[];
} {
  return {
    expenses: from.expenses.map((e) => ({
      id: e.id,
      currency: e.currency,
      amount: e.amount,
      payers: e.payers,
      shares: e.shares,
      date: e.date,
      deletedAt: e.deletedAt,
    })),
    settlements: [...from.settlements],
  };
}
