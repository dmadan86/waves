import { describe, expect, it } from 'vitest';

import {
  canonicalJson,
  checkBody,
  countsOf,
  digestOf,
  planExtras,
  sanitizeCaptures,
  sanitizeTags,
  stampV2,
  type BackupCapture,
  type BackupTag,
} from '../src/lib/backup/bodyV2';

const capture = (id: string, over: Partial<BackupCapture> = {}): BackupCapture => ({
  id,
  data: { description: 'tea', nested: { future: true } },
  createdAt: '2026-12-01',
  deletedAt: null,
  ...over,
});
const tag = (id: string, over: Partial<BackupTag> = {}): BackupTag => ({
  id,
  data: { label: 'Food', future: ['x'] },
  deletedAt: null,
  ...over,
});
const sanitized = (body: ReturnType<typeof stampV2>) => ({
  records: body.records ?? [],
  captures: body.captures,
  tags: body.tags,
  couple: body.couple ?? [],
  files: body.files ?? [],
});

describe('body v2 stamp and check', () => {
  it('round trips through JSON', () => {
    const body = stampV2({
      ownerId: 'me',
      createdAt: 'now',
      records: [{ id: 'r', data: { a: 1 } }],
      captures: [capture('c')],
      tags: [tag('t')],
    });
    const parsed = JSON.parse(JSON.stringify(body)) as typeof body;
    expect(checkBody(parsed, sanitized(parsed))).toEqual({ ok: true, version: 2, ext: {} });
  });
  it('adds empty capture and tag arrays', () => {
    expect(stampV2({ records: [] })).toMatchObject({
      captures: [],
      tags: [],
      counts: { records: 0, captures: 0, tags: 0, couple: 0, files: 0 },
    });
  });
  it('counts absent collections as zero', () =>
    expect(countsOf({ records: [] })).toEqual({
      records: 0,
      captures: 0,
      tags: 0,
      couple: 0,
      files: 0,
    }));
  it('accepts legacy v1 bodies', () =>
    expect(
      checkBody({ records: [] }, { records: [], captures: [], tags: [], couple: [], files: [] }),
    ).toEqual({ ok: true, version: 1, ext: {} }));
  it('accepts explicit v1', () =>
    expect(
      checkBody(
        { bodyVersion: 1, records: [] },
        { records: [], captures: [], tags: [], couple: [], files: [] },
      ).ok,
    ).toBe(true));
  it('rejects newer versions', () =>
    expect(checkBody({ bodyVersion: 3 }, {} as never)).toMatchObject({
      ok: false,
      reason: 'newer-version',
    }));
  for (const version of [0, '2', 1.5, null])
    it(`rejects invalid version ${String(version)}`, () =>
      expect(checkBody({ bodyVersion: version }, {} as never)).toMatchObject({
        ok: false,
        reason: 'bad-version',
      }));
  it('requires counts and digest', () =>
    expect(checkBody({ bodyVersion: 2, records: [] }, {} as never)).toMatchObject({
      ok: false,
      reason: 'malformed',
    }));
  it('requires a digest string', () => {
    const b = stampV2({ records: [] });
    expect(checkBody({ ...b, digest: 4 }, sanitized(b))).toMatchObject({
      ok: false,
      reason: 'malformed',
    });
  });
  it('checks raw counts when sanitization drops a row', () => {
    const b = stampV2({ records: [{ id: 'a' }, { nope: true }] });
    expect(
      checkBody(b, { records: [{ id: 'a' }], captures: [], tags: [], couple: [], files: [] }),
    ).toMatchObject({ ok: false, reason: 'count-mismatch' });
  });
  it('rejects duplicated rows when counts are stale', () => {
    const b = stampV2({ records: [{ id: 'a' }] });
    expect(checkBody({ ...b, records: [...b.records, ...b.records] }, sanitized(b))).toMatchObject({
      ok: false,
      reason: 'count-mismatch',
    });
  });
  it('preserves unknown top-level fields', () => {
    const b = stampV2({ records: [], future: { yes: true } });
    expect(checkBody(b, sanitized(b))).toMatchObject({ ok: true, ext: { future: { yes: true } } });
  });
  it('refuses a non-object body', () =>
    expect(checkBody(null, {} as never)).toMatchObject({ ok: false, reason: 'malformed' }));
  it('digests a large body', () => {
    const b = stampV2({
      records: Array.from({ length: 20000 }, (_, i) => ({ id: `r${i}`, data: { i } })),
      captures: Array.from({ length: 5000 }, (_, i) => capture(`c${i}`)),
      tags: Array.from({ length: 2000 }, (_, i) => tag(`t${i}`)),
    });
    expect(checkBody(b, sanitized(b))).toMatchObject({ ok: true, version: 2 });
  });
});

describe('canonical digest', () => {
  const base = {
    records: [{ id: 'r1', data: { z: 1, a: 2 } }],
    captures: [capture('c1')],
    tags: [tag('t1')],
    couple: [{ groupId: 'g' }],
    files: [{ hash: 'h', path: 'p' }],
  };
  it('ignores object key order', () =>
    expect(canonicalJson({ z: 2, a: { y: 1, x: 0 } })).toBe(
      canonicalJson({ a: { x: 0, y: 1 }, z: 2 }),
    ));
  it('preserves nested array order', () =>
    expect(canonicalJson({ a: [1, 2] })).not.toBe(canonicalJson({ a: [2, 1] })));
  it('is independent of input order', () =>
    expect(digestOf({ ...base, records: [...base.records].reverse() })).toBe(digestOf(base)));
  it('changes when an id is added', () =>
    expect(digestOf({ records: [] })).not.toBe(digestOf({ records: [{ id: 'a' }] })));
  it('changes when an id is removed', () =>
    expect(digestOf({ records: [{ id: 'a' }] })).not.toBe(digestOf({ records: [] })));
  it('changes when an id changes', () =>
    expect(digestOf({ records: [{ id: 'a' }] })).not.toBe(digestOf({ records: [{ id: 'b' }] })));
  it('changes when content changes', () =>
    expect(digestOf({ records: [{ id: 'a', data: { x: 1 } }] })).not.toBe(
      digestOf({ records: [{ id: 'a', data: { x: 2 } }] }),
    ));
  it('changes when an item moves between kinds', () =>
    expect(digestOf({ records: [{ id: 'x' }] })).not.toBe(digestOf({ captures: [{ id: 'x' }] })));
  it('detects tampering with item data', () => {
    const b = stampV2({ records: [{ id: 'r', data: { n: 1 } }] });
    const tampered = { ...b, records: [{ id: 'r', data: { n: 2 } }] };
    expect(checkBody(tampered, sanitized(b))).toMatchObject({
      ok: false,
      reason: 'digest-mismatch',
    });
  });
  it('handles unicode and emoji', () =>
    expect(digestOf({ records: [{ id: '🫖東京', data: { note: '💸' } }] })).toHaveLength(64));
  it('handles empty bodies', () =>
    expect(
      checkBody(stampV2({ records: [] }), {
        records: [],
        captures: [],
        tags: [],
        couple: [],
        files: [],
      }),
    ).toMatchObject({ ok: true, version: 2 }));
  it('is deterministic for seeded shuffles', () => {
    const rows = Array.from({ length: 100 }, (_, i) => ({ id: `r${i}`, data: { i } }));
    const expected = digestOf({ records: rows });
    let seed = 17;
    for (let round = 0; round < 40; round++) {
      const shuffled = [...rows];
      for (let i = shuffled.length - 1; i > 0; i--) {
        seed = (seed * 48271) % 2147483647;
        const j = seed % (i + 1);
        [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
      }
      expect(digestOf({ records: shuffled })).toBe(expected);
    }
  });
});

describe('sanitize extras', () => {
  it('drops missing ids, array data, and null rows', () => {
    expect(
      sanitizeCaptures([
        null,
        { data: {} },
        { id: 'a', data: [], deletedAt: null },
        capture('ok'),
      ]).map((x) => x.id),
    ).toEqual(['ok']);
  });
  it('defaults missing capture createdAt to empty string', () =>
    expect(sanitizeCaptures([{ id: 'a', data: {}, deletedAt: null }])[0]?.createdAt).toBe(''));
  it('preserves opaque nested capture data', () =>
    expect(sanitizeCaptures([capture('a')])[0]?.data).toEqual(capture('a').data));
  it('preserves opaque nested tag data', () =>
    expect(sanitizeTags([tag('a')])[0]?.data).toEqual(tag('a').data));
  it('drops malformed tags', () =>
    expect(
      sanitizeTags([
        { id: '', data: {}, deletedAt: null },
        { id: 'a', data: null, deletedAt: null },
        tag('ok'),
      ]).map((x) => x.id),
    ).toEqual(['ok']));
  it('returns empty for non-array input', () => expect(sanitizeTags({})).toEqual([]));
});

describe('extra restore plan', () => {
  it('is idempotent', () => {
    const body = { captures: [capture('a')], tags: [tag('t')] };
    const first = planExtras(new Set(), new Set(), body);
    expect(
      planExtras(
        new Set(first.captures.map((x) => x.id)),
        new Set(first.tags.map((x) => x.id)),
        body,
      ),
    ).toMatchObject({ captures: [], tags: [] });
  });
  it('deduplicates ids and uses first row in deterministic order', () => {
    const result = planExtras(new Set(), new Set(), {
      captures: [capture('b'), capture('a', { createdAt: 'z' }), capture('a', { createdAt: 'a' })],
    });
    expect(result.captures.map((x) => x.id)).toEqual(['a', 'b']);
    expect(result.captures[0]?.createdAt).toBe('a');
  });
  it('skips tombstones and counts them', () =>
    expect(
      planExtras(new Set(), new Set(), { captures: [capture('x', { deletedAt: 'gone' })] }),
    ).toMatchObject({ captures: [], deleted: 1 }));
  it('skips local ids and counts them', () =>
    expect(
      planExtras(new Set(['a']), new Set(['t']), { captures: [capture('a')], tags: [tag('t')] }),
    ).toMatchObject({ capturesAlreadyHere: 1, tagsAlreadyHere: 1 }));
  it('sorts output ids', () =>
    expect(
      planExtras(new Set(), new Set(), { captures: [capture('z'), capture('a')] }).captures.map(
        (x) => x.id,
      ),
    ).toEqual(['a', 'z']));
  it('is deterministic under shuffled input', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id) => capture(id));
    expect(planExtras(new Set(), new Set(), { captures: rows }).captures).toEqual(
      planExtras(new Set(), new Set(), { captures: [...rows].reverse() }).captures,
    );
  });
  it('converges when two backup plans are applied in either order', () => {
    const a = ['a', 'b', 'c'].map((id) => capture(id));
    const b = ['b', 'd', 'e'].map((id) => capture(id));
    const restored = (first: BackupCapture[], second: BackupCapture[]) => {
      const one = planExtras(new Set(), new Set(), { captures: first }).captures;
      const two = planExtras(new Set(one.map((x) => x.id)), new Set(), {
        captures: second,
      }).captures;
      return new Set([...one, ...two].map((x) => x.id));
    };
    expect(restored(a, b)).toEqual(restored(b, a));
  });
  it('converges across seeded random bodies', () => {
    let seed = 23;
    for (let round = 0; round < 40; round++) {
      const next = () => {
        seed = (seed * 48271) % 2147483647;
        return seed % 12;
      };
      const a = Array.from({ length: 8 }, () => capture(`c${next()}`));
      const b = Array.from({ length: 8 }, () => capture(`c${next()}`));
      const union = (first: BackupCapture[], second: BackupCapture[]) => {
        const initial = planExtras(new Set(), new Set(), { captures: first }).captures;
        const rest = planExtras(new Set(initial.map((x) => x.id)), new Set(), {
          captures: second,
        }).captures;
        return [...new Set([...initial, ...rest].map((x) => x.id))].sort();
      };
      expect(union(a, b)).toEqual(union(b, a));
    }
  });
  it('handles empty input', () =>
    expect(planExtras(new Set(), new Set(), {})).toMatchObject({
      captures: [],
      tags: [],
      deleted: 0,
    }));
});
