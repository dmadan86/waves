/**
 * The phone-only Personal store, in shadow (P1, spec 6.2). Behind the flag
 * `personal_local_store`; with it off nothing here runs.
 *
 *   off     the server path only, exactly as before.
 *   shadow  (flag on)  the server stays the source of truth. Every write also goes to
 *           the local CRDT store, and reads are compared against it. Drift is only
 *           COUNTED (kinds and numbers, never an id or a value).
 *   local   (flag variant "local") reads come from the local store.
 */

import { e2ee, type MirrorPersonalRecord } from '@waves/core';

import type { LocalStore, PersonalLocalRow } from '@/sync/store';

export type PersonalLocalMode = 'off' | 'shadow' | 'local';

/** A flag variant (null = not in the rollout) to a mode. */
export function personalLocalMode(variant: string | null): PersonalLocalMode {
  return variant === null ? 'off' : variant === 'local' ? 'local' : 'shadow';
}

/** Counts only. Nothing in here can carry a record's content. */
export interface PersonalLocalDiagnostics {
  compares: number;
  cleanCompares: number;
  missingLocal: number;
  missingServer: number;
  differing: number;
  localWriteFailures: number;
  serverWriteFailures: number;
  byKind: Record<string, number>;
}

export const emptyDiagnostics = (): PersonalLocalDiagnostics => ({
  compares: 0,
  cleanCompares: 0,
  missingLocal: 0,
  missingServer: 0,
  differing: 0,
  localWriteFailures: 0,
  serverWriteFailures: 0,
  byKind: {},
});

/** null and undefined are "no value" on both sides, so a removed key compares equal. */
export function cleanData(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== null && v !== undefined));
}

/**
 * Write to the server and, in shadow/local mode, to the local store too.
 * The server's failure is the caller's (it throws, as before) but never undoes the local
 * write. A local failure is counted; in shadow mode it is swallowed (the server is the truth),
 * in local mode it is thrown, because the local store is what the screens read.
 */
export async function dualWrite<T>(
  mode: PersonalLocalMode,
  server: () => Promise<T>,
  local: () => Promise<void>,
  onFail: (side: 'local' | 'server') => void,
): Promise<T> {
  if (mode === 'off') return server();
  const [s, l] = await Promise.allSettled([server(), local()]);
  if (l.status === 'rejected') onFail('local');
  if (s.status === 'rejected') {
    onFail('server');
    throw s.reason;
  }
  if (l.status === 'rejected' && mode === 'local') throw l.reason;
  return s.value;
}

export interface Kv {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface RuntimeDeps {
  store: Pick<LocalStore, 'readPersonalLocal' | 'writePersonalLocal' | 'clearPersonalLocal'>;
  ownerId: string;
  deviceId: () => Promise<string>;
  now: () => number;
  kv: Kv;
}

const DIAG_KEY = 'waves.personalLocal.diag';
export const SEEDED_KEY = 'waves.personalLocal.seeded';
/** A reserved row id: whose records the table holds (the table itself has no owner column). */
const OWNER_ROW = '__owner__';

/** One owner's local Personal records, loaded once, written through to SQLite. */
export class PersonalLocalRuntime {
  private pstore: e2ee.PStore = {};
  private last: string | null = null;
  private device = '';
  private ready: Promise<void> | null = null;
  private listeners = new Set<() => void>();
  private diag = emptyDiagnostics();
  private lastCompareAt = 0;

  constructor(private readonly deps: RuntimeDeps) {}

  load(): Promise<void> {
    this.ready ??= this.loadNow().catch((error) => {
      this.ready = null; // a later call retries instead of re-throwing this one forever
      throw error;
    });
    return this.ready;
  }

  private async loadNow(): Promise<void> {
    this.device = await this.deps.deviceId();
    const stored = (await this.deps.store.readPersonalLocal?.()) ?? [];
    const mine =
      (stored.find((row) => row.id === OWNER_ROW)?.state as { owner?: string } | undefined)
        ?.owner === this.deps.ownerId;
    // Rows another owner (or nobody) left behind are never read: they are cleared, and this
    // owner's marker goes in before anything else is written.
    if (!mine) {
      if (stored.length > 0) await this.deps.store.clearPersonalLocal?.();
      await this.deps.store.writePersonalLocal?.([
        { id: OWNER_ROW, kind: 'owner', state: { owner: this.deps.ownerId } },
      ]);
    }
    const rows = mine ? stored.filter((row) => row.id !== OWNER_ROW) : [];
    this.pstore = e2ee.applyPersonalOps(
      {},
      rows.flatMap((row) => stateToOps(row.state as e2ee.PState)),
    );
    // The merge derives creation from the oldest field clock; the stored value is the truth.
    this.pstore = Object.fromEntries(
      Object.entries(this.pstore).map(([id, state]) => {
        const kept = (rows.find((row) => row.id === id)?.state as e2ee.PState | undefined)
          ?.createdHlc;
        return [id, kept && !hlcInvalid(kept) ? { ...state, createdHlc: kept } : state];
      }),
    );
    for (const state of Object.values(this.pstore)) {
      for (const [, hlc] of Object.values(state.fields)) this.bump(hlc);
      if (state.deleted) this.bump(state.deleted);
    }
    const raw = await this.deps.kv.getItem(DIAG_KEY);
    if (raw) this.diag = { ...emptyDiagnostics(), ...(JSON.parse(raw) as object) };
    for (const l of this.listeners) l();
  }

  private bump(hlc: string): void {
    if (!this.last || e2ee.compareHlc(hlc, this.last) > 0) this.last = hlc;
  }

  private stamp(): string {
    const hlc = e2ee.tick(this.last, this.deps.now(), this.device);
    this.last = hlc;
    return hlc;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  getSnapshot = (): e2ee.PStore => this.pstore;

  getDiagnostics(): PersonalLocalDiagnostics {
    return this.diag;
  }

  /** Commits run one at a time: each reads the state the previous one left. */
  private chain: Promise<unknown> = Promise.resolve();
  private closed = false;
  /** Refused at the door; a write accepted before close() still runs, and close() waits for it. */
  private assertOpen(): void {
    if (this.closed) throw new Error('Personal store closed');
  }
  private commit(build: () => readonly e2ee.POp[]): Promise<void> {
    const run = this.chain.then(() => this.commitNow(build()));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async commitNow(ops: readonly e2ee.POp[]): Promise<void> {
    for (const op of ops) {
      if (op.op === 'del') this.bump(op.hlc);
      else for (const [, hlc] of Object.values(op.fields)) this.bump(hlc);
    }
    const next = e2ee.applyPersonalOps(this.pstore, ops);
    const rows: PersonalLocalRow[] = ops.flatMap((op) => {
      const state = next[op.id];
      return state ? [{ id: op.id, kind: state.kind, state }] : [];
    });
    // Persist first: if SQLite refuses, memory must not show a write that is not durable.
    await this.deps.store.writePersonalLocal?.(rows);
    this.pstore = next;
    for (const l of this.listeners) l();
  }

  /** Sign-out: take no new writes, and resolve once every accepted one has settled. */
  async close(): Promise<void> {
    this.closed = true;
    await this.ready?.catch(() => undefined); // writes still waiting on the load join the chain first
    await this.chain;
  }

  /** Create or edit. Keys the new data no longer has are written as null (a field delete). */
  async upsert(id: string, recordKind: string, data: Record<string, unknown>): Promise<void> {
    this.assertOpen();
    await this.load();
    // Built inside the serialized commit, so "what the record has now" is never stale.
    await this.commit(() => {
      const old = this.pstore[id] ? e2ee.livePersonalFields(this.pstore[id]) : {};
      const values: Record<string, unknown> = {};
      for (const key of Object.keys(old)) values[key] = null;
      Object.assign(values, e2ee.personalFieldsFromData(recordKind, cleanData(data)));
      return [e2ee.buildPutOp(id, 'precord', values, this.stamp())];
    });
  }

  async remove(id: string): Promise<void> {
    this.assertOpen();
    await this.load();
    await this.commit(() => [e2ee.buildDelOp(id, this.stamp())]);
  }

  /** Local rows in the server's shape, for the "local" mode. */
  rows(ownerId: string, includeDeleted: boolean): MirrorPersonalRecord[] {
    const out: MirrorPersonalRecord[] = [];
    for (const state of Object.values(this.pstore)) {
      if (state.kind !== 'precord') continue;
      const deleted = !e2ee.isAlive(state);
      if (deleted && !includeDeleted) continue;
      // A tombstone has no live fields; its kind still rides on the retained `_rk`.
      const { recordKind, data } = e2ee.dataFromFields(
        deleted
          ? { _rk: state.fields._rk?.[0] }
          : (e2ee.livePersonalFields(state) as Record<string, unknown>),
      );
      out.push({
        id: state.id,
        owner_user_id: ownerId,
        record_kind: recordKind as MirrorPersonalRecord['record_kind'],
        data: cleanData(data),
        created_at: state.createdHlc
          ? new Date(e2ee.parseHlc(state.createdHlc).wall).toISOString()
          : '',
        deleted_at: deleted
          ? new Date(state.deleted ? e2ee.parseHlc(state.deleted).wall : 0).toISOString()
          : null,
      } as MirrorPersonalRecord);
    }
    return out;
  }

  /**
   * One-time seed of an empty local store from what the server already holds, stamped with
   * the server's own times so any later edit on this phone wins over the seed.
   */
  async seedOnce(server: readonly MirrorPersonalRecord[]): Promise<void> {
    this.assertOpen();
    await this.load();
    // An empty list may just be a mirror that has not pulled yet: seed when there is something.
    if (server.length === 0 || (await this.deps.kv.getItem(SEEDED_KEY)) === '1') return;
    const ops: e2ee.POp[] = server.flatMap((row) => {
      const wall = Date.parse(row.created_at) || 0;
      const hlc = e2ee.formatHlc({ wall, counter: 0, device: 'server-copy' });
      const put = e2ee.buildPutOp(
        row.id,
        'precord',
        e2ee.personalFieldsFromData(row.record_kind, cleanData(row.data)),
        hlc,
      );
      const del = row.deleted_at
        ? [
            e2ee.buildDelOp(
              row.id,
              e2ee.formatHlc({
                wall: Date.parse(row.deleted_at) || wall,
                counter: 1,
                device: 'server-copy',
              }),
            ),
          ]
        : [];
      return [put, ...del];
    });
    await this.commit(() => ops);
    await this.deps.kv.setItem(SEEDED_KEY, '1');
  }

  /** Compare with the server's rows and add the counts (at most once every few seconds). */
  async compare(server: readonly MirrorPersonalRecord[], minGapMs = 5000): Promise<void> {
    await this.load();
    await this.chain; // a pending local write must land before the store is read
    const t = this.deps.now();
    if (t - this.lastCompareAt < minGapMs) return;
    this.lastCompareAt = t;
    const report = e2ee.compareWithServer(
      this.pstore,
      server.map((row) =>
        e2ee.fromServerRecord({ ...row, data: cleanData(row.data) } as never, undefined),
      ),
    );
    const d = this.diag;
    d.compares += 1;
    if (e2ee.isClean(report)) d.cleanCompares += 1;
    d.missingLocal += report.missingLocal;
    d.missingServer += report.missingServer;
    d.differing += report.differing;
    for (const [kind, c] of Object.entries(report.byKind)) {
      const n = c.missingLocal + c.missingServer + c.differing;
      if (n > 0) d.byKind[kind] = (d.byKind[kind] ?? 0) + n;
    }
    await this.persistDiag();
  }

  /** Never throws: it runs in failure paths whose callers drop the promise. */
  async noteWriteFailure(side: 'local' | 'server'): Promise<void> {
    try {
      await this.load();
    } catch {
      // Counting on top of the empty counters is better than an unhandled rejection.
    }
    if (side === 'local') this.diag.localWriteFailures += 1;
    else this.diag.serverWriteFailures += 1;
    await this.persistDiag();
  }

  private async persistDiag(): Promise<void> {
    try {
      await this.deps.kv.setItem(DIAG_KEY, JSON.stringify(this.diag));
    } catch {
      // Diagnostics must never break a screen.
    }
  }
}

const hlcInvalid = (hlc: unknown): boolean => {
  try {
    return typeof hlc !== 'string' || e2ee.parseHlc(hlc).device.length === 0;
  } catch {
    return true;
  }
};

/** A stored state back into ops, so loading goes through the same merge as everything else. */
function stateToOps(state: e2ee.PState): e2ee.POp[] {
  const ops: e2ee.POp[] = [
    { op: 'put', id: state.id, kind: state.kind, schema: state.schema, fields: state.fields },
  ];
  if (state.deleted) ops.push({ op: 'del', id: state.id, hlc: state.deleted });
  return ops;
}
