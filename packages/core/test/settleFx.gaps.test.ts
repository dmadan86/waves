/**
 * Coverage-gap tests: settlement allocation, the settlement state machine,
 * simplify with ghosts / cycles, and FX edge cases (0- and 3-decimal
 * currencies, record round-trips, rate parsing).
 */

import { describe, expect, it } from 'vitest';

import {
  SettlementError,
  SettlementErrorCode,
  SettlementTransition,
  allocateSettlement,
  buildUpiIntentUri,
  canTransition,
  settlementParticipants,
} from '../src/settlement/apply.js';
import {
  convert,
  convertWithRecord,
  fxRate,
  fromFxRecord,
  minorUnitRate,
  rateFromAmounts,
  rateFromDecimal,
  rateToDecimal,
  toFxRecord,
} from '../src/money/fx.js';
import { money } from '../src/money/money.js';
import {
  explainTransfer,
  simplify,
  simplifyKeepingGhostsDirect,
  simplifyPairwise,
} from '../src/simplify/simplify.js';
import type { NetBalances, PairwiseEdge } from '../src/balances/types.js';

const settle = (amount: bigint, allocations?: { expenseId: string; amount: bigint }[]) =>
  ({ amount, allocations }) as Parameters<typeof allocateSettlement>[0];
const recv = (expenseId: string, date: string, amount: bigint) => ({ expenseId, date, amount });
const byId = (x: { expenseId: string }, y: { expenseId: string }) =>
  x.expenseId.localeCompare(y.expenseId);
const codeOf = (fn: () => unknown): unknown => {
  try {
    fn();
  } catch (error) {
    return (error as SettlementError).code;
  }
  return undefined;
};
const balances = (entries: Record<string, bigint>, currency = 'INR'): NetBalances =>
  new Map([[currency, new Map(Object.entries(entries))]]) as unknown as NetBalances;
const edge = (from: string, to: string, amount: bigint, currency = 'INR') =>
  ({ from, to, currency, amount }) as unknown as PairwiseEdge;
const rate = (num: bigint, den: bigint, from: string, to: string) =>
  ({ num, den, from, to, ts: '2026-01-01T00:00:00Z', source: 't' }) as never;

describe('allocateSettlement', () => {
  it('rejects zero and negative settlements', () => {
    expect(codeOf(() => allocateSettlement(settle(0n), []))).toBe(
      SettlementErrorCode.NonPositiveAmount,
    );
    expect(codeOf(() => allocateSettlement(settle(-5n), []))).toBe(
      SettlementErrorCode.NonPositiveAmount,
    );
  });

  it('applies oldest first, breaking date ties by expense id', () => {
    const result = allocateSettlement(settle(150n), [
      recv('b', '2026-01-01', 100n),
      recv('a', '2026-01-01', 100n),
      recv('c', '2025-12-01', 40n),
    ]);
    // c (oldest) 40, then a 100 (id tie-break), then b 10.
    expect(result.allocations).toEqual(
      [
        { expenseId: 'c', amount: 40n },
        { expenseId: 'a', amount: 100n },
        { expenseId: 'b', amount: 10n },
      ].sort(byId),
    );
    expect(result.unallocated).toBe(0n);
  });

  it('reports an overpayment as unallocated instead of inventing debt', () => {
    const result = allocateSettlement(settle(500n), [recv('a', '2026-01-01', 120n)]);
    expect(result.allocations).toEqual([{ expenseId: 'a', amount: 120n }]);
    expect(result.unallocated).toBe(380n);
  });

  it('allocates nothing when there are no receivables', () => {
    expect(allocateSettlement(settle(10n), [])).toEqual({ allocations: [], unallocated: 10n });
  });

  it('honours explicit allocations first, then fills oldest-first', () => {
    const result = allocateSettlement(settle(100n, [{ expenseId: 'new', amount: 30n }]), [
      recv('old', '2025-01-01', 50n),
      recv('new', '2026-01-01', 80n),
    ]);
    expect(result.allocations).toEqual(
      [
        { expenseId: 'new', amount: 50n }, // 30 explicit + 20 left over
        { expenseId: 'old', amount: 50n },
      ].sort(byId),
    );
    expect(result.unallocated).toBe(0n);
  });

  it('rejects explicit allocations that are zero, unknown, too big, or over the settlement', () => {
    const rows = [recv('a', '2026-01-01', 100n)];
    const run = (amount: bigint, id: string, alloc: bigint) =>
      codeOf(() => allocateSettlement(settle(amount, [{ expenseId: id, amount: alloc }]), rows));
    expect(run(50n, 'a', 0n)).toBe(SettlementErrorCode.NonPositiveAmount);
    expect(run(50n, 'zz', 5n)).toBe(SettlementErrorCode.UnknownReceivable);
    expect(run(500n, 'a', 101n)).toBe(SettlementErrorCode.AllocationExceedsReceivable);
    expect(run(50n, 'a', 60n)).toBe(SettlementErrorCode.AllocationExceedsSettlement);
  });

  it('rejects allocations that add up to more than the settlement', () => {
    const rows = [recv('a', '2026-01-01', 100n), recv('b', '2026-01-02', 100n)];
    expect(
      codeOf(() =>
        allocateSettlement(
          settle(50n, [
            { expenseId: 'a', amount: 30n },
            { expenseId: 'b', amount: 30n },
          ]),
          rows,
        ),
      ),
    ).toBe(SettlementErrorCode.AllocationExceedsSettlement);
  });

  it('sums duplicate receivable rows for one expense and merges repeated allocations', () => {
    const result = allocateSettlement(
      settle(90n, [
        { expenseId: 'a', amount: 20n },
        { expenseId: 'a', amount: 30n },
      ]),
      [recv('a', '2026-01-01', 60n), recv('a', '2026-01-01', 40n)],
    );
    expect(result.allocations).toEqual([{ expenseId: 'a', amount: 90n }]);
    expect(result.unallocated).toBe(0n);
  });

  it('tracks what is left after an earlier explicit allocation to the same expense', () => {
    expect(
      codeOf(() =>
        allocateSettlement(
          settle(100n, [
            { expenseId: 'a', amount: 70n },
            { expenseId: 'a', amount: 40n },
          ]),
          [recv('a', '2026-01-01', 100n)],
        ),
      ),
    ).toBe(SettlementErrorCode.AllocationExceedsReceivable);
  });
});

describe('settlement state machine', () => {
  const allowed = (status: string) =>
    Object.values(SettlementTransition).filter((t) => canTransition(status as never, t));

  it('lets an initiated settlement take every transition', () => {
    expect(allowed('initiated').sort()).toEqual(Object.values(SettlementTransition).sort());
  });

  it('treats confirmed and cancelled as terminal', () => {
    expect(allowed('confirmed')).toEqual([]);
    expect(allowed('cancelled')).toEqual([]);
  });

  it('only allows disputing an auto-confirmed settlement', () => {
    expect(allowed('auto_confirmed')).toEqual([SettlementTransition.Dispute]);
  });

  it('lets a dispute be resolved by confirming or cancelling, not re-disputing', () => {
    expect(allowed('disputed').sort()).toEqual(
      [SettlementTransition.Cancel, SettlementTransition.Confirm].sort(),
    );
  });

  it('allows nothing for an unknown status and names both participants', () => {
    expect(allowed('banana')).toEqual([]);
    expect(settlementParticipants({ from: 'a', to: 'b' } as never)).toEqual(['a', 'b']);
  });
});

describe('buildUpiIntentUri', () => {
  const fmt = (amount: bigint) => (Number(amount) / 100).toFixed(2);

  it('encodes spaces as + and truncates the note to 50 chars', () => {
    const uri = buildUpiIntentUri(
      {
        vpa: 'a.b@okbank',
        payeeName: 'Priya S',
        amount: 12345n,
        currency: 'INR',
        note: 'x'.repeat(80),
      },
      fmt,
    );
    expect(uri).toContain('pn=Priya+S');
    expect(uri).toContain('am=123.45');
    expect(uri.match(/tn=(x+)/)?.[1]).toHaveLength(50);
  });

  it('omits the note when empty and rejects a bad handle', () => {
    const uri = buildUpiIntentUri(
      { vpa: 'a.b@okbank', payeeName: 'P', amount: 100n, currency: 'INR', note: '' },
      fmt,
    );
    expect(uri).not.toContain('tn=');
    expect(
      codeOf(() =>
        buildUpiIntentUri({ vpa: 'nope', payeeName: 'P', amount: 1n, currency: 'INR' }, fmt),
      ),
    ).toBe(SettlementErrorCode.InvalidHandle);
  });
});

describe('simplify edge cases', () => {
  it('returns nothing for empty, all-zero and no-edge input', () => {
    expect(simplify(new Map())).toEqual([]);
    expect(simplify(balances({ a: 0n, b: 0n }))).toEqual([]);
    expect(simplifyPairwise([])).toEqual([]);
  });

  it('collapses a five-person cycle to nothing', () => {
    const names = ['a', 'b', 'c', 'd', 'e'];
    const edges = names.map((from, i) => edge(from, names[(i + 1) % names.length] as string, 100n));
    expect(simplifyPairwise(edges)).toEqual([]);
  });

  it('settles a 6-person group in at most n-1 transfers keeping every net position', () => {
    const transfers = simplify(
      balances({ a: -500n, b: -300n, c: -100n, d: 200n, e: 300n, f: 400n }),
    );
    expect(transfers.length).toBeLessThanOrEqual(5);
    const net = new Map<string, bigint>();
    for (const t of transfers) {
      net.set(t.from, (net.get(t.from) ?? 0n) + t.amount);
      net.set(t.to, (net.get(t.to) ?? 0n) - t.amount);
    }
    expect(net.get('a')).toBe(500n);
    expect(net.get('f')).toBe(-400n);
  });

  it('keeps currencies apart, ordered by code, including 0- and 3-decimal ones', () => {
    const b = new Map([
      [
        'KWD',
        new Map([
          ['a', -1500n],
          ['b', 1500n],
        ]),
      ],
      [
        'JPY',
        new Map([
          ['a', 300n],
          ['b', -300n],
        ]),
      ],
    ]) as unknown as NetBalances;
    expect(simplify(b)).toEqual([
      { from: 'b', to: 'a', currency: 'JPY', amount: 300n },
      { from: 'a', to: 'b', currency: 'KWD', amount: 1500n },
    ]);
  });

  it('breaks ties between equal amounts by member id (deterministic)', () => {
    const t = simplify(balances({ z: -100n, y: -100n, b: 100n, a: 100n }));
    expect(t.map((x) => `${x.from}>${x.to}`)).toEqual(['y>a', 'z>b']);
  });

  it('routes a ghost only through direct transfers', () => {
    const edges = [edge('g', 'a', 100n), edge('a', 'b', 100n)];
    const b = balances({ g: -100n, a: 0n, b: 100n });
    expect(simplify(b)).toEqual([{ from: 'g', to: 'b', currency: 'INR', amount: 100n }]);
    expect(simplifyKeepingGhostsDirect(b, edges, new Set(['g']))).toEqual([
      { from: 'g', to: 'a', currency: 'INR', amount: 100n },
      { from: 'a', to: 'b', currency: 'INR', amount: 100n },
    ]);
  });

  it('is plain simplify when there are no ghosts', () => {
    const b = balances({ a: -50n, b: 50n });
    expect(simplifyKeepingGhostsDirect(b, [], new Set())).toEqual(simplify(b));
  });

  it('explains a transfer with the edges touching its payer in that currency only', () => {
    const edges = [
      edge('a', 'b', 1n),
      edge('c', 'a', 2n),
      edge('a', 'b', 3n, 'USD'),
      edge('c', 'd', 4n),
    ];
    const out = explainTransfer(
      { from: 'a', to: 'z', currency: 'INR', amount: 1n } as never,
      edges,
    );
    expect(out.map((e) => e.amount)).toEqual([1n, 2n]);
  });
});

describe('fx edge cases', () => {
  it('rejects non-positive and same-currency rates', () => {
    expect(() => fxRate(rate(0n, 1n, 'USD', 'INR'))).toThrow();
    expect(() => fxRate(rate(1n, 0n, 'USD', 'INR'))).toThrow();
    expect(() => fxRate(rate(-1n, 1n, 'USD', 'INR'))).toThrow();
    expect(() => fxRate(rate(1n, 1n, 'USD', 'USD'))).toThrow();
  });

  it('refuses to convert an amount in the wrong currency', () => {
    expect(() => convert(money(100n, 'EUR'), rate(1n, 1n, 'USD', 'INR'))).toThrow();
  });

  it('converts zero to zero and negatives symmetrically (half away from zero)', () => {
    const r = rate(1n, 2n, 'USD', 'EUR');
    expect(convert(money(0n, 'USD'), r).minor).toBe(0n);
    expect(convert(money(5n, 'USD'), r).minor).toBe(3n); // 2.5 -> 3
    expect(convert(money(-5n, 'USD'), r).minor).toBe(-3n);
    expect(convert(money(1n, 'USD'), r).minor).toBe(1n); // 0.5 -> 1
  });

  it('shifts the exponent for USD to JPY and JPY to KWD', () => {
    expect(convert(money(1000n, 'USD'), rate(150n, 1n, 'USD', 'JPY')).minor).toBe(1500n);
    expect(convert(money(1000n, 'JPY'), rate(2n, 1000n, 'JPY', 'KWD')).minor).toBe(2000n);
    expect(minorUnitRate(rate(150n, 1n, 'USD', 'JPY'))).toEqual({ num: 150n, den: 100n });
    expect(minorUnitRate(rate(2n, 1000n, 'JPY', 'KWD'))).toEqual({ num: 2000n, den: 1000n });
  });

  it('rounds a KWD result to a whole fils', () => {
    // $1.00 at 0.3075 KWD = 307.5 fils -> 308
    expect(convert(money(100n, 'USD'), rate(3075n, 10000n, 'USD', 'KWD')).minor).toBe(308n);
    expect(convert(money(-100n, 'USD'), rate(3075n, 10000n, 'USD', 'KWD')).minor).toBe(-308n);
  });

  it('round-trips a rate through its record', () => {
    const r = rate(9125n, 100n, 'EUR', 'INR');
    const record = toFxRecord(r);
    expect(record.num).toBe('9125');
    expect(fromFxRecord(record)).toEqual(r);
    expect(convertWithRecord(money(1000n, 'EUR'), record)).toEqual(convert(money(1000n, 'EUR'), r));
  });

  it('parses a decimal rate exactly and rejects junk', () => {
    const r = rateFromDecimal('91.25', 'EUR', 'INR', { ts: 't', source: 's' });
    expect([r.num, r.den, r.source]).toEqual([9125n, 100n, 's']);
    expect(rateFromDecimal(' 83 ', 'USD', 'INR').den).toBe(1n);
    for (const bad of ['', '-1', '1,5', '1e3', '.5', '1.', 'abc', '0']) {
      expect(() => rateFromDecimal(bad, 'USD', 'INR')).toThrow();
    }
  });

  it('implies a rate from two amounts, undoing the exponent difference', () => {
    const r = rateFromAmounts(money(5000n, 'EUR'), money(456250n, 'INR'));
    expect(rateToDecimal(r)).toBe('91.25');
    const jpy = rateFromAmounts(money(10000n, 'JPY'), money(6667n, 'USD'));
    expect(convert(money(10000n, 'JPY'), jpy).minor).toBe(6667n);
    const kwd = rateFromAmounts(money(1000n, 'KWD'), money(325n, 'USD'));
    expect(rateToDecimal(kwd)).toBe('3.25');
    expect(() => rateFromAmounts(money(0n, 'EUR'), money(1n, 'INR'))).toThrow();
    expect(() => rateFromAmounts(money(1n, 'EUR'), money(-1n, 'INR'))).toThrow();
  });

  it('prints a rate with trailing zeros trimmed, rounded at the given places', () => {
    expect(rateToDecimal(rate(1n, 3n, 'USD', 'EUR'))).toBe('0.333333');
    expect(rateToDecimal(rate(2n, 3n, 'USD', 'EUR'), 2)).toBe('0.67');
    expect(rateToDecimal(rate(83n, 1n, 'USD', 'INR'))).toBe('83');
    expect(rateToDecimal(rate(1n, 1000000n, 'JPY', 'USD'), 3)).toBe('0');
  });
});
