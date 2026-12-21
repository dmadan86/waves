/**
 * Body version 2 wired into the backup: write (flag on / off), seal and open,
 * restore (always accepted), tamper refusal, older bodies, unknown fields, and
 * the captures and tags a restore writes back to the queue.
 */
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK: 'a',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'b',
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
  deleteItemAsync: async () => undefined,
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
}));

const { buildBody, serializeBody, parseBody, planRestore, backupAad, BackupOpenError } =
  await import('../src/lib/backup/payload');
const { sealBackup, openBackup, mintRecoveryKey, backupNonce } =
  await import('../src/lib/backup/recoveryKey');
const { capturesToBackup, tagsToBackup, extraMutations } = await import('../src/lib/backup/extras');
const { MutationKind, categoryTagsScope } = await import('@waves/core');

const OWNER = 'owner-1';
const NOW = new Date('2026-12-21T10:00:00.000Z');

const rec = (id: string, over: object = {}) => ({
  id,
  record_kind: 'txn',
  data: { amount: '100' },
  created_at: '2026-12-01T00:00:00.000Z',
  deleted_at: null,
  ...over,
});
const cap = (id: string, over: object = {}) => ({
  id,
  createdAt: '2026-12-02T00:00:00.000Z',
  deletedAt: null,
  data: { captureId: id, description: `cap ${id}`, amount: '250', currency: 'INR' },
  ...over,
});
const tag = (id: string, over: object = {}) => ({
  id,
  deletedAt: null,
  data: { tagId: id, label: `tag ${id}`, sortOrder: 1, hidden: false },
  ...over,
});

function roundTrip(plain: string) {
  const key = mintRecoveryKey();
  const sealed = sealBackup(key, backupNonce(), plain, backupAad(OWNER));
  return parseBody(openBackup(key, sealed, backupAad(OWNER)), OWNER);
}

describe('writing', () => {
  it('flag off: the body is byte-identical to the legacy JSON', () => {
    const body = buildBody(OWNER, [rec('a'), rec('b')], NOW);
    expect(serializeBody(body, false)).toBe(JSON.stringify(body));
    expect(serializeBody(body, false)).not.toContain('bodyVersion');
  });

  it('flag on: version 2 with counts and digest, captures and tags sorted', () => {
    const body = buildBody(
      OWNER,
      [rec('a')],
      NOW,
      [],
      [],
      {},
      {
        captures: [cap('z'), cap('a')],
        tags: [tag('t2'), tag('t1')],
      },
    );
    const json = JSON.parse(serializeBody(body, true));
    expect(json.bodyVersion).toBe(2);
    expect(json.counts).toMatchObject({ records: 1, captures: 2, tags: 2 });
    expect(json.digest).toMatch(/^[0-9a-f]{64}$/);
    expect(json.captures.map((c: { id: string }) => c.id)).toEqual(['a', 'z']);
  });
});

describe('round trip through seal and open', () => {
  it('returns every kind, version 2', () => {
    const body = buildBody(
      OWNER,
      [rec('a'), rec('b')],
      NOW,
      [],
      [],
      {},
      {
        captures: [cap('c1')],
        tags: [tag('t1')],
      },
    );
    const back = roundTrip(serializeBody(body, true));
    expect(back.bodyVersion).toBe(2);
    expect(back.records.map((r) => r.id)).toEqual(['a', 'b']);
    expect(back.captures).toEqual(body.captures);
    expect(back.tags).toEqual(body.tags);
  });

  it('an empty version 2 body round trips', () => {
    const back = roundTrip(
      serializeBody(buildBody(OWNER, [], NOW, [], [], {}, { captures: [], tags: [] }), true),
    );
    expect(back.captures).toEqual([]);
    expect(back.records).toEqual([]);
  });

  it('a legacy body (no version) still restores, with no extras', () => {
    const back = roundTrip(serializeBody(buildBody(OWNER, [rec('a')], NOW), false));
    expect(back.bodyVersion).toBeUndefined();
    expect(back.captures).toBeUndefined();
    expect(planRestore(new Set(), back).extras.captures).toEqual([]);
  });

  it('a version-1 stamped body restores like a legacy one', () => {
    const plain = JSON.stringify({ ...buildBody(OWNER, [rec('a')], NOW), bodyVersion: 1 });
    expect(roundTrip(plain).records).toHaveLength(1);
  });

  it('restore accepts version 2 whatever the flag says (parse never reads the flag)', () => {
    const body = buildBody(OWNER, [rec('a')], NOW, [], [], {}, { captures: [cap('c')], tags: [] });
    expect(parseBody(serializeBody(body, true), OWNER).captures).toHaveLength(1);
  });

  it('large body: 5000 records, 2000 captures, 500 tags', () => {
    const body = buildBody(
      OWNER,
      Array.from({ length: 5000 }, (_, i) => rec(`r${i}`)),
      NOW,
      [],
      [],
      {},
      {
        captures: Array.from({ length: 2000 }, (_, i) => cap(`c${i}`)),
        tags: Array.from({ length: 500 }, (_, i) => tag(`t${i}`)),
      },
    );
    const back = roundTrip(serializeBody(body, true));
    expect(back.records).toHaveLength(5000);
    expect(back.captures).toHaveLength(2000);
    expect(back.tags).toHaveLength(500);
  });
});

describe('refusing a damaged body', () => {
  const v2 = () =>
    JSON.parse(
      serializeBody(
        buildBody(
          OWNER,
          [rec('a'), rec('b')],
          NOW,
          [],
          [],
          {},
          {
            captures: [cap('c1'), cap('c2')],
            tags: [tag('t1')],
          },
        ),
        true,
      ),
    );

  it('a dropped record is a count mismatch', () => {
    const j = v2();
    j.records.pop();
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(BackupOpenError);
  });
  it('a dropped capture is refused', () => {
    const j = v2();
    j.captures.pop();
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
  it('an edited capture amount is refused (digest)', () => {
    const j = v2();
    j.captures[0].data.amount = '999999';
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
  it('a row corrupted into an unusable shape is refused, not silently shortened', () => {
    const j = v2();
    j.tags[0] = { nope: true };
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
  it('counts or digest removed from a version 2 body is refused', () => {
    const j = v2();
    delete j.digest;
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
  it('a newer body version is refused rather than guessed at', () => {
    const j = v2();
    j.bodyVersion = 3;
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
  it('another account is still refused', () => {
    expect(() => parseBody(JSON.stringify(v2()), 'someone-else')).toThrow(BackupOpenError);
  });
  it('truncated JSON is refused', () => {
    expect(() => parseBody(JSON.stringify(v2()).slice(0, 80), OWNER)).toThrow(BackupOpenError);
  });
});

describe('unknown fields', () => {
  it('survive parse and a re-seal, and the digest still holds', () => {
    const j = JSON.parse(
      serializeBody(
        buildBody(OWNER, [rec('a')], NOW, [], [], {}, { captures: [cap('c')], tags: [] }),
        true,
      ),
    );
    j.futureThing = { x: 1 };
    const body = parseBody(JSON.stringify(j), OWNER);
    expect(body.ext).toEqual({ futureThing: { x: 1 } });
    const again = JSON.parse(serializeBody(body, false)); // already v2: never downgraded
    expect(again.futureThing).toEqual({ x: 1 });
    expect(again.bodyVersion).toBe(2);
    expect(again.captures).toHaveLength(1);
    expect(() => parseBody(JSON.stringify(again), OWNER)).not.toThrow();
  });

  it('unknown fields inside a record, capture and tag are untouched', () => {
    const body = buildBody(
      OWNER,
      [rec('a', { data: { amount: '1', extra: [1, { y: 2 }] } })],
      NOW,
      [],
      [],
      {},
      {
        captures: [cap('c', { data: { captureId: 'c', description: 'd', futureField: 'f' } })],
        tags: [tag('t', { data: { tagId: 't', glyph: 'x' } })],
      },
    );
    const back = roundTrip(serializeBody(body, true));
    expect(back.records[0]?.data).toEqual({ amount: '1', extra: [1, { y: 2 }] });
    expect(back.captures?.[0]?.data.futureField).toBe('f');
    expect(back.tags?.[0]?.data.glyph).toBe('x');
  });

  it('re-sealing after files are dropped (upgrade to Extra) stays valid', () => {
    const file = {
      kind: 'photo',
      path: `personal-photos/${OWNER}/a.jpg`,
      hash: 'a'.repeat(64),
      size: 3,
    };
    const body = buildBody(
      OWNER,
      [rec('a')],
      NOW,
      [],
      [file as never],
      {},
      { captures: [cap('c')], tags: [] },
    );
    const first = parseBody(serializeBody(body, true), OWNER);
    const outgoing = { ...first, files: undefined, docIndex: undefined };
    expect(() => parseBody(serializeBody(outgoing, false), OWNER)).not.toThrow();
  });
});

describe('restore plan', () => {
  const body = () =>
    parseBody(
      serializeBody(
        buildBody(
          OWNER,
          [rec('a')],
          NOW,
          [],
          [],
          {},
          {
            captures: [cap('c1'), cap('c2'), cap('c3', { deletedAt: '2026-12-03T00:00:00.000Z' })],
            tags: [tag('t1'), tag('t2')],
          },
        ),
        true,
      ),
      OWNER,
    );

  it('brings back what is missing, skips what is here and tombstones', () => {
    const plan = planRestore(new Set(), body(), new Set(['c1']), new Set(['t2']));
    expect(plan.extras.captures.map((c) => c.id)).toEqual(['c2']);
    expect(plan.extras.tags.map((t) => t.id)).toEqual(['t1']);
    expect(plan.extras.capturesAlreadyHere).toBe(1);
    expect(plan.extras.tagsAlreadyHere).toBe(1);
    expect(plan.extras.deleted).toBe(1);
  });

  it('is idempotent: restoring twice writes nothing the second time', () => {
    const first = planRestore(new Set(), body());
    const second = planRestore(
      new Set(),
      body(),
      new Set(first.extras.captures.map((c) => c.id)),
      new Set(first.extras.tags.map((t) => t.id)),
    );
    expect(second.extras.captures).toEqual([]);
    expect(second.extras.tags).toEqual([]);
  });

  it('writes tags first, then captures, to the right scopes', () => {
    const plan = planRestore(new Set(), body());
    const m = extraMutations(OWNER, plan.extras);
    expect(m.map((x) => x.kind)).toEqual([
      MutationKind.TagCreate,
      MutationKind.TagCreate,
      MutationKind.CaptureCreate,
      MutationKind.CaptureCreate,
    ]);
    expect(m[0]?.scope).toBe(categoryTagsScope(OWNER));
    expect(m[2]?.scope).toBe(OWNER);
    expect(m[2]?.payload.captureId).toBe('c1');
  });
});

describe('mirror rows to backup rows', () => {
  const mirrorCapture = (id: string, status: 'open' | 'assigned') =>
    ({
      id,
      owner_user_id: OWNER,
      description: 'Lunch',
      category: 'food',
      category_meta: null,
      expense_date: '2026-12-01',
      currency: 'INR',
      amount: '1200',
      notes: null,
      photo_path: null,
      raw_text: null,
      parsed: null,
      payment_method: 'cash',
      target_group_id: null,
      location: null,
      status,
      assigned_expense_id: null,
      assigned_group_id: null,
      created_at: '2026-12-01T00:00:00.000Z',
      deleted_at: null,
    }) as never;

  it('keeps open captures only, in capture.create shape', () => {
    const rows = capturesToBackup([mirrorCapture('a', 'open'), mirrorCapture('b', 'assigned')]);
    expect(rows.map((r) => r.id)).toEqual(['a']);
    expect(rows[0]?.data).toMatchObject({ captureId: 'a', amount: '1200', paymentMethod: 'cash' });
  });

  it('turns tags into tag.create payloads, tombstones kept', () => {
    const rows = tagsToBackup([
      {
        id: 't',
        owner_user_id: OWNER,
        builtin_id: null,
        label: 'Gym',
        icon: 'x',
        tint: null,
        sort_order: 3,
        hidden: false,
        deleted_at: '2026-12-05T00:00:00.000Z',
      } as never,
    ]);
    expect(rows[0]?.deletedAt).toBe('2026-12-05T00:00:00.000Z');
    expect(rows[0]?.data).toMatchObject({
      tagId: 't',
      label: 'Gym',
      axis: 'expense',
      sortOrder: 3,
    });
  });
});

describe('review regressions', () => {
  it('a capture field set to undefined does not break the digest on restore', () => {
    const body = buildBody(
      OWNER,
      [rec('a')],
      NOW,
      [],
      [],
      {},
      {
        captures: [
          cap('c', { data: { captureId: 'c', notes: undefined, parsed: { a: undefined } } }),
        ],
        tags: [],
      },
    );
    expect(() => parseBody(serializeBody(body, true), OWNER)).not.toThrow();
  });

  it('a record with no id in a version 2 body is refused, not shortened', () => {
    const j = JSON.parse(
      serializeBody(
        buildBody(OWNER, [rec('a'), rec('b')], NOW, [], [], {}, { captures: [], tags: [] }),
        true,
      ),
    );
    j.records[0] = { kind: 'txn', data: {} };
    expect(() => parseBody(JSON.stringify(j), OWNER)).toThrow(/refused/);
  });
});
