import { describe, expect, it } from 'vitest';
import {
  array,
  asyncProperty,
  assert as fcAssert,
  boolean,
  constantFrom,
  record,
} from 'fast-check';

import type { MirrorPersonalRecord } from '@waves/core';

import {
  PersonalLocalRuntime,
  cleanData,
  dualWrite,
  personalLocalMode,
  type Kv,
} from '../src/data/personalLocal';
import type { PersonalLocalRow } from '../src/sync/store';

function setup(now = { t: 1_700_000_000_000 }) {
  const rows = new Map<string, PersonalLocalRow>();
  const kv = new Map<string, string>();
  const fail = { write: false };
  const store = {
    readPersonalLocal: async () => [...rows.values()],
    clearPersonalLocal: async () => void rows.clear(),
    writePersonalLocal: async (batch: readonly PersonalLocalRow[]) => {
      if (fail.write) throw new Error('disk full');
      for (const r of batch) rows.set(r.id, JSON.parse(JSON.stringify(r)));
    },
  };
  const kvApi: Kv = {
    getItem: async (k) => kv.get(k) ?? null,
    setItem: async (k, v) => void kv.set(k, v),
  };
  const make = (ownerId = 'owner-a') =>
    new PersonalLocalRuntime({
      store,
      ownerId,
      deviceId: async () => 'dev-a',
      now: () => now.t,
      kv: kvApi,
    });
  return { rows, kv, fail, make, now };
}

const server = (over: Partial<MirrorPersonalRecord> & { id: string }): MirrorPersonalRecord =>
  ({
    owner_user_id: 'u',
    record_kind: 'txn',
    data: { amount: '100' },
    created_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
    ...over,
  }) as MirrorPersonalRecord;

describe('mode', () => {
  it('flag off (no variant) is off; on is shadow; local variant reads local', () => {
    expect(personalLocalMode(null)).toBe('off');
    expect(personalLocalMode('on')).toBe('shadow');
    expect(personalLocalMode('control')).toBe('shadow');
    expect(personalLocalMode('local')).toBe('local');
  });
  it('off runs only the server path', async () => {
    let local = 0;
    const out = await dualWrite(
      'off',
      async () => 'ok',
      async () => void (local += 1),
      () => {},
    );
    expect(out).toBe('ok');
    expect(local).toBe(0);
  });
  it('off: a server failure propagates and never touches local', async () => {
    let local = 0;
    await expect(
      dualWrite(
        'off',
        async () => {
          throw new Error('x');
        },
        async () => void (local += 1),
        () => {},
      ),
    ).rejects.toThrow('x');
    expect(local).toBe(0);
  });
});

describe('dualWrite', () => {
  it('both sides run in shadow', async () => {
    const seen: string[] = [];
    await dualWrite(
      'shadow',
      async () => void seen.push('s'),
      async () => void seen.push('l'),
      () => {},
    );
    expect(seen.sort()).toEqual(['l', 's']);
  });
  it('a local failure is counted and the server write stands', async () => {
    const fails: string[] = [];
    const out = await dualWrite(
      'shadow',
      async () => 'saved',
      async () => {
        throw new Error('disk');
      },
      (s) => fails.push(s),
    );
    expect(out).toBe('saved');
    expect(fails).toEqual(['local']);
  });
  it('a server failure still lets the local write finish, then throws', async () => {
    let localDone = false;
    const fails: string[] = [];
    await expect(
      dualWrite(
        'shadow',
        async () => {
          throw new Error('offline');
        },
        async () => {
          localDone = true;
        },
        (s) => fails.push(s),
      ),
    ).rejects.toThrow('offline');
    expect(localDone).toBe(true);
    expect(fails).toEqual(['server']);
  });
});

describe('runtime', () => {
  it('upsert persists, survives a reload, and edits merge per field', async () => {
    const { make } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '5', note: 'tea' });
    await a.upsert('r1', 'txn', { amount: '6', note: 'tea' });
    const b = make();
    await b.load();
    const [row] = b.rows('u', false);
    expect(row?.data).toEqual({ amount: '6', note: 'tea' });
    expect(row?.record_kind).toBe('txn');
  });
  it('a key dropped from the data is removed', async () => {
    const { make } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '5', note: 'tea' });
    await a.upsert('r1', 'txn', { amount: '5' });
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '5' });
  });
  it('delete hides the record; a later upsert revives it', async () => {
    const { make } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '5' });
    await a.remove('r1');
    expect(a.rows('u', false)).toHaveLength(0);
    expect(a.rows('u', true)[0]?.deleted_at).not.toBeNull();
    await a.upsert('r1', 'txn', { amount: '7' });
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '7' });
  });
  it('clock skew: a device clock set backwards still orders its own edits', async () => {
    const { make, now } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '1' });
    now.t -= 10 * 86_400_000;
    await a.upsert('r1', 'txn', { amount: '2' });
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '2' });
    const b = make();
    await b.load();
    await b.upsert('r1', 'txn', { amount: '3' });
    expect(b.rows('u', false)[0]?.data).toEqual({ amount: '3' });
  });
  it('a failed disk write leaves memory unchanged (nothing shown that is not durable)', async () => {
    const { make, fail } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '1' });
    fail.write = true;
    await expect(a.upsert('r1', 'txn', { amount: '2' })).rejects.toThrow();
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '1' });
  });
  it('concurrent upserts of different records both land', async () => {
    const { make } = setup();
    const a = make();
    await Promise.all([a.upsert('r1', 'txn', { a: '1' }), a.upsert('r2', 'loan', { b: '2' })]);
    expect(
      a
        .rows('u', false)
        .map((r) => r.id)
        .sort(),
    ).toEqual(['r1', 'r2']);
  });
});

describe('shadow compare', () => {
  it('seed then compare is clean; a later drift is counted by kind, without content', async () => {
    const { make, kv } = setup();
    const a = make();
    const rows = [
      server({ id: 'secret-id-1' }),
      server({ id: 'secret-id-2', record_kind: 'loan' }),
    ];
    await a.seedOnce(rows);
    await a.compare(rows, 0);
    expect(a.getDiagnostics()).toMatchObject({ compares: 1, cleanCompares: 1, differing: 0 });
    // The server changes behind our back.
    const drifted = [
      server({ id: 'secret-id-1', data: { amount: '999' } }),
      rows[1] as MirrorPersonalRecord,
    ];
    await a.compare(drifted, 0);
    const d = a.getDiagnostics();
    expect(d.differing).toBe(1);
    expect(d.byKind).toEqual({ precord: 1 });
    const persisted = [...kv.values()].join('');
    expect(persisted).not.toContain('secret-id');
    expect(persisted).not.toContain('999');
  });
  it('detects a record missing on either side', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([server({ id: 'r1' })]);
    await a.compare([server({ id: 'r1' }), server({ id: 'r2' })], 0);
    await a.upsert('r3', 'txn', { amount: '1' });
    await a.compare([server({ id: 'r1' }), server({ id: 'r2' })], 0);
    const d = a.getDiagnostics();
    expect(d.missingLocal).toBe(2);
    expect(d.missingServer).toBe(1);
  });
  it('a write that reached both sides compares clean', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([]);
    await a.upsert('r1', 'txn', { amount: '5', note: null });
    await a.compare([server({ id: 'r1', data: { amount: '5' } })], 0);
    expect(a.getDiagnostics().cleanCompares).toBe(1);
  });
  it('a record deleted on both sides compares clean', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([]);
    await a.upsert('r1', 'txn', { amount: '5' });
    await a.remove('r1');
    await a.compare([server({ id: 'r1', deleted_at: '2026-01-02T00:00:00.000Z' })], 0);
    expect(a.getDiagnostics().cleanCompares).toBe(1);
  });
  it('compares are throttled', async () => {
    const { make } = setup();
    const a = make();
    await a.compare([], 5000);
    await a.compare([], 5000);
    expect(a.getDiagnostics().compares).toBe(1);
  });
  it('seeds only once; later local edits beat the seed', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([server({ id: 'r1', data: { amount: '1' } })]);
    await a.upsert('r1', 'txn', { amount: '2' });
    await a.seedOnce([server({ id: 'r1', data: { amount: '1' } })]);
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '2' });
  });
  it('counts write failures', async () => {
    const { make } = setup();
    const a = make();
    await a.noteWriteFailure('local');
    await a.noteWriteFailure('server');
    expect(a.getDiagnostics()).toMatchObject({ localWriteFailures: 1, serverWriteFailures: 1 });
  });
  it('unknown future fields on a stored record survive a reload', async () => {
    const { make, rows } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '1', fromFuture: 'x' });
    const stored = rows.get('r1')?.state as { schema: number };
    stored.schema = 9;
    const b = make();
    await b.load();
    expect(b.rows('u', false)[0]?.data).toEqual({ amount: '1', fromFuture: 'x' });
  });
});

describe('convergence (property)', () => {
  it('two runtimes applying the same edits in any order show the same rows', async () => {
    await fcAssert(
      asyncProperty(
        array(
          record({
            id: constantFrom('a', 'b'),
            amount: constantFrom('1', '2', '3'),
            del: boolean(),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        async (edits) => {
          const { make } = setup();
          const a = make();
          for (const e of edits) {
            if (e.del) await a.remove(e.id);
            else await a.upsert(e.id, 'txn', { amount: e.amount });
          }
          const b = make();
          await b.load();
          expect(JSON.stringify(b.rows('u', true))).toEqual(JSON.stringify(a.rows('u', true)));
        },
      ),
      { numRuns: 30 },
    );
  });
});

describe('cleanData', () => {
  it('drops null and undefined only', () => {
    expect(cleanData({ a: 1, b: null, c: undefined, d: 0, e: '' })).toEqual({ a: 1, d: 0, e: '' });
  });
});

describe('review fixes', () => {
  it('two concurrent replacements of one record leave no stale key', async () => {
    const { make } = setup();
    const a = make();
    await Promise.all([
      a.upsert('r1', 'txn', { amount: '1', x: 'only-first' }),
      a.upsert('r1', 'txn', { amount: '2' }),
    ]);
    expect(a.rows('u', false)[0]?.data).toEqual({ amount: '2' });
  });
  it('a removed key compares clean against the server copy that lacks it', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([server({ id: 'r1', data: { amount: '1', note: 'x' } })]);
    await a.upsert('r1', 'txn', { amount: '1' });
    await a.compare([server({ id: 'r1', data: { amount: '1' } })], 0);
    expect(a.getDiagnostics().cleanCompares).toBe(1);
  });
  it('a deleted record keeps its kind and delete time', async () => {
    const { make } = setup();
    const a = make();
    await a.upsert('l1', 'loan', { amount: '1' });
    await a.remove('l1');
    const row = a.rows('u', true)[0];
    expect(row?.record_kind).toBe('loan');
    expect(row?.deleted_at).not.toBe(new Date(0).toISOString());
  });
  it('an empty first mirror does not use up the one-time seed', async () => {
    const { make } = setup();
    const a = make();
    await a.seedOnce([]);
    await a.seedOnce([server({ id: 'r1' })]);
    expect(a.rows('u', false)).toHaveLength(1);
  });
  it('a failed load can be retried', async () => {
    const { make, rows } = setup();
    let boom = true;
    const a = new PersonalLocalRuntime({
      store: {
        readPersonalLocal: async () => {
          if (boom) throw new Error('x');
          return [...rows.values()];
        },
        writePersonalLocal: async () => undefined,
      },
      ownerId: 'u',
      deviceId: async () => 'd',
      now: () => 1,
      kv: { getItem: async () => null, setItem: async () => undefined },
    });
    void make;
    await expect(a.load()).rejects.toThrow();
    boom = false;
    await expect(a.load()).resolves.toBeUndefined();
  });
});

describe('review fixes', () => {
  it('local mode throws a local write failure; shadow swallows it', async () => {
    const fails: string[] = [];
    const run = (mode: 'shadow' | 'local') =>
      dualWrite(
        mode,
        async () => 'ok',
        async () => {
          throw new Error('disk full');
        },
        (side) => void fails.push(`${mode}:${side}`),
      );
    await expect(run('shadow')).resolves.toBe('ok');
    await expect(run('local')).rejects.toThrow('disk full');
    expect(fails).toEqual(['shadow:local', 'local:local']);
  });

  it('another owner never sees rows left in the table', async () => {
    const { make } = setup();
    const a = make('owner-a');
    await a.upsert('r1', 'txn', { amount: '5' });
    const b = make('owner-b');
    await b.load();
    expect(b.rows('owner-b', true)).toHaveLength(0);
    const again = make('owner-a');
    await again.load();
    expect(again.rows('owner-a', true)).toHaveLength(0); // b cleared the table
  });

  it('the same owner reloads their own rows and keeps created_at after an edit', async () => {
    const { make, now } = setup();
    const a = make();
    await a.upsert('r1', 'txn', { amount: '5' });
    const created = a.rows('owner-a', false)[0].created_at;
    now.t += 86_400_000;
    await a.upsert('r1', 'txn', { amount: '6' });
    const b = make();
    await b.load();
    const [row] = b.rows('owner-a', false);
    expect(row.data).toMatchObject({ amount: '6' });
    expect(row.created_at).toBe(created);
  });

  it('close() drains accepted writes and refuses new ones', async () => {
    const { make, rows } = setup();
    const a = make();
    const first = a.upsert('r1', 'txn', { amount: '5' });
    await a.close();
    await first;
    expect(rows.has('r1')).toBe(true);
    await expect(a.upsert('r2', 'txn', { amount: '6' })).rejects.toThrow('closed');
    expect(rows.has('r2')).toBe(false);
  });

  it('noteWriteFailure never rejects, even when loading keeps failing', async () => {
    const r = new PersonalLocalRuntime({
      store: {
        readPersonalLocal: async () => {
          throw new Error('read failed');
        },
        writePersonalLocal: async () => {},
      },
      ownerId: 'o',
      deviceId: async () => 'd',
      now: () => 1,
      kv: { getItem: async () => null, setItem: async () => {} },
    });
    await expect(r.noteWriteFailure('local')).resolves.toBeUndefined();
    expect(r.getDiagnostics().localWriteFailures).toBe(1);
  });

  it('compare waits for a pending local write (no false missingLocal)', async () => {
    const { make } = setup();
    const a = make();
    await a.load();
    const pending = a.upsert('r1', 'txn', { amount: '100' });
    await a.compare(
      [server({ id: 'r1', created_at: new Date(1_700_000_000_000).toISOString() })],
      0,
    );
    await pending;
    expect(a.getDiagnostics().missingLocal).toBe(0);
  });
});
