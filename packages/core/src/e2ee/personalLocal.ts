/** Phone-only, per-field LWW store for personal records. Unknown fields and schema
 * versions travel unchanged so older clients can safely round-trip newer data.
 * Delete-first stubs use `precord` until the first put supplies their actual kind.
 */
import { compareHlc, parseHlc } from './hlc';

export type PersonalKind = 'precord' | 'pcapture' | 'ptag';
export const PERSONAL_KINDS: Record<PersonalKind, { schema: number; fields: ReadonlySet<string> }> =
  {
    precord: { schema: 1, fields: new Set(['_rk']) },
    pcapture: {
      schema: 1,
      fields: new Set(['text', 'source', 'capturedAt', 'status', 'recordId']),
    },
    ptag: { schema: 1, fields: new Set(['name', 'color', 'position']) },
  };
export type PField = readonly [value: unknown, hlc: string];
export interface PState {
  id: string;
  kind: PersonalKind;
  schema: number;
  createdHlc?: string;
  fields: Record<string, PField>;
  deleted?: string;
}
export type PStore = Readonly<Record<string, PState>>;
export type POp =
  | { op: 'put'; id: string; kind: PersonalKind; schema: number; fields: Record<string, PField> }
  | { op: 'del'; id: string; hlc: string };
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const objectRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const validHlc = (v: unknown): v is string => {
  if (typeof v !== 'string') return false;
  try {
    const h = parseHlc(v);
    return h.device.length > 0;
  } catch {
    return false;
  }
};
const emptyFields = (): Record<string, PField> => Object.create(null) as Record<string, PField>;
export const emptyPStore = (): PStore => Object.create(null) as PStore;

function canonical(value: unknown): string {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') {
    if (typeof value === 'number' && !Number.isFinite(value)) return 'null';
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const o = value as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined) // nested keys count too: only root keys are screened
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)) // code-unit order, locale-independent
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}
function valueWins(a: PField, b: PField): boolean {
  const c = compareHlc(a[1], b[1]);
  return c > 0 || (c === 0 && canonical(a[0]) > canonical(b[0]));
}

export function applyPersonalOpsDetailed(
  store: PStore,
  ops: readonly unknown[],
): { store: PStore; dropped: number } {
  const next: Record<string, PState> = Object.assign(Object.create(null), store);
  let dropped = 0;
  for (const raw of ops) {
    if (!objectRecord(raw) || typeof raw.id !== 'string' || !raw.id || BAD_KEYS.has(raw.id)) {
      dropped++;
      continue;
    }
    const id = raw.id;
    if (raw.op === 'del') {
      if (!validHlc(raw.hlc)) {
        dropped++;
        continue;
      }
      const cur = next[id] ?? { id, kind: 'precord' as const, schema: 1, fields: emptyFields() };
      next[id] = {
        ...cur,
        ...(cur.deleted && compareHlc(cur.deleted, raw.hlc) >= 0 ? {} : { deleted: raw.hlc }),
      };
      continue;
    }
    if (
      raw.op !== 'put' ||
      (raw.kind !== 'precord' && raw.kind !== 'pcapture' && raw.kind !== 'ptag') ||
      !Number.isSafeInteger(raw.schema) ||
      (raw.schema as number) < 1 ||
      !objectRecord(raw.fields) ||
      Object.keys(raw.fields).length === 0 // an empty put has no creation time or kind to merge on
    ) {
      dropped++;
      continue;
    }
    const incoming = emptyFields();
    let malformed = false;
    for (const key of Object.keys(raw.fields)) {
      const f = raw.fields[key];
      if (BAD_KEYS.has(key) || !Array.isArray(f) || f.length !== 2 || !validHlc(f[1])) {
        malformed = true;
        break;
      }
      incoming[key] = [f[0], f[1]];
    }
    if (malformed) {
      dropped++;
      continue;
    }
    const cur = next[id] ?? {
      id,
      kind: raw.kind,
      schema: raw.schema as number,
      fields: emptyFields(),
    };
    const fields = Object.assign(emptyFields(), cur.fields);
    for (const [key, field] of Object.entries(incoming))
      if (!fields[key] || valueWins(field, fields[key])) fields[key] = field;
    const incomingCreated = minFieldHlc(incoming);
    const earlier =
      incomingCreated !== undefined &&
      (cur.createdHlc === undefined || compareHlc(incomingCreated, cur.createdHlc) < 0);
    const sameCreation =
      incomingCreated !== undefined &&
      cur.createdHlc !== undefined &&
      compareHlc(incomingCreated, cur.createdHlc) === 0;
    const createdHlc = earlier ? incomingCreated : cur.createdHlc;
    const kind =
      cur.createdHlc === undefined && Object.keys(cur.fields).length === 0
        ? raw.kind
        : earlier || (sameCreation && raw.kind < cur.kind)
          ? raw.kind
          : cur.kind;
    next[id] = {
      id,
      kind,
      schema: Math.max(cur.schema, raw.schema as number),
      ...(createdHlc ? { createdHlc } : {}),
      fields,
      ...(cur.deleted ? { deleted: cur.deleted } : {}),
    };
  }
  return { store: next, dropped };
}
function minFieldHlc(fields: Record<string, PField>): string | undefined {
  let result: string | undefined;
  for (const [, h] of Object.values(fields)) if (!result || compareHlc(h, result) < 0) result = h;
  return result;
}
export function applyPersonalOps(store: PStore, ops: readonly unknown[]): PStore {
  return applyPersonalOpsDetailed(store, ops).store;
}
export function isAlive(state: PState): boolean {
  return Object.entries(state.fields).some(
    ([k, f]) => !BAD_KEYS.has(k) && (!state.deleted || compareHlc(f[1], state.deleted) > 0),
  );
}
export function livePersonalFields(state: PState): Record<string, unknown> {
  const out: Record<string, unknown> = Object.create(null);
  for (const [k, [v, h]] of Object.entries(state.fields))
    if (v != null && !BAD_KEYS.has(k) && (!state.deleted || compareHlc(h, state.deleted) > 0))
      out[k] = v; // null = field removed
  return out;
}
export function buildPutOp(
  id: string,
  kind: PersonalKind,
  values: Record<string, unknown>,
  hlc: string,
): POp {
  const fields: Record<string, PField> = emptyFields();
  for (const [k, v] of Object.entries(values)) fields[k] = [v, hlc];
  return { op: 'put', id, kind, schema: PERSONAL_KINDS[kind].schema, fields };
}
export const diffToOps = buildPutOp;
export function buildDelOp(id: string, hlc: string): POp {
  return { op: 'del', id, hlc };
}

export function stableHash(value: unknown): string {
  const s = canonical(value);
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h2 >>> 0).toString(16).padStart(8, '0')}${(h1 >>> 0).toString(16).padStart(8, '0')}`;
}
export function recordFingerprint(state: PState): string | null {
  return isAlive(state)
    ? stableHash({ kind: state.kind, fields: livePersonalFields(state) })
    : null;
}
export interface ServerPersonalRow {
  id: string;
  kind: PersonalKind;
  fields: Record<string, unknown>;
  deleted: boolean;
}
export interface ShadowReport {
  total: number;
  missingLocal: number;
  missingServer: number;
  differing: number;
  byKind: Record<PersonalKind, { missingLocal: number; missingServer: number; differing: number }>;
}
export function compareWithServer(
  local: PStore,
  server: readonly ServerPersonalRow[],
): ShadowReport {
  const report: ShadowReport = {
    total: 0,
    missingLocal: 0,
    missingServer: 0,
    differing: 0,
    byKind: {
      precord: { missingLocal: 0, missingServer: 0, differing: 0 },
      pcapture: { missingLocal: 0, missingServer: 0, differing: 0 },
      ptag: { missingLocal: 0, missingServer: 0, differing: 0 },
    },
  };
  const rows = new Map(server.map((r) => [r.id, r]));
  const ids = new Set([...Object.keys(local), ...rows.keys()]);
  for (const id of ids) {
    const l = local[id],
      r = rows.get(id),
      kind = (l?.kind ?? r?.kind ?? 'precord') as PersonalKind;
    report.total++;
    let bucket: 'missingLocal' | 'missingServer' | 'differing' | undefined;
    if (r?.deleted) {
      if (l && isAlive(l)) bucket = 'differing';
    } else if (!l || !isAlive(l)) {
      if (r) bucket = 'missingLocal';
    } else if (!r) bucket = 'missingServer';
    else if (
      stableHash({ kind: l.kind, fields: livePersonalFields(l) }) !==
      stableHash({ kind: r.kind, fields: r.fields })
    )
      bucket = 'differing';
    if (bucket) {
      report[bucket]++;
      report.byKind[kind][bucket]++;
    }
  }
  return report;
}
export function isClean(report: ShadowReport): boolean {
  return report.missingLocal === 0 && report.missingServer === 0 && report.differing === 0;
}
export function personalFieldsFromData(
  recordKind: string,
  data: Record<string, unknown>,
): Record<string, unknown> {
  return { _rk: recordKind, ...data };
}
export function dataFromFields(fields: Record<string, unknown>): {
  recordKind: string;
  data: Record<string, unknown>;
} {
  const { _rk, ...data } = fields;
  return { recordKind: typeof _rk === 'string' ? _rk : '', data };
}
export function fromServerRecord(
  row: {
    id: string;
    record_kind: string;
    data: Record<string, unknown>;
    deleted_at: string | null;
  },
  _kindFor: unknown,
): ServerPersonalRow {
  return {
    id: row.id,
    kind: 'precord',
    fields: personalFieldsFromData(row.record_kind, row.data),
    deleted: row.deleted_at !== null,
  };
}
