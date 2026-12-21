/** The web store's combined couple e2ee value: legacy migration, corruption, every e2ee op. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { e2ee } from '@waves/core';

import { createLocalStore } from '../src/sync/driver.web';
import type { StoredRow } from '../src/sync/store';

const KEY = 'waves:e2ee:store';
const rec = (groupId: string, id: string) => ({
  groupId,
  id,
  kind: 'rental',
  state: { fields: {}, deleted: null } as never,
});
const out = (id: string, groupId: string, v = 1) => ({
  id,
  groupId,
  msg: { v } as never,
  createdAt: '2024',
});

vi.setConfig({ testTimeout: 90_000 });

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('web e2ee store', () => {
  it('migrates the old three-key layout once, then drops the old keys', async () => {
    await AsyncStorage.setItem('waves:e2ee:records', e2ee.encodeJson([rec('g1', 'r1')]));
    await AsyncStorage.setItem('waves:e2ee:outbox', 'not json{');
    await AsyncStorage.setItem('waves:e2ee:pending', e2ee.encodeJson([['g1', [{ a: 1 }]]]));
    const store = createLocalStore();
    expect(await store.readE2eeRecords()).toEqual([rec('g1', 'r1')]);
    expect(await store.readE2eeOutbox()).toEqual([]); // unreadable legacy value → empty
    // …but set aside before its key is deleted: the outbox may hold unsent messages.
    expect(await AsyncStorage.getItem('waves:e2ee:outbox.unreadable')).toBe('not json{');
    expect(await AsyncStorage.getItem('waves:e2ee:outbox')).toBeNull();
    expect(await store.readE2eePending()).toEqual([['g1', [{ a: 1 }]]]);
    expect(await AsyncStorage.getItem('waves:e2ee:records')).toBeNull();
    expect(await AsyncStorage.getItem(KEY)).not.toBeNull();

    // A wipe leaves none of the set-aside raw bytes behind, for any of the three keys.
    await AsyncStorage.setItem('waves:e2ee:records.unreadable', 'x');
    await AsyncStorage.setItem('waves:e2ee:pending.unreadable', 'y');
    await store.wipeE2ee();
    for (const key of ['records', 'outbox', 'pending']) {
      expect(await AsyncStorage.getItem(`waves:e2ee:${key}.unreadable`)).toBeNull();
    }
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('sets an unreadable combined value aside instead of overwriting it', async () => {
    await AsyncStorage.setItem(KEY, '{broken');
    const store = createLocalStore();
    expect(await store.readE2eeCounters()).toEqual([]);
    expect(await AsyncStorage.getItem(`${KEY}.unreadable`)).toBe('{broken');
    // Partial shapes default each list.
    await AsyncStorage.setItem(KEY, e2ee.encodeJson({ records: 'x' }));
    expect(await store.readE2eeRecords()).toEqual([]);
  });

  it('counters merge per sender; pending, outbox and group replacement work on the one value', async () => {
    const store = createLocalStore();
    await store.writeE2eeCounters([{ groupId: 'g', deviceId: 'a', max: 1, seen: [1] }]);
    await store.writeE2eeCounters([
      { groupId: 'g', deviceId: 'a', max: 3, seen: [3] },
      { groupId: 'g', deviceId: 'b', max: 2, seen: [2] },
    ]);
    expect(await store.readE2eeCounters()).toEqual([
      { groupId: 'g', deviceId: 'a', max: 3, seen: [3] },
      { groupId: 'g', deviceId: 'b', max: 2, seen: [2] },
    ]);

    await store.writeE2eePending('g1', [{ p: 1 }] as never[]);
    await store.writeE2eePending('g2', [{ p: 2 }] as never[]);
    await store.writeE2eePending('g1', []);
    expect(await store.readE2eePending()).toEqual([['g2', [{ p: 2 }]]]);

    await store.writeE2eeRecords(
      [rec('g1', 'r1'), rec('g2', 'r2')],
      [out('o1', 'g1'), out('o2', 'g2')],
    );
    await store.updateE2eeOutbox(out('o2', 'g2', 9));
    expect((await store.readE2eeOutbox()).map((o) => (o.msg as { v: number }).v)).toEqual([1, 9]);
    await store.deleteE2eeOutbox(['o1']);
    expect((await store.readE2eeOutbox()).map((o) => o.id)).toEqual(['o2']);

    await store.replaceE2eeGroup('g2', [rec('g2', 'kept')]);
    expect((await store.readE2eeRecords()).map((r) => r.id)).toEqual(['r1', 'kept']);
    expect(await store.readE2eeOutbox()).toEqual([]);
    expect(await store.readE2eePending()).toEqual([]);
    expect(await store.readE2eeCounters()).toHaveLength(2);

    await store.wipeE2ee();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('reads rows by scope, appends to the queue, and tolerates a corrupt blob', async () => {
    const store = createLocalStore();
    const row = (table: string, id: string) =>
      ({ table, id, groupId: 'g', seq: 1, row: { id } }) as unknown as StoredRow;
    await store.putRows([row('expenses', 'e1'), row('activity', 'a1')]);
    const all = await store.readRows();
    const home = await store.readRows('home');
    const deferred = await store.readRows('deferred');
    expect(home.length + deferred.length).toBe(all.length);
    await store.appendQueue!({ clientMutationId: 'm1' } as never);
    await store.appendQueue!({ clientMutationId: 'm2' } as never);
    expect((await store.readQueue()).map((m) => m.clientMutationId)).toEqual(['m1', 'm2']);
    await AsyncStorage.setItem('waves:cursors', '{bad');
    expect(await store.readCursors()).toEqual({});
  });

  it('serialises through a Web Lock when the browser has one', async () => {
    const names: string[] = [];
    const nav = globalThis as { navigator?: unknown };
    const had = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        locks: {
          request: async <R>(n: string, f: () => Promise<R>) => {
            names.push(n);
            return f();
          },
        },
      },
    });
    try {
      const store = createLocalStore();
      await store.writeE2eePending('g', [{ x: 1 }] as never[]);
      expect(await store.readE2eePending()).toEqual([['g', [{ x: 1 }]]]);
      expect(names).toContain('waves:web-store');
    } finally {
      if (had) Object.defineProperty(globalThis, 'navigator', had);
      else delete nav.navigator;
    }
  });
});
