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
 * write; a local failure is counted and swallowed so the server write still stands.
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
  return s.value;
}

export interface Kv {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export interface RuntimeDeps {
  store: Pick<LocalStore, 'readPersonalLocal' | 'writePersonalLocal'>;
  deviceId: () => Promise<string>;
  now: () => number;
  kv: Kv;
}

const DIAG_KEY = 'waves.personalLocal.diag';
const SEEDED_KEY = 'waves.personalLocal.seeded';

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
    const rows = (await this.deps.store.readPersonalLocal?.()) ?? [];
    this.pstore = e2ee.applyPersonalOps(
      {},
      rows.flatMap((row) => stateToOps(row.state as e2ee.PState)),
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

  /** Create or edit. Keys the new data no longer has are written as null (a field delete). */
  async upsert(id: string, recordKind: string, data: Record<string, unknown>): Promise<void> {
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

  async noteWriteFailure(side: 'local' | 'server'): Promise<void> {
    await this.load();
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

/** A stored state back into ops, so loading goes through the same merge as everything else. */
function stateToOps(state: e2ee.PState): e2ee.POp[] {
  const ops: e2ee.POp[] = [
    { op: 'put', id: state.id, kind: state.kind, schema: state.schema, fields: state.fields },
  ];
  if (state.deleted) ops.push({ op: 'del', id: state.id, hlc: state.deleted });
  return ops;
}
