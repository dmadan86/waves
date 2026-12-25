/**
 * Cold-start hydration order: the tables Home paints from are in the mirror (and
 * `hydrated` is true) before the big deferred ones (attendance, activity,
 * captures) are read, and once those land nothing is missing. A synthetic
 * heavy account: ~6,000 rows.
 */

import { describe, expect, it, vi } from 'vitest';

import { SyncTable } from '@waves/core';

import { DEFERRED_TABLES } from '../src/sync/deferredTables';

const h = vi.hoisted(() => ({
  reads: [] as string[],
  gate: null as Promise<void> | null,
  rows: [] as { table: string; id: string; groupId: string; seq: number; row: unknown }[],
}));

vi.mock('expo-network', () => ({
  getNetworkStateAsync: vi.fn().mockResolvedValue({ isInternetReachable: false }),
  NetworkStateType: { WIFI: 'wifi', CELLULAR: 'cellular' },
}));
vi.mock('@/lib/backend', () => ({
  backend: { functions: { invoke: vi.fn() }, auth: {} },
  backendConfigured: true,
}));
vi.mock('@/lib/syncNetwork', () => ({
  SyncNetworkPreference: { Wifi: 'wifi', Cellular: 'cellular', Both: 'both' },
  loadSyncNetworkPreference: vi.fn().mockResolvedValue('both'),
  networkAllows: () => true,
}));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('../src/sync/store', () => ({
  createLocalStore: () => ({
    ready: async () => {},
    readRows: async (scope?: 'home' | 'deferred') => {
      h.reads.push(scope ?? 'all');
      if (scope === 'deferred' && h.gate) await h.gate;
      const deferred = new Set<string>(DEFERRED_TABLES);
      return h.rows.filter((r) => !scope || deferred.has(r.table) === (scope === 'deferred'));
    },
    readCursors: async () => ({}),
    readQueue: async () => [],
    writeQueue: async () => {},
    writeCursors: async () => {},
    putRows: async () => {},
  }),
}));

const { SyncEngine } = await import('../src/sync/engine');

const mk = (table: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    table,
    id: `${table}-${i}`,
    groupId: 'g1',
    seq: i,
    row: { id: `${table}-${i}` },
  }));

const count = (engine: InstanceType<typeof SyncEngine>, table: SyncTable) =>
  Object.keys(engine.getState().mirror.tables[table] ?? {}).length;

describe('hydrate order', () => {
  it('flips hydrated on the home tables, then loads the deferred ones without losing a row', async () => {
    h.rows = [
      ...mk(SyncTable.CompanyAttendance, 4128),
      ...mk(SyncTable.ActivityLog, 386),
      ...mk(SyncTable.Captures, 291),
      ...mk(SyncTable.Expenses, 232),
      ...mk(SyncTable.GroupMembers, 111),
      ...mk(SyncTable.Groups, 20),
    ];
    let release!: () => void;
    h.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const engine = new SyncEngine();

    await engine.hydrate();
    expect(engine.getState().hydrated).toBe(true);
    expect(engine.getState().deferredLoaded).toBe(false);
    expect(count(engine, SyncTable.Expenses)).toBe(232);
    expect(count(engine, SyncTable.GroupMembers)).toBe(111);
    expect(count(engine, SyncTable.CompanyAttendance)).toBe(0);
    expect(h.reads[0]).toBe('home');

    release();
    await engine.hydrateFully();
    expect(engine.getState().deferredLoaded).toBe(true);
    expect(count(engine, SyncTable.CompanyAttendance)).toBe(4128);
    expect(count(engine, SyncTable.ActivityLog)).toBe(386);
    expect(count(engine, SyncTable.Captures)).toBe(291);
    expect(count(engine, SyncTable.Expenses)).toBe(232);
    expect(h.reads).toEqual(['home', 'deferred']);
  });

  it('a flush waits for the deferred tables rather than pulling against half a mirror', async () => {
    h.reads = [];
    h.rows = mk(SyncTable.CompanyAttendance, 10);
    let release!: () => void;
    h.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const engine = new SyncEngine();
    await engine.hydrate();
    let flushed = false;
    const flush = engine.flush().then(() => {
      flushed = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(flushed).toBe(false);
    release();
    await flush;
    expect(engine.getState().deferredLoaded).toBe(true);
    expect(count(engine, SyncTable.CompanyAttendance)).toBe(10);
  });

  it('keeps a newer in-memory row, and never touches the mirror already on screen', async () => {
    h.rows = [
      ...mk(SyncTable.Groups, 1),
      ...mk(SyncTable.ActivityLog, 3),
      ...mk(SyncTable.CompanyAttendance, 2),
    ];
    let release!: () => void;
    h.gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const engine = new SyncEngine();
    await engine.hydrate();
    const shown = engine.getState().mirror.tables;
    const newer = { id: 'activity_log-1', newer: true };
    (shown[SyncTable.ActivityLog] as Record<string, unknown>)['activity_log-1'] = newer;

    release();
    await engine.hydrateFully();
    const after = engine.getState().mirror.tables;
    expect(after[SyncTable.ActivityLog]['activity_log-1']).toBe(newer);
    expect(Object.keys(after[SyncTable.ActivityLog]).sort()).toEqual([
      'activity_log-0',
      'activity_log-1',
      'activity_log-2',
    ]);
    expect(Object.keys(shown[SyncTable.ActivityLog])).toEqual(['activity_log-1']);
    expect(shown[SyncTable.CompanyAttendance]).toEqual({});
    // A table no deferred row belongs to keeps its identity, so rowsFor()'s cache stays warm.
    expect(after[SyncTable.Groups]).toBe(shown[SyncTable.Groups]);
  });

  it('loads a long history in linear time (a table copy per row took minutes here)', async () => {
    h.rows = mk(SyncTable.ActivityLog, 20_000);
    h.gate = null;
    const engine = new SyncEngine();
    const started = performance.now();
    await engine.hydrate();
    await engine.hydrateFully();
    expect(count(engine, SyncTable.ActivityLog)).toBe(20_000);
    expect(performance.now() - started).toBeLessThan(5_000);
  });
});
