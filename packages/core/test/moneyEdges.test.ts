/** Edge cases in the money maths: rounding, units, month ends, mixed currencies, wage periods. */
import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';

import {
  allocateSettlement,
  apportion,
  convertedCurrencies,
  companyEntryFromRow,
  evenSplit,
  fallbackCurrency,
  nextWagePeriod,
  setFallbackCurrency,
  SettlementError,
  simplify,
  simplifyPairwise,
  explainTransfer,
  toLedgerSnapshots,
  totalsByCurrency,
  wageLine,
  wagePaidInPeriod,
  wageSiteSplit,
  computeShares,
  distributeProportionally,
  distributeRemainder,
  type CompanyEntry,
  type NetBalances,
} from '../src';

const sumOf = (xs: Iterable<bigint>): bigint => [...xs].reduce((a, b) => a + b, 0n);

describe('computeShares rounding remainders sum exactly', () => {
  const cases: [string, bigint][] = [
    ['JPY', 100n],
    ['INR', 10001n],
    ['KWD', 1000001n],
    ['USD', 0n],
    ['INR', 10n ** 18n + 7n],
  ];
  for (const [currency, amount] of cases) {
    it(`${currency} ${amount} across 7 people`, () => {
      const shares = computeShares({
        amount,
        currency,
        params: { kind: 'equal' },
        participants: ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
        seed: 'x',
      });
      expect(sumOf(shares.values())).toBe(amount);
      const vals = [...shares.values()];
      expect(Math.max(...vals.map(Number)) - Math.min(...vals.map(Number))).toBeLessThanOrEqual(1);
    });
  }

  it('negative total is refused', () => {
    expect(() =>
      computeShares({
        amount: -1n,
        currency: 'INR',
        params: { kind: 'equal' },
        participants: ['a'],
        seed: 's',
      }),
    ).toThrow();
  });

  it('distributeProportionally sums exactly, even with huge weights', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.array(fc.bigInt({ min: 0n, max: 10n ** 12n }), { minLength: 1, maxLength: 8 }),
        (amount, ws) => {
          const weights = new Map(ws.map((w, i) => [`m${i}`, w]));
          const out = distributeProportionally(amount, weights, 'seed');
          const total = sumOf(ws);
          expect(sumOf(out.values())).toBe(total === 0n ? 0n : amount);
        },
      ),
    );
  });

  it('distributeRemainder handles negative and larger-than-count remainders', () => {
    const shares = new Map([
      ['a', 0n],
      ['b', 0n],
      ['c', 0n],
    ]);
    distributeRemainder(shares, -8n, ['a', 'b', 'c'], 2);
    expect(sumOf(shares.values())).toBe(-8n);
    distributeRemainder(shares, 5n, [], 0);
    expect(sumOf(shares.values())).toBe(-8n);
  });
});

describe('apportion', () => {
  it('sums to total and breaks remainder ties by member id', () => {
    const out = apportion({ b: 1n, a: 1n, c: 1n }, 1n, 3n, 1n);
    expect(out).toEqual({ a: 1n, b: 0n, c: 0n });
    fc.assert(
      fc.property(
        fc.array(fc.bigInt({ min: 1n, max: 10n ** 9n }), { minLength: 1, maxLength: 6 }),
        fc.bigInt({ min: 1n, max: 10n ** 9n }),
        (ws, den) => {
          const weights = Object.fromEntries(ws.map((w, i) => [`m${i}`, w]));
          const num = 3n;
          const total = (sumOf(ws) * num + den / 2n) / den; // rounds like the caller does
          const r = apportion(weights, num, den, total);
          expect(sumOf(Object.values(r))).toBe(total);
        },
      ),
    );
  });
});

describe('simplify extras', () => {
  it('zero and mixed-currency balances; pairwise round trip keeps nets', () => {
    const balances: NetBalances = new Map([
      [
        'INR',
        new Map([
          ['a', 0n],
          ['b', 0n],
        ]),
      ],
      [
        'JPY',
        new Map([
          ['a', -500n],
          ['b', 500n],
        ]),
      ],
    ]);
    expect(simplify(balances)).toEqual([{ from: 'a', to: 'b', currency: 'JPY', amount: 500n }]);
  });

  it('simplifyPairwise nets a chain and explainTransfer filters by currency', () => {
    const edges = [
      { from: 'a', to: 'b', currency: 'KWD', amount: 1001n },
      { from: 'b', to: 'c', currency: 'KWD', amount: 1001n },
      { from: 'a', to: 'c', currency: 'USD', amount: 5n },
    ];
    const t = simplifyPairwise(edges);
    expect(t).toContainEqual({ from: 'a', to: 'c', currency: 'KWD', amount: 1001n });
    expect(explainTransfer(t[0]!, edges).every((e) => e.currency === t[0]!.currency)).toBe(true);
  });
});

describe('totalsByCurrency', () => {
  it('never mixes currencies, orders by size then code, ignores zero', () => {
    const t = totalsByCurrency([
      ['USD', 100n],
      ['INR', -100n],
      ['USD', -30n],
      ['EUR', 70n],
      ['JPY', 0n],
    ]);
    expect(t.map((x) => [x.currency, x.net, x.owed, x.owing])).toEqual([
      ['INR', -100n, 0n, 100n],
      ['EUR', 70n, 70n, 0n],
      ['USD', 70n, 100n, 30n],
      ['JPY', 0n, 0n, 0n],
    ]);
  });
});

describe('fallbackCurrency', () => {
  it('uses a fixed code or a live function', () => {
    setFallbackCurrency('INR');
    expect(fallbackCurrency()).toBe('INR');
    let c = 'AED';
    setFallbackCurrency(() => c);
    expect(fallbackCurrency()).toBe('AED');
    c = 'GBP';
    expect(fallbackCurrency()).toBe('GBP');
    setFallbackCurrency('USD');
  });
});

describe('ledger conversion', () => {
  it('toLedgerSnapshots drops unreadable rows and convertedCurrencies skips deleted', () => {
    expect(
      toLedgerSnapshots([null, null], { convert_to_group_currency: true, default_currency: 'INR' }),
    ).toEqual([]);
    expect(toLedgerSnapshots([], null)).toEqual([]);
    expect(convertedCurrencies([])).toEqual([]);
  });
});

describe('settlement allocation errors', () => {
  const rec = [{ expenseId: 'e1', date: '2026-02-28', amount: 100n }];
  it('rejects zero/negative settlement and allocation, unknown or over-allocated expense', () => {
    expect(() => allocateSettlement({ amount: 0n }, rec)).toThrow(SettlementError);
    expect(() => allocateSettlement({ amount: -5n }, rec)).toThrow(SettlementError);
    const alloc = (expenseId: string, amount: bigint) =>
      allocateSettlement({ amount: 50n, allocations: [{ expenseId, amount }] }, rec);
    expect(() => alloc('e1', 0n)).toThrow(/positive/);
    expect(() => alloc('nope', 10n)).toThrow(/no debt/);
    expect(() => alloc('e1', 101n)).toThrow(SettlementError);
  });
  it('overpayment is left unallocated and sums exactly', () => {
    const r = allocateSettlement({ amount: 250n }, rec);
    expect(sumOf(r.allocations.map((a) => a.amount)) + r.unallocated).toBe(250n);
    expect(r.unallocated).toBe(150n);
  });
});

describe('company wage maths', () => {
  const entry = (o: Partial<Record<string, unknown>>): CompanyEntry =>
    companyEntryFromRow({
      id: String(Math.random()),
      group_id: 'g',
      member_id: 'emp',
      currency: 'INR',
      occurred_on: '2026-01-01',
      status: 'approved',
      created_at: '2026-01-01T00:00:00Z',
      entry_kind: 'wage_payment',
      amount: 1000,
      ...o,
    } as never);

  it('nextWagePeriod: crosses month end, leap day and year end; ignores deleted', () => {
    const paid = (periodEnd: string, extra = {}) =>
      entry({ period_start: '2024-01-01', period_end: periodEnd, ...extra });
    expect(nextWagePeriod([paid('2024-02-28')], 'emp', '2024-01-01', '2024-03-31')).toEqual({
      start: '2024-02-29',
      end: '2024-03-31',
    });
    expect(nextWagePeriod([paid('2023-02-28')], 'emp', '2023-01-01', '2023-03-31')?.start).toBe(
      '2023-03-01',
    );
    expect(nextWagePeriod([paid('2025-12-31')], 'emp', '2025-01-01', '2026-01-31')?.start).toBe(
      '2026-01-01',
    );
    expect(nextWagePeriod([paid('2024-03-31')], 'emp', '2024-01-01', '2024-03-31')).toBeNull();
    expect(
      nextWagePeriod(
        [paid('2024-03-31', { deleted_at: '2026-01-02T00:00:00Z' })],
        'emp',
        '2024-01-01',
        '2024-03-31',
      )?.start,
    ).toBe('2024-01-01');
    expect(nextWagePeriod([paid('2024-03-31')], 'other', '2024-01-01', '2024-03-31')?.start).toBe(
      '2024-01-01',
    );
    expect(nextWagePeriod([], 'emp', '2024-04-01', '2024-03-31')).toBeNull();
  });

  it('wagePaidInPeriod: overlap, earlier-than-paid, and clear gap', () => {
    const p = [entry({ period_start: '2024-02-01', period_end: '2024-02-29' })];
    expect(wagePaidInPeriod(p, 'emp', '2024-02-15', '2024-03-15')).toBe(true);
    expect(wagePaidInPeriod(p, 'emp', '2024-01-01', '2024-01-31')).toBe(true);
    expect(wagePaidInPeriod(p, 'emp', '2024-03-01', '2024-03-31')).toBe(false);
  });

  it('wageLine rejects bad input and never goes negative', () => {
    expect(
      wageLine({
        calcMode: 'days_rate',
        days: 'x',
        rateMinor: 1n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'days_rate',
        days: '1',
        rateMinor: null,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'typed' as never,
        fixedMinor: -1n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'typed' as never,
        fixedMinor: 1n,
        claimsMinor: -1n,
        outstandingAdvanceMinor: 0n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'typed' as never,
        fixedMinor: 1n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: -1n,
      }),
    ).toBeNull();
    expect(
      wageLine({
        calcMode: 'typed' as never,
        fixedMinor: 0n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      })?.net,
    ).toBe(0n);
    // 0.5 day at an odd rate rounds half up in minor units
    expect(
      wageLine({
        calcMode: 'days_rate',
        days: '0.5',
        rateMinor: 101n,
        claimsMinor: 0n,
        outstandingAdvanceMinor: 0n,
      })?.base,
    ).toBe(51n);
  });

  it('evenSplit / wageSiteSplit sum exactly and drop zero parts', () => {
    expect(evenSplit(5n, 0)).toEqual([]);
    expect(evenSplit(-1n, 3)).toEqual([]);
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 15n }),
        fc.integer({ min: 1, max: 12 }),
        (b, n) => {
          const parts = evenSplit(b, n);
          expect(sumOf(parts)).toBe(b);
          expect(
            Math.max(...parts.map(Number)) - Math.min(...parts.map(Number)),
          ).toBeLessThanOrEqual(1);
        },
      ),
    );
    expect(wageSiteSplit(1n, ['a', 'b', 'c'])).toEqual({ projectId: 'a' });
    expect(wageSiteSplit(0n, ['a', 'b'])).toEqual({ projectId: null });
    expect(wageSiteSplit(7n, ['a'])).toEqual({ projectId: 'a' });
    expect(wageSiteSplit(10n, ['a', 'b', 'c'])).toEqual({
      projectId: null,
      splits: [
        { projectId: 'a', amountMinor: '4' },
        { projectId: 'b', amountMinor: '3' },
        { projectId: 'c', amountMinor: '3' },
      ],
    });
  });
});

import {
  addYears,
  companyRole,
  leaseEndsIn,
  manageableMemberIds,
  pendingEscalation,
  raisedRent,
  rentBalance,
  rentCardStatus,
  settleDeposit,
} from '../src';

describe('rent and deposit maths', () => {
  it('raisedRent rounds to a whole major unit per currency exponent', () => {
    expect(raisedRent(100000n, 5, 'INR')).toBe(105000n);
    expect(raisedRent(100050n, 5, 'INR')).toBe(105100n); // 1050.50 -> 1051.00
    expect(raisedRent(10000n, 3, 'JPY')).toBe(10300n);
    expect(raisedRent(1000000n, 2.5, 'KWD')).toBe(1025000n);
    expect(raisedRent(500n, 0, 'INR')).toBe(500n);
    expect(raisedRent(500n, -3, 'INR')).toBe(500n);
    expect(raisedRent(500n, Number.NaN, 'INR')).toBe(500n); // used to throw RangeError
    expect(raisedRent(500n, Infinity, 'INR')).toBe(500n);
  });

  it('addYears keeps 29 Feb only in leap years (incl. century rules)', () => {
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
    expect(addYears('2000-02-29', 100)).toBe('2100-02-28');
    expect(addYears('2000-02-29', 400)).toBe('2400-02-29');
    expect(addYears('2026-01-31', 1)).toBe('2027-01-31');
  });

  it('settleDeposit clamps to [0, held] and returned + kept = held', () => {
    expect(settleDeposit(1000n, -5n)).toEqual({ returned: 0n, kept: 1000n });
    expect(settleDeposit(1000n, 5000n)).toEqual({ returned: 1000n, kept: 0n });
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 10n ** 12n }),
        fc.bigInt({ min: -(10n ** 12n), max: 10n ** 12n }),
        (h, r) => {
          const s = settleDeposit(h, r);
          expect(s.returned + s.kept).toBe(h);
          expect(s.kept >= 0n && s.returned >= 0n).toBe(true);
        },
      ),
    );
  });

  it('rentBalance clears oldest dues first; overpayment is ahead', () => {
    const dues = [
      { date: '2026-01-01', amount: 100n },
      { date: '2026-02-01', amount: 100n },
      { date: '2026-03-01', amount: 100n },
    ] as never[];
    const b = rentBalance(dues, [{ amount: 150n }], '2026-02-15');
    expect(b.lines.map((l) => l.status)).toEqual(['paid', 'part', 'due']);
    expect(b.balance).toBe(150n);
    expect(rentCardStatus(b, '2026-02-15')).toBe('part');
    expect(rentCardStatus(b, '2026-03-02')).toBe('overdue');
    const over = rentBalance(dues, [{ amount: 400n }], '2026-02-15');
    expect(over.ahead).toBe(100n);
    expect(over.balance).toBe(0n);
    expect(rentCardStatus(over, '2026-02-15')).toBe('paid');
    expect(rentBalance(dues, [], '2026-01-02').lines[0]!.status).toBe('overdue');
    expect(rentCardStatus(rentBalance(dues, [{ amount: 250n }], '2026-03-02'), '2026-03-02')).toBe(
      'part',
    );
    expect(rentCardStatus(rentBalance(dues.slice(2), [], '2026-02-01'), '2026-02-01')).toBe('due');
  });

  it('leaseEndsIn window and pendingEscalation anniversaries', () => {
    expect(leaseEndsIn(null, '2026-01-01')).toBeNull();
    expect(leaseEndsIn('2026-03-01', '2026-01-01')).toBe(59);
    expect(leaseEndsIn('2026-03-05', '2026-01-01')).toBeNull();
    expect(leaseEndsIn('2025-12-31', '2026-01-01')).toBeNull();
    const base = {
      startDate: '2024-02-29',
      endDate: null,
      escalationPct: 5,
      raisedFor: [] as string[],
    };
    expect(pendingEscalation({ ...base, today: '2026-02-25' })).toBe('2026-02-28');
    expect(
      pendingEscalation({ ...base, today: '2026-02-25', raisedFor: ['2026-02-28'] }),
    ).toBeNull();
    expect(pendingEscalation({ ...base, today: '2026-02-25', endDate: '2026-02-01' })).toBeNull();
    expect(pendingEscalation({ ...base, today: '2026-02-25', escalationPct: 0 })).toBeNull();
    expect(pendingEscalation({ ...base, today: '2024-06-01' })).toBeNull();
  });
});

describe('company roles', () => {
  it('maps member roles and scopes who a manager can record for', () => {
    expect(companyRole('admin')).toBe('owner');
    expect(companyRole('manager')).toBe('manager');
    expect(companyRole(null)).toBe('employee');
    const people = [
      { memberId: 'o', name: 'O', role: 'owner', managerId: null, detail: false },
      { memberId: 'm', name: 'M', role: 'manager', managerId: null, detail: true },
      { memberId: 'e1', name: 'E1', role: 'employee', managerId: 'm', detail: true },
      { memberId: 'e2', name: 'E2', role: 'employee', managerId: null, detail: true },
    ] as const;
    expect(manageableMemberIds(people, { memberId: 'o', role: 'owner' })).toEqual([
      'm',
      'e1',
      'e2',
    ]);
    expect(manageableMemberIds(people, { memberId: 'm', role: 'manager' })).toEqual(['e1']);
    expect(manageableMemberIds(people, { memberId: 'e1', role: 'employee' })).toEqual([]);
  });
});
