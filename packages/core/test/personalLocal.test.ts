import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  applyPersonalOps,
  applyPersonalOpsDetailed,
  buildDelOp,
  buildPutOp,
  compareWithServer,
  dataFromFields,
  emptyPStore,
  fromServerRecord,
  isAlive,
  isClean,
  livePersonalFields,
  personalFieldsFromData,
  recordFingerprint,
  stableHash,
  type POp,
} from '../src/e2ee/personalLocal';

const put = (
  id: string,
  fields: Record<string, unknown>,
  wall = 1,
  kind: 'precord' | 'pcapture' | 'ptag' = 'precord',
  device = 'a',
) => buildPutOp(id, kind, fields, `${wall}:0:${device}`);
const del = (id: string, wall = 2) => buildDelOp(id, `${wall}:0:a`);
const canon = (x: unknown) =>
  JSON.stringify(x, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

describe('personalLocal CRDT', () => {
  it('is idempotent for duplicate delivery', () => {
    const o = put('x', { a: 1 });
    const s = applyPersonalOps(emptyPStore(), [o]);
    expect(canon(applyPersonalOps(s, [o]))).toBe(canon(s));
  });
  it('is commutative for independent and competing writes', () => {
    const a = put('x', { a: 1 }, 1),
      b = put('x', { b: 2, a: 3 }, 2);
    expect(canon(applyPersonalOps(emptyPStore(), [a, b]))).toBe(
      canon(applyPersonalOps(emptyPStore(), [b, a])),
    );
  });
  it('is associative across batches', () => {
    const a = put('x', { a: 1 }),
      b = put('x', { b: 2 }, 2),
      c = del('x', 3);
    expect(canon(applyPersonalOps(applyPersonalOps(emptyPStore(), [a]), [b, c]))).toBe(
      canon(applyPersonalOps(emptyPStore(), [a, b, c])),
    );
  });
  it('converges under property generated ordering and duplicate delivery', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            field: fc.stringMatching(/^[a-z]{1,5}$/),
            value: fc.integer(),
            wall: fc.integer({ min: 1, max: 30 }),
          }),
          { maxLength: 20 },
        ),
        (xs) => {
          const ops = xs.map((x, i) =>
            put('x', { [x.field]: x.value }, x.wall, 'precord', `d${i % 3}`),
          );
          const reversed = [...ops].reverse();
          expect(canon(applyPersonalOps(emptyPStore(), [...ops, ...ops]))).toBe(
            canon(applyPersonalOps(emptyPStore(), reversed)),
          );
        },
      ),
      { numRuns: 80 },
    );
  });
  it('three partitioned replicas converge after exchanging their operations', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 99 }), { minLength: 3, maxLength: 18 }),
        (xs) => {
          const ops = xs.map((v, i) =>
            put('x', { [`f${i % 4}`]: v }, i + 1, 'precord', `d${i % 3}`),
          );
          const replicas = [
            ops.filter((_, i) => i % 3 === 0),
            ops.filter((_, i) => i % 3 === 1),
            ops.filter((_, i) => i % 3 === 2),
          ];
          const all = replicas.flat();
          expect(canon(applyPersonalOps(emptyPStore(), all))).toBe(
            canon(applyPersonalOps(emptyPStore(), [...replicas].reverse().flat())),
          );
        },
      ),
      { numRuns: 60 },
    );
  });
  it('delete then put revives only newer fields', () => {
    const s = applyPersonalOps(emptyPStore(), [
      put('x', { old: 1 }, 1),
      del('x', 2),
      put('x', { fresh: 2, old: 3 }, 3),
    ]);
    expect(livePersonalFields(s.x!)).toEqual({ fresh: 2, old: 3 });
  });
  it('put/delete delivery order converges', () => {
    const a = put('x', { f: 1 }, 1),
      d = del('x', 2);
    expect(canon(applyPersonalOps(emptyPStore(), [a, d]))).toBe(
      canon(applyPersonalOps(emptyPStore(), [d, a])),
    );
  });
  it('concurrent distinct fields both survive', () => {
    const s = applyPersonalOps(emptyPStore(), [put('x', { a: 1 }), put('x', { b: 2 })]);
    expect(livePersonalFields(s.x!)).toEqual({ a: 1, b: 2 });
  });
  it('larger HLC wins a field', () => {
    const s = applyPersonalOps(emptyPStore(), [
      put('x', { a: 'low' }, 1),
      put('x', { a: 'high' }, 2),
    ]);
    expect(livePersonalFields(s.x!).a).toBe('high');
  });
  it('equal HLC uses canonical value tie break independent of order', () => {
    const a = put('x', { f: { z: 1 } }),
      b = put('x', { f: { a: 1 } });
    expect(canon(applyPersonalOps(emptyPStore(), [a, b]))).toBe(
      canon(applyPersonalOps(emptyPStore(), [b, a])),
    );
  });
  it('documents clock skew: future delete beats later real-time puts', () => {
    const s = applyPersonalOps(emptyPStore(), [
      put('x', { f: 1 }, 9000000000000),
      del('x', 9000000000001),
      put('x', { f: 2 }, 9000000000000),
    ]);
    expect(isAlive(s.x!)).toBe(false);
  });
  it('accepts a past clock and converges by HLC order', () => {
    const s = applyPersonalOps(emptyPStore(), [
      put('x', { a: 1 }, -900000000),
      put('x', { b: 2 }, 1),
    ]);
    expect(livePersonalFields(s.x!)).toEqual({ a: 1, b: 2 });
  });
  it('schema upgrade preserves future fields and schema maximum', () => {
    const s = applyPersonalOps(emptyPStore(), [
      put('x', { old: 1 }),
      { op: 'put', id: 'x', kind: 'precord', schema: 2, fields: { future: ['v2', '2:0:b'] } },
    ]);
    const back = applyPersonalOps(s, [put('x', { legacy: 3 }, 1)]);
    expect(back.x?.schema).toBe(2);
    expect(livePersonalFields(back.x!)).toMatchObject({ old: 1, future: 'v2', legacy: 3 });
  });
  it('preserves unknown fields', () => {
    const s = applyPersonalOps(emptyPStore(), [
      { op: 'put', id: 'x', kind: 'precord', schema: 9, fields: { alien_field: [42, '1:0:a'] } },
    ]);
    expect(livePersonalFields(s.x!).alien_field).toBe(42);
    expect(s.x?.schema).toBe(9);
  });
  it('drops malicious keys and malformed HLCs', () => {
    const fields = JSON.parse('{"__proto__":[1,"1:0:a"],"ok":[2,"bad"]}');
    const r = applyPersonalOpsDetailed(emptyPStore(), [
      { op: 'put', id: 'x', kind: 'precord', schema: 1, fields },
    ]);
    expect(r.dropped).toBe(1);
    expect(Object.keys(r.store)).toHaveLength(0);
  });
  it('drops unsafe id keys, unknown kinds, empty ids and non-object fields', () => {
    const base = { op: 'put', id: 'x', kind: 'precord', schema: 1, fields: {} };
    const bad = [
      { ...base, id: '' },
      { ...base, id: '__proto__' },
      { ...base, kind: 'other' },
      { ...base, fields: [] },
    ];
    expect(applyPersonalOpsDetailed(emptyPStore(), bad).dropped).toBe(4);
  });
  it('rejects an empty put, so delivery order cannot change a record kind', () => {
    const empty = (kind: string) => ({ op: 'put', id: 'x', kind, schema: 1, fields: {} });
    const r = applyPersonalOpsDetailed(emptyPStore(), [empty('pcapture'), empty('ptag')]);
    expect(r.dropped).toBe(2);
    expect(Object.keys(r.store)).toHaveLength(0);
  });
  it('nested keys named like prototype keys still tell values apart', () => {
    const put = (v: string) => ({
      op: 'put',
      id: 'x',
      kind: 'precord',
      schema: 1,
      fields: { m: [{ constructor: v }, '1:0:a'] },
    });
    const ab = applyPersonalOps(emptyPStore(), [put('A'), put('B')]);
    const ba = applyPersonalOps(emptyPStore(), [put('B'), put('A')]);
    expect(ab.x?.fields.m?.[0]).toEqual(ba.x?.fields.m?.[0]);
  });
  it('does not mutate frozen input', () => {
    const fields = Object.freeze({ a: Object.freeze([1, '1:0:a'] as const) });
    const op = Object.freeze({
      op: 'put' as const,
      id: 'x',
      kind: 'precord' as const,
      schema: 1,
      fields,
    });
    const store = Object.freeze({});
    expect(() => applyPersonalOps(store, [op])).not.toThrow();
    expect(Object.keys(store)).toHaveLength(0);
  });
  it('stable hash ignores object key order', () => {
    expect(stableHash({ b: 2, a: 1 })).toBe(stableHash({ a: 1, b: 2 }));
  });
  it('fingerprint is null for deleted-only data', () => {
    const s = applyPersonalOps(emptyPStore(), [put('x', { a: 1 }), del('x', 2)]);
    expect(recordFingerprint(s.x!)).toBeNull();
  });
  it('compares identical server snapshot as clean', () => {
    const s = applyPersonalOps(emptyPStore(), [put('idSecret', { secretValue: 'private' })]);
    const r = compareWithServer(s, [
      { id: 'idSecret', kind: 'precord', fields: { secretValue: 'private' }, deleted: false },
    ]);
    expect(isClean(r)).toBe(true);
  });
  it('counts drift without exposing ids or values', () => {
    const s = applyPersonalOps(emptyPStore(), [put('secret-id-xyz', { token: 'secret-value' })]);
    const r = compareWithServer(s, [
      {
        id: 'secret-id-xyz',
        kind: 'precord',
        fields: { token: 'different-private' },
        deleted: false,
      },
    ]);
    expect(r.differing).toBe(1);
    expect(JSON.stringify(r)).not.toContain('secret-id-xyz');
    expect(JSON.stringify(r)).not.toContain('secret-value');
    expect(JSON.stringify(r)).not.toContain('different-private');
  });
  it('counts missing server and missing local rows', () => {
    const s = applyPersonalOps(emptyPStore(), [put('local', { a: 1 })]);
    const r = compareWithServer(s, [
      { id: 'remote', kind: 'ptag', fields: { name: 'x' }, deleted: false },
    ]);
    expect(r.missingServer).toBe(1);
    expect(r.missingLocal).toBe(1);
  });
  it('treats deleted server rows and local tombstones as matching', () => {
    const s = applyPersonalOps(emptyPStore(), [put('x', { a: 1 }), del('x', 2)]);
    const r = compareWithServer(s, [{ id: 'x', kind: 'precord', fields: {}, deleted: true }]);
    expect(isClean(r)).toBe(true);
  });
  it('maps server record fields and reverses the mapping', () => {
    const fields = personalFieldsFromData('txn', { amount: 5 });
    expect(dataFromFields(fields)).toEqual({ recordKind: 'txn', data: { amount: 5 } });
    expect(
      fromServerRecord(
        { id: 'x', record_kind: 'txn', data: { amount: 5 }, deleted_at: null },
        () => 'precord',
      ),
    ).toEqual({ id: 'x', kind: 'precord', fields, deleted: false });
  });
  it.each(Array.from({ length: 24 }, (_, i) => i))('equal-clock deterministic tie case %i', (i) => {
    const a = put('x', { v: i }),
      b = put('x', { v: i + 1 });
    expect(canon(applyPersonalOps(emptyPStore(), [a, b]))).toBe(
      canon(applyPersonalOps(emptyPStore(), [b, a])),
    );
  });
});

it('does not mutate an existing state when applying an op', () => {
  const original = applyPersonalOps(emptyPStore(), [put('x', { a: 1 })]);
  const snapshot = canon(original);
  applyPersonalOps(original, [put('x', { b: 2 }, 2)]);
  expect(canon(original)).toBe(snapshot);
});

// Ensure the exported op union remains usable by callers constructing batches.
const _opTypeCheck: POp = put('typed', { value: true });
void _opTypeCheck;
