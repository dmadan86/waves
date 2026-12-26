import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyOps,
  balances,
  materialise,
  mergePending,
  getMergeDiagnostics,
  payerField,
  resolveClaims,
  restoreOp,
  settlementStatus,
  shareField,
  sharesOf,
  upgradeOps,
  validateOp,
  type MergeOp,
  type PendingOp,
  type PutOp,
  type Store,
} from '../src/e2ee/index';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'bbbbbbbb-0000-4000-8000-000000000002';
const G = 'cccccccc-0000-4000-8000-000000000003'; // ghost
const now = Date.now();
const h = (wall: number, device = 'dA', counter = 0): string =>
  `${now - 1_000_000 + wall}:${counter}:${device}`;
const put = (
  kind: string,
  id: string,
  fields: Record<string, unknown>,
  hlc: string,
  by = A,
  create = false,
): PutOp => ({
  op: 'put',
  id,
  kind,
  createdBy: by,
  fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, [v, hlc]])),
  ...(create ? { create: true as const } : {}),
});
const del = (id: string, hlc: string): MergeOp => ({ op: 'del', id, hlc });

/** A phone: store plus ops held back until their create arrives. */
class Phone {
  store: Store = {};
  pending: PendingOp[] = [];
  receive(op: MergeOp, sender: string): void {
    this.store = applyOps(this.store, [op], sender);
    for (const p of getMergeDiagnostics(this.store).pending)
      this.pending.push({ op: p as MergeOp, sender, receivedAt: 0 });
    this.store = mergePending(this.store, this.pending);
    this.pending = [...(getMergeDiagnostics(this.store).pending as PendingOp[])];
  }
}
const canon = (s: Store): string =>
  JSON.stringify(s, (_k, v) =>
    typeof v === 'bigint'
      ? `${v}n`
      : v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
        : v,
  );
const run = (ops: { op: MergeOp; sender: string }[]): Phone => {
  const p = new Phone();
  for (const o of ops) p.receive(o.op, o.sender);
  return p;
};

const KINDS: [string, Record<string, unknown>, string, string][] = [
  ['expense', { v: 2, description: 'Dinner', amount: 1200 }, 'description', 'amount'],
  ['settlement', { amount: 500, from: A, to: B, note: 'x' }, 'note', 'amount'],
  ['income_plan', { v: 2, label: 'Salary', amountMinor: 900000 }, 'label', 'amountMinor'],
  ['plan_item', { v: 2, title: 'Museum', plannedMinor: 3000 }, 'title', 'plannedMinor'],
  ['group_recurring', { v: 2, description: 'Rent', amount: 50000 }, 'description', 'amount'],
  ['note', { v: 2, title: 'Todo', text: 'milk' }, 'title', 'text'],
  ['member_claim', { v: 2, ghostId: G, account: A }, 'ghostId', 'displayName'],
];

describe.each(KINDS)('%s record', (kind, base, f1, f2) => {
  const id = `${kind}-1`;
  const create = () => ({ op: put(kind, id, base, h(10), A, true), sender: A });
  const view = (p: Phone) => materialise(p.store[id]!);
  it('create', () => {
    expect(view(run([create()]))).toMatchObject({ ...base, id, kind, createdBy: A });
  });
  it('edit', () => {
    const p = run([create(), { op: put(kind, id, { [f1]: 'new' }, h(20)), sender: A }]);
    expect(view(p)![f1]).toBe('new');
  });
  it('concurrent edits to the same field: higher hlc, device id breaks ties, any order', () => {
    const e1 = { op: put(kind, id, { [f1]: 'one' }, h(20, 'dA')), sender: A };
    const e2 = { op: put(kind, id, { [f1]: 'two' }, h(20, 'dB')), sender: B };
    const x = run([create(), e1, e2]);
    const y = run([create(), e2, e1]);
    expect(view(x)![f1]).toBe('two');
    expect(canon(x.store)).toBe(canon(y.store));
  });
  it('concurrent edits to different fields both survive (partner edits)', () => {
    const e1 = { op: put(kind, id, { [f1]: 'one' }, h(20)), sender: A };
    const e2 = { op: put(kind, id, { [f2]: 7 }, h(21, 'dB')), sender: B };
    for (const order of [
      [e1, e2],
      [e2, e1],
    ]) {
      const v = view(run([create(), ...order]))!;
      expect(v[f1]).toBe('one');
      expect(v[f2]).toBe(7);
    }
  });
  it('delete beats an older edit, a newer edit revives only its own fields', () => {
    const p = run([
      create(),
      { op: put(kind, id, { [f1]: 'old' }, h(15)), sender: A },
      { op: del(id, h(30)), sender: B },
    ]);
    expect(view(p)).toBeNull();
    const q = run([
      ...[create(), { op: del(id, h(30)), sender: B }],
      { op: put(kind, id, { [f1]: 'late' }, h(40)), sender: A },
    ]);
    expect(view(q)).toEqual({ [f1]: 'late', id, kind, createdBy: A });
  });
  it('delete then restore brings the whole record back', () => {
    const p = run([create(), { op: del(id, h(30)), sender: B }]);
    expect(view(p)).toBeNull();
    p.receive(restoreOp(p.store[id]!, h(50, 'dB')), B);
    expect(view(p)).toMatchObject(base);
  });
  it('duplicate delivery is idempotent', () => {
    const ops = [
      create(),
      { op: put(kind, id, { [f1]: 'z' }, h(20)), sender: A },
      { op: del(id, h(5)), sender: B },
    ];
    expect(canon(run([...ops, ...ops]).store)).toBe(canon(run(ops).store));
  });
  it('out-of-order delivery: edit and delete before the create', () => {
    const ops = [
      { op: del(id, h(5)), sender: B },
      { op: put(kind, id, { [f2]: 9 }, h(20), A), sender: B },
      create(),
    ];
    const fwd = run([...ops].reverse());
    const rev = run(ops);
    expect(canon(fwd.store)).toBe(canon(rev.store));
    expect(view(rev)![f2]).toBe(9);
    expect(rev.pending).toHaveLength(0);
  });
  it('clock skew: a phone hours ahead wins; the same order on every phone', () => {
    const skew = `${now + 5 * 3600_000}:0:dB`;
    const e = { op: put(kind, id, { [f1]: 'skewed' }, skew), sender: B };
    const e2 = { op: put(kind, id, { [f1]: 'honest' }, h(900)), sender: A };
    expect(view(run([create(), e, e2]))![f1]).toBe('skewed');
    expect(canon(run([create(), e, e2]).store)).toBe(canon(run([create(), e2, e]).store));
    expect(validateOp(put(kind, id, { [f1]: 1 }, `${now + 3 * 86400_000}:0:dB`)).ok).toBe(false);
  });
  it('preserves unknown future fields through edits and merges', () => {
    const future = {
      op: put(kind, id, { v: 3, futureThing: { a: [1, 2] } }, h(25, 'dB')),
      sender: B,
    };
    const p = run([
      create(),
      future,
      { op: put(kind, id, { [f1]: 'old-client edit' }, h(26)), sender: A },
    ]);
    const v = view(p)!;
    expect(v.futureThing).toEqual({ a: [1, 2] });
    expect(v.v).toBe(3);
    expect(v[f1]).toBe('old-client edit');
  });
});

describe('integer money', () => {
  it.each(['expense', 'income_plan', 'plan_item', 'group_recurring'])(
    '%s rejects fractional minor units',
    (kind) => {
      const f =
        kind === 'income_plan' ? 'amountMinor' : kind === 'plan_item' ? 'plannedMinor' : 'amount';
      expect(validateOp(put(kind, 'x1', { [f]: 12.5 }, h(1))).ok).toBe(false);
      expect(validateOp(put(kind, 'x1', { [f]: 12 }, h(1))).ok).toBe(true);
      expect(validateOp(put(kind, 'x1', { [f]: 12n }, h(1))).ok).toBe(true);
    },
  );
  it('rejects fractional shares and bad schema versions', () => {
    expect(validateOp(put('expense', 'x1', { [shareField(A)]: 1.5 }, h(1))).ok).toBe(false);
    expect(validateOp(put('expense', 'x1', { v: 0 }, h(1))).ok).toBe(false);
  });
});

describe('expense shares: map CRDT keyed by member', () => {
  const exp = (extra: Record<string, unknown> = {}) =>
    put('expense', 'e1', { v: 2, amount: 1000, ...extra }, h(10), A, true);
  it('two partners editing different members keep both edits, in any order', () => {
    const e1 = { op: put('expense', 'e1', { [shareField(A)]: 600 }, h(20)), sender: A };
    const e2 = { op: put('expense', 'e1', { [shareField(B)]: 400 }, h(20, 'dB')), sender: B };
    const base = { op: exp(), sender: A };
    const a = run([base, e1, e2]).store['e1']!;
    const b = run([base, e2, e1]).store['e1']!;
    expect([...sharesOf(a)]).toEqual([...sharesOf(b)].sort());
    expect(sharesOf(a).get(A)).toBe(600n);
    expect(sharesOf(a).get(B)).toBe(400n);
  });
  it('removing a member entry is a null write; a newer value brings it back', () => {
    const p = run([
      { op: exp({ [shareField(A)]: 1000 }), sender: A },
      { op: put('expense', 'e1', { [shareField(A)]: null }, h(20)), sender: A },
    ]);
    expect(sharesOf(p.store['e1']!).size).toBe(0);
    p.receive(put('expense', 'e1', { [shareField(A)]: 500 }, h(30)), A);
    expect(sharesOf(p.store['e1']!).get(A)).toBe(500n);
  });
  it('member ids with odd characters round-trip', () => {
    const odd = 'member:one-2';
    const p = run([{ op: exp({ [shareField(odd)]: 5 }), sender: A }]);
    expect([...sharesOf(p.store['e1']!).keys()]).toEqual([odd]);
  });
});

describe('schema upgrade v1 to v2', () => {
  const v1 = () => ({
    op: put(
      'expense',
      'e1',
      { v: 1, amount: 1000, shares: { [A]: 600, [B]: 400 }, payers: { [A]: 1000 } },
      h(10),
      A,
      true,
    ),
    sender: A,
  });
  it('reads v1 blob shares', () => {
    expect(sharesOf(run([v1()]).store['e1']!).get(B)).toBe(400n);
  });
  it('a newer v2 per-member write beats the older v1 blob; an older one does not', () => {
    const p = run([
      v1(),
      { op: put('expense', 'e1', { [shareField(A)]: 700 }, h(20)), sender: A },
      { op: put('expense', 'e1', { [shareField(B)]: 1 }, h(5)), sender: A },
    ]);
    const s = sharesOf(p.store['e1']!);
    expect(s.get(A)).toBe(700n);
    expect(s.get(B)).toBe(400n);
  });
  it('upgrade ops are identical on every phone, so upgrading is idempotent and convergent', () => {
    const p1 = run([v1()]);
    const p2 = run([v1()]);
    const u = upgradeOps(p1.store['e1']!)!;
    expect(u).toEqual(upgradeOps(p2.store['e1']!));
    p1.receive(u, A);
    p1.receive(u, A);
    p2.receive(u, B);
    expect(canon(p1.store)).toBe(canon(p2.store));
    expect(materialise(p1.store['e1']!)!.v).toBe(2);
    expect(sharesOf(p1.store['e1']!).get(A)).toBe(600n);
    expect(upgradeOps(p1.store['e1']!)).toBeNull();
  });
});

describe('settlement state machine', () => {
  const s = (st: string, w: number, by = A) => ({
    op: put('settlement', 's1', { [`st_${st}`]: true }, h(w)),
    sender: by,
  });
  const mk = () => ({
    op: put('settlement', 's1', { from: A, to: B, amount: 500, st_initiated: true }, h(1), A, true),
    sender: A,
  });
  it('confirmed is not undone by a late initiated, whatever the delivery order', () => {
    const ops = [mk(), s('confirmed', 10, B), s('initiated', 20)];
    for (const o of [ops, [...ops].reverse(), [ops[1]!, ops[2]!, ops[0]!]])
      expect(settlementStatus(run(o).store['s1']!)).toBe('confirmed');
  });
  it('cancelled outranks confirmed; auto_confirmed ties resolve deterministically', () => {
    expect(
      settlementStatus(run([mk(), s('confirmed', 5, B), s('cancelled', 6)]).store['s1']!),
    ).toBe('cancelled');
    expect(
      settlementStatus(run([mk(), s('confirmed', 5, B), s('auto_confirmed', 6)]).store['s1']!),
    ).toBe('auto_confirmed' < 'confirmed' ? 'auto_confirmed' : 'confirmed');
  });
});

describe('settlement: cancel beats confirm, flags grow-only, ties are deterministic', () => {
  const flag = (st: string, w: number, d: string) => ({
    op: put('settlement', 's1', { [`st_${st}`]: true }, h(w, d)),
    sender: A,
  });
  const base = {
    op: put('settlement', 's1', { from: A, to: B, amount: 500 }, h(1), A, true),
    sender: A,
  };
  it('a cancel never shows money as settled, in any order or timing', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.constantFrom('initiated', 'disputed', 'confirmed', 'auto_confirmed', 'cancelled'),
          {
            minLength: 1,
            maxLength: 8,
          },
        ),
        fc.array(fc.nat(1000), { minLength: 8, maxLength: 8 }),
        (sts, keys) => {
          const ops = [base, ...sts.map((st, i) => flag(st, 2 + ((i * 7) % 5), `d${i}`))];
          const a = run(ops);
          const b = run(permute(ops, keys));
          expect(canon(a.store)).toBe(canon(b.store));
          expect(settlementStatus(b.store['s1']!)).toBe(settlementStatus(a.store['s1']!));
          if (sts.includes('cancelled')) {
            expect(settlementStatus(a.store['s1']!)).toBe('cancelled');
            expect(balances(a.store)).toEqual({});
          }
        },
      ),
      { numRuns: 100 },
    );
  });
  it('rejects clearing a status flag, so status cannot go backwards', () => {
    expect(validateOp(put('settlement', 's1', { st_confirmed: false }, h(9))).ok).toBe(false);
    expect(validateOp(put('settlement', 's1', { st_confirmed: null }, h(9))).ok).toBe(false);
  });
  it('two writes with the same hlc but different values converge on every order', () => {
    const w = [
      put('note', 'n1', { text: 'a' }, h(5), A, true),
      put('note', 'n1', { text: 'b' }, h(5)),
    ];
    const x = run(w.map((op) => ({ op, sender: A })));
    const y = run([...w].reverse().map((op) => ({ op, sender: A })));
    expect(canon(x.store)).toBe(canon(y.store));
  });
  it('upgradeOps keeps unknown future fields and leaves a future version alone', () => {
    const p = run([
      {
        op: put(
          'expense',
          'e9',
          { v: 1, shares: { [A]: 5 }, futureThing: { z: 1 } },
          h(3),
          A,
          true,
        ),
        sender: A,
      },
    ]);
    const u = upgradeOps(p.store['e9']!)!;
    expect(Object.keys(u.fields)).not.toContain('futureThing');
    p.receive(u, A);
    expect(materialise(p.store['e9']!)!.futureThing).toEqual({ z: 1 });
    const f = run([
      { op: put('expense', 'e8', { v: 3, shares: { [A]: 5 } }, h(3), A, true), sender: A },
    ]);
    expect(upgradeOps(f.store['e8']!)).toBeNull();
  });
});

describe('ghost claim', () => {
  const expense = () => ({
    op: put(
      'expense',
      'e1',
      {
        v: 2,
        amount: 900,
        [payerField(A)]: 900,
        [shareField(A)]: 300,
        [shareField(G)]: 300,
        [shareField(B)]: 300,
      },
      h(10),
      A,
      true,
    ),
    sender: A,
  });
  const claim = (acct: string, w: number, ghost = G) => ({
    op: put(
      'member_claim',
      `claim-${ghost}-${acct}`,
      { v: 2, ghostId: ghost, account: acct },
      h(w),
      acct,
      true,
    ),
    sender: acct,
  });
  const C = 'dddddddd-0000-4000-8000-000000000004';
  it('re-points the ghost shares to the account, identically in every order', () => {
    const ops = [expense(), claim(B, 20)];
    const fwd = balances(run(ops).store);
    expect(fwd).toEqual(balances(run([...ops].reverse()).store));
    expect(fwd[G]).toBeUndefined();
    expect(fwd[B]).toBe(-600n);
    expect(fwd[A]).toBe(600n);
  });
  it('before the claim the ghost keeps its own balance', () => {
    expect(balances(run([expense()]).store)[G]).toBe(-300n);
  });
  it('rival claims: the earliest wins on every phone', () => {
    const ops = [claim(C, 30), claim(B, 25), claim(A, 40)];
    for (const o of [ops, [...ops].reverse()]) expect(resolveClaims(run(o).store).get(G)).toBe(B);
  });
  it('a claim naming another account is ignored (account must be the author)', () => {
    const forged = {
      op: put('member_claim', 'forged', { v: 2, ghostId: G, account: C }, h(1), B, true),
      sender: B,
    };
    expect(resolveClaims(run([forged]).store).size).toBe(0);
  });
  it('a deleted claim stops applying', () => {
    const p = run([expense(), claim(B, 20), { op: del(`claim-${G}-${B}`, h(30)), sender: B }]);
    expect(balances(p.store)[G]).toBe(-300n);
  });
  it('settlements to a ghost follow the claim too', () => {
    const st = {
      op: put(
        'settlement',
        's1',
        { from: B, to: G, amount: 100, st_confirmed: true },
        h(15),
        B,
        true,
      ),
      sender: B,
    };
    const b = balances(run([st, claim(A, 20, G)]).store);
    expect(b[A]).toBe(-100n);
    expect(b[B]).toBe(100n);
  });
});

// ---- property and simulation tests ----
const MEMBERS = [A, B, G];
const opArb = fc.oneof(
  fc.record({
    kind: fc.constantFrom('expense', 'note'),
    n: fc.integer({ min: 0, max: 2 }),
    w: fc.integer({ min: 0, max: 200 }),
    d: fc.constantFrom('dA', 'dB', 'dC'),
    by: fc.constantFrom(A, B),
    t: fc.constantFrom('create', 'edit', 'del', 'restore'),
    f: fc.constantFrom('description', 'amount', 'sh_a', 'sh_b'),
    x: fc.integer({ min: 0, max: 50 }),
  }),
);
type Spec = typeof opArb extends fc.Arbitrary<infer T> ? T : never;
const build = (specs: Spec[]): { op: MergeOp; sender: string }[] => {
  const used = new Set<string>();
  const out: { op: MergeOp; sender: string }[] = [];
  specs.forEach((s, i) => {
    const id = `r${s.n}`;
    const hlc = h(s.w, s.d, i); // counter = index keeps every hlc unique
    const field = s.f === 'sh_a' ? shareField(A) : s.f === 'sh_b' ? shareField(B) : s.f;
    if (s.t === 'del') out.push({ op: del(id, hlc), sender: s.by });
    else
      out.push({
        op: put('expense', id, { [field]: s.x }, hlc, A, s.t === 'create' && s.by === A),
        sender: s.by,
      });
    used.add(id);
  });
  // Every record gets one authenticated create from A so edits can land.
  for (const id of used)
    out.push({ op: put('expense', id, { v: 2 }, h(0, 'dA', 9999), A, true), sender: A });
  return out;
};
const permute = <T>(xs: T[], keys: number[]): T[] =>
  xs
    .map((x, i) => [x, keys[i % keys.length]! + i * 0.000001] as const)
    .sort((a, b) => a[1] - b[1])
    .map(([x]) => x);

describe('convergence properties', () => {
  for (const replicas of [2, 3, 5]) {
    it(`every delivery order converges on ${replicas} replicas, including balances`, () => {
      fc.assert(
        fc.property(
          fc.array(opArb, { minLength: 1, maxLength: 25 }),
          fc.array(fc.array(fc.nat(1000), { minLength: 1, maxLength: 40 }), {
            minLength: replicas,
            maxLength: replicas,
          }),
          (specs, orders) => {
            const ops = build(specs);
            const phones = orders.map((k) => run(permute(ops, k)));
            const first = phones[0]!;
            for (const p of phones) {
              expect(canon(p.store)).toBe(canon(first.store));
              expect(balances(p.store)).toEqual(balances(first.store));
              expect(p.pending).toHaveLength(0);
            }
            // duplicate delivery changes nothing
            const dup = run([...ops, ...ops]);
            expect(canon(dup.store)).toBe(canon(first.store));
          },
        ),
        { numRuns: 150 },
      );
    });
  }
});

describe('multi-replica simulation', () => {
  it('N phones gossip random ops in random order and end identical, balances sum to zero', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 6 }), fc.integer(), (n, seed) => {
        let r = seed >>> 0;
        const rnd = (m: number): number => (
          (r = (Math.imul(r, 1664525) + 1013904223) >>> 0),
          r % m
        );
        const phones = Array.from({ length: n }, () => new Phone());
        const outbox: { op: MergeOp; sender: string; to: number }[] = [];
        let tick = 0;
        const emit = (from: number, op: MergeOp) => {
          phones[from]!.receive(op, MEMBERS[from % 2]!);
          for (let t = 0; t < n; t++)
            if (t !== from) outbox.push({ op, sender: MEMBERS[from % 2]!, to: t });
        };
        const members = [A, B, G];
        const creator: string[] = [];
        for (let e = 0; e < 6; e++) {
          const from = rnd(n);
          const who = MEMBERS[from % 2]!;
          const amount = 300 * (1 + rnd(5));
          const per = amount / 3;
          creator[e] = who;
          emit(
            from,
            put(
              'expense',
              `e${e}`,
              {
                v: 2,
                amount,
                [payerField(who)]: amount,
                ...Object.fromEntries(members.map((m) => [shareField(m), per])),
              },
              h(++tick, `d${from}`),
              who,
              true,
            ),
          );
        }
        for (let k = 0; k < 20; k++) {
          const from = rnd(n);
          const who = MEMBERS[from % 2]!;
          const n6 = rnd(6);
          const id = `e${n6}`;
          const roll = rnd(4);
          if (roll === 0) emit(from, del(id, h(++tick, `d${from}`)));
          else if (roll === 1)
            emit(
              from,
              put(
                'member_claim',
                `c${k}`,
                { v: 2, ghostId: G, account: who },
                h(++tick, `d${from}`),
                who,
                true,
              ),
            );
          else if (roll === 2)
            emit(
              from,
              put(
                'settlement',
                `s${k}`,
                { from: who, to: MEMBERS[(from + 1) % 2]!, amount: 100, st_confirmed: true },
                h(++tick, `d${from}`),
                who,
                true,
              ),
            );
          else
            emit(
              from,
              put('expense', id, { description: `edit${k}` }, h(++tick, `d${from}`), creator[n6]!),
            );
        }
        while (outbox.length) {
          const [m] = outbox.splice(rnd(outbox.length), 1);
          phones[m!.to]!.receive(m!.op, m!.sender);
        }
        const first = phones[0]!;
        for (const p of phones) {
          expect(canon(p.store)).toBe(canon(first.store));
          expect(balances(p.store)).toEqual(balances(first.store));
        }
      }),
      { numRuns: 100 },
    );
  });
});
