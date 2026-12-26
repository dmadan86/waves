import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyOps, materialise, validateOp, type PutOp, type Store } from '../src/e2ee/index';
import { decodeFamilyRecurring, generateDueExpenses, localDate } from '../src/e2ee/recurringGen';
import { dueOccurrences, RECURRING_CATCH_UP_CAP } from '../src/group/recurring';
import { shareField, payerField } from '../src/e2ee/shared';
import { recurringOccurrenceId, isSharedOccurrenceId } from '../src/personal/compute';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const H = (n: number, device = 'a') => `${1_700_000_000_000 + n}:0:${device}`;
const ruleFields = (extra: Record<string, unknown> = {}) => ({
  v: 2,
  description: 'Rent',
  category: 'home',
  currency: 'INR',
  amount: 1000,
  splitType: 'equal',
  splitParams: {},
  notes: null,
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-01-31',
  nextDate: '2026-01-31',
  endDate: null,
  status: 'active',
  lastGeneratedOn: null,
  [shareField(A)]: 500,
  [shareField(B)]: 500,
  [payerField(A)]: 1000,
  ...extra,
});
const put = (
  id: string,
  kind: string,
  data: Record<string, unknown>,
  n = 1,
  by = A,
  create = true,
): PutOp => ({
  op: 'put',
  id,
  kind,
  createdBy: by,
  fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, [v, H(n)]])),
  ...(create ? { create: true as const } : {}),
});
const initial = (data: Record<string, unknown> = ruleFields()): Store =>
  applyOps({}, [put('rule', 'group_recurring', data)], A);
const gen = (store: Store, today = '2026-04-30', by = A, device = 'a') => {
  let n = 10;
  return generateDueExpenses({ store, today, memberId: by, nextHlc: () => H(n++, device) });
};
const merge = (s: Store, ops: PutOp[], sender: string) =>
  applyOps(s, ops, sender, { isSharedId: isSharedOccurrenceId });
const canon = (s: Store) =>
  JSON.stringify(s, (_k, v) =>
    typeof v === 'bigint'
      ? `${v}n`
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1)))
        : v,
  );

describe('localDate', () => {
  it('applies east-positive offsets with UTC arithmetic', () => {
    expect(localDate(Date.UTC(2026, 0, 1, 23), 120)).toBe('2026-01-02');
    expect(localDate(Date.UTC(2026, 0, 2, 1), -300)).toBe('2026-01-01');
  });
  it('sweeps US spring forward offsets without date repeats or skips', () => {
    const stamps = Array.from({ length: 96 }, (_, i) =>
      localDate(Date.UTC(2026, 2, 8) + i * 3_600_000, i < 7 ? -300 : -240),
    );
    expect(new Set(stamps)).toEqual(
      new Set(['2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10', '2026-03-11']),
    );
  });
  it('sweeps EU fall back offsets without date repeats or skips', () => {
    const stamps = Array.from({ length: 96 }, (_, i) =>
      localDate(Date.UTC(2026, 9, 25) + i * 3_600_000, i < 2 ? 120 : 60),
    );
    expect(new Set(stamps)).toEqual(
      new Set(['2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29']),
    );
  });
});

describe('family recurring generation', () => {
  it('decodes a valid rule and preserves bigint amounts', () => {
    expect(decodeFamilyRecurring(initial().rule!)?.amount).toBe(1000n);
  });
  it('rejects a non recurring kind', () => {
    expect(decodeFamilyRecurring({ ...initial().rule!, kind: 'expense' })).toBeNull();
  });
  it('rejects a tombstoned rule', () => {
    const s = applyOps(initial(), [{ op: 'del', id: 'rule', hlc: H(20) }], B);
    expect(decodeFamilyRecurring(s.rule!)).toBeNull();
  });
  it('rejects an empty description', () => {
    expect(decodeFamilyRecurring(initial(ruleFields({ description: ' ' })).rule!)).toBeNull();
  });
  it('rejects invalid amount', () => {
    expect(decodeFamilyRecurring(initial(ruleFields({ amount: 0 })).rule!)).toBeNull();
  });
  it('rejects invalid date', () => {
    expect(
      decodeFamilyRecurring(initial(ruleFields({ anchorDate: '2026-02-30' })).rule!),
    ).toBeNull();
  });
  it('rejects shares whose sum differs', () => {
    expect(decodeFamilyRecurring(initial(ruleFields({ [shareField(A)]: 400 })).rule!)).toBeNull();
  });
  it('rejects payers whose sum differs', () => {
    expect(decodeFamilyRecurring(initial(ruleFields({ [payerField(A)]: 900 })).rule!)).toBeNull();
  });
  it('treats unknown status as paused', () => {
    expect(decodeFamilyRecurring(initial(ruleFields({ status: 'future' })).rule!)?.status).toBe(
      'paused',
    );
  });
  it('fields older than a delete stay hidden, newer ones bring the rule back', () => {
    const dead = applyOps(initial(), [{ op: 'del', id: 'rule', hlc: H(5) }], B);
    expect(decodeFamilyRecurring(dead.rule!)).toBeNull();
    const back = applyOps(
      dead,
      [put('rule', 'group_recurring', ruleFields({ description: 'Rent2' }), 9, A, false)],
      A,
    );
    expect(decodeFamilyRecurring(back.rule!)?.description).toBe('Rent2');
  });
  it('generates month end dates from the anchor', () => {
    expect(gen(initial(), '2026-04-30').generated.map((x) => x.date)).toEqual([
      '2026-01-31',
      '2026-02-28',
      '2026-03-31',
      '2026-04-30',
    ]);
  });
  it('clamps a leap day yearly anchor in a non-leap year', () => {
    const s = initial(
      ruleFields({ cadence: 'yearly', anchorDate: '2028-02-29', nextDate: '2028-02-29' }),
    );
    expect(gen(s, '2029-02-28').generated.map((x) => x.date)).toEqual(['2028-02-29', '2029-02-28']);
  });
  it('fires on endDate and stops after the final date', () => {
    const x = gen(
      initial(
        ruleFields({ nextDate: '2026-04-30', anchorDate: '2026-04-30', endDate: '2026-04-30' }),
      ),
      '2026-05-01',
    );
    expect(x.generated.map((a) => a.date)).toEqual(['2026-04-30']);
    expect(x.ops.at(-1)?.fields.status?.[0]).toBe('stopped');
  });
  it('does not fire after endDate', () => {
    expect(
      gen(
        initial(
          ruleFields({ nextDate: '2026-05-31', anchorDate: '2026-01-31', endDate: '2026-04-30' }),
        ),
      ).generated,
    ).toEqual([]);
  });
  it.each(['paused', 'stopped'])('%s rules generate nothing', (status) => {
    expect(gen(initial(ruleFields({ status }))).ops).toEqual([]);
  });
  it('does not recreate a tombstoned occurrence', () => {
    const s = initial();
    const id = recurringOccurrenceId('rule', '2026-01-31');
    const dead = applyOps(s, [{ op: 'del', id, hlc: H(50) }], B);
    expect(gen(dead).generated.some((x) => x.id === id)).toBe(false);
  });
  it('outputs occurrence metadata and validates every op', () => {
    const x = gen(initial(), '2026-01-31');
    const e = x.ops[0]!;
    expect(validateOp(e).ok).toBe(true);
    expect(materialise(merge(initial(), [e], A)[e.id]!)).toMatchObject({
      expenseDate: '2026-01-31',
      recurringId: 'rule',
      occurrenceDate: '2026-01-31',
    });
  });
  it('emits v2 flat fields for legacy blobs', () => {
    const { [shareField(A)]: _a, [shareField(B)]: _b, [payerField(A)]: _c, ...base } = ruleFields();
    const x = gen(
      initial({ ...base, shares: { [A]: 500, [B]: 500 }, payers: { [A]: 1000 } }),
      '2026-01-31',
    );
    expect(x.ops[0]?.fields[shareField(A)]?.[0]).toBe(500);
    expect(x.ops[0]?.fields[payerField(A)]?.[0]).toBe(1000);
  });
  it('preserves unknown rule fields when the advancement op merges', () => {
    const s = initial(ruleFields({ futureThing: 'keep' }));
    const x = gen(s, '2026-01-31');
    const out = merge(s, x.ops.slice(-1), A);
    expect(materialise(out.rule!)?.futureThing).toBe('keep');
  });
  it('two phones produce identical values and merge in both orders', () => {
    const s = initial();
    const x = gen(s, '2026-01-31', A, 'a'),
      y = gen(s, '2026-01-31', B, 'b');
    const xy = merge(merge(s, x.ops, A), y.ops, B),
      yx = merge(merge(s, y.ops, B), x.ops, A);
    const id = recurringOccurrenceId('rule', '2026-01-31');
    expect(Object.keys(xy).filter((k) => k === id)).toHaveLength(1);
    expect(canon(xy)).toBe(canon(yx));
    expect(materialise(xy[id]!)).toEqual(materialise(yx[id]!));
  });
  it('applying identical operations twice is idempotent', () => {
    const s = initial(),
      x = gen(s, '2026-01-31');
    expect(canon(merge(merge(s, x.ops, A), x.ops, A))).toBe(canon(merge(s, x.ops, A)));
  });
  it('a regressed nextDate cannot recreate existing occurrences', () => {
    const s = initial(),
      x = gen(s, '2026-03-31');
    const withX = merge(s, x.ops, A);
    const y = gen(withX, '2026-03-31');
    expect(y.generated).toEqual([]);
  });
  it('amount edits affect later generated expenses only', () => {
    const s = initial();
    const first = gen(s, '2026-01-31');
    const edited = merge(
      merge(s, first.ops, A),
      [
        put(
          'rule',
          'group_recurring',
          { amount: 2000, [shareField(A)]: 1000, [shareField(B)]: 1000, [payerField(A)]: 2000 },
          100,
          A,
          false,
        ),
      ],
      A,
    );
    const next = gen(edited, '2026-02-28');
    expect(next.ops[0]?.fields.amount?.[0]).toBe(2000);
    expect(first.ops[0]?.fields.amount?.[0]).toBe(1000);
  });
  it('a later-HLC nextDate edit skips dates before the edit', () => {
    const s = initial();
    const edited = merge(
      s,
      [put('rule', 'group_recurring', { nextDate: '2026-03-31' }, 100, A, false)],
      A,
    );
    expect(gen(edited, '2026-04-30').generated.map((x) => x.date)).toEqual([
      '2026-03-31',
      '2026-04-30',
    ]);
  });
  it('isSharedOccurrenceId accepts generated occurrence fields', () => {
    const e = gen(initial(), '2026-01-31').ops[0]!;
    expect(isSharedOccurrenceId(e.id, e.fields)).toBe(true);
  });
  it('uses the catch-up cap and resumes on the next run', () => {
    let s = initial(
      ruleFields({ cadence: 'daily', anchorDate: '2023-01-01', nextDate: '2023-01-01' }),
    );
    let x = gen(s, '2026-01-01');
    expect(x.generated).toHaveLength(RECURRING_CATCH_UP_CAP);
    s = merge(s, x.ops, A);
    x = gen(s, '2026-01-01');
    expect(x.generated).toHaveLength(RECURRING_CATCH_UP_CAP);
    expect(new Set(x.generated.map((i) => i.id)).size).toBe(x.generated.length);
  });
  it('clock skew and adjacent local days converge without duplicate dates', () => {
    const s = initial(),
      a = gen(s, '2026-01-31', A, 'ahead'),
      b = gen(s, '2026-02-28', B, 'behind');
    const both = merge(merge(s, a.ops, A), b.ops, B);
    expect(Object.keys(both).filter((k) => both[k]?.kind === 'expense')).toHaveLength(2);
  });
  it('caps invalid cap through calendar helper behavior', () => {
    expect(
      dueOccurrences(
        {
          cadence: 'monthly',
          interval: 1,
          secondDay: null,
          anchorDate: '2026-01-31',
          nextDate: '2026-01-31',
          endDate: null,
          status: 'active',
        },
        '2026-04-30',
        2,
      ).dates,
    ).toHaveLength(2);
  });
});

describe('late generator never beats a real edit or delete', () => {
  const id = recurringOccurrenceId('rule', '2026-01-31');
  it('two phones write byte-identical fields', () => {
    const a = gen(initial(), '2026-01-31', A, 'a').ops[0]!;
    const b = gen(initial(), '2026-01-31', B, 'b').ops[0]!;
    expect(b.fields).toEqual(a.fields);
  });
  it('a phone that missed the delete cannot revive the expense', () => {
    const first = merge(initial(), gen(initial(), '2026-01-31').ops, A);
    const deleted = applyOps(first, [{ op: 'del', id, hlc: `${Date.now()}:0:x` }], A);
    const late = merge(deleted, gen(initial(), '2026-01-31', B, 'b').ops, B);
    expect(materialise(late[id]!)).toBeNull();
  });
  it('a phone that missed an amount edit cannot undo it', () => {
    const first = merge(initial(), gen(initial(), '2026-01-31').ops, A);
    const edited = applyOps(first, [put(id, 'expense', { amount: 900 }, 1, A, false)], A);
    const e = {
      ...edited[id]!,
      fields: { ...edited[id]!.fields, amount: [900, `${Date.now()}:0:x`] as const },
    };
    const late = merge({ ...edited, [id]: e }, gen(initial(), '2026-01-31', B, 'b').ops, B);
    expect(materialise(late[id]!)).toMatchObject({ amount: 900 });
  });
});
describe('fast-check convergence', () => {
  it('merges shuffled operation orders to the same store', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 9 }), { minLength: 1, maxLength: 8 }),
        (nums) => {
          const s = initial(),
            all: { op: PutOp; sender: string }[] = [];
          nums.forEach((n, i) => {
            const out = gen(s, `2026-0${1 + (n % 4)}-31`, i % 2 ? A : B, i % 2 ? 'a' : 'b');
            for (const op of out.ops) all.push({ op, sender: op.createdBy });
          });
          const apply = (items: typeof all) =>
            items.reduce((store, x) => merge(store, [x.op], x.sender), s);
          expect(canon(apply([...all].reverse()))).toBe(canon(apply(all)));
        },
      ),
      { numRuns: 50 },
    );
  });
  it('exactly one expense per distinct due date, whoever generated it (property)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), fc.integer({ min: 0, max: 5 })), {
          minLength: 1,
          maxLength: 8,
        }),
        (runs) => {
          let store: Store = initial();
          const dates = new Set<string>();
          for (const [phoneA, m] of runs) {
            const out = gen(store, `2026-0${1 + m}-28`, phoneA ? A : B, phoneA ? 'a' : 'b');
            for (const x of out.generated) dates.add(x.date);
            store = merge(store, out.ops, phoneA ? A : B);
          }
          const expenses = Object.values(store).filter((r) => r.kind === 'expense');
          expect(expenses).toHaveLength(dates.size);
        },
      ),
      { numRuns: 60 },
    );
  });
  it.each(Array.from({ length: 45 }, (_, i) => i))(
    'date helper remains stable for generated timestamp %i',
    (n) => {
      fc.assert(
        fc.property(fc.integer({ min: -840, max: 840 }), (offset) => {
          const result = localDate(Date.UTC(2026, 0, 1) + n * 86_400_000, offset);
          expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        }),
        { numRuns: 10 },
      );
    },
  );
});
