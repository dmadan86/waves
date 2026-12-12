/**
 * Shared-space (Couple + Family) helpers over the e2ee merge store. No new merge model:
 * every rule below is a pure read of per-field LWW state, so it is order independent.
 *
 *  - Per-member maps (expense shares `sh_`, payers `pd_`) are flat fields, one LWW register per
 *    member. A removed entry is a field set to null.
 *  - Settlement status is monotone: each transition sets its own `st_<status>` flag, and the
 *    effective status is the highest-ranked flag present. A late "initiated" never undoes "confirmed".
 *  - A ghost claim re-points the ghost's shares and payments to the claiming account at read time.
 */

import { compareHlc, formatHlc, parseHlc } from './hlc';
import type { Field, PutOp, RecordState, Store } from './merge';

/** Current payload schema. v1 held shares as one `shares` object; v2 uses `sh_<member>` fields. */
export const SHARED_SCHEMA_VERSION = 2;

/** Field-name safe, reversible encoding of a member id. */
export const enc = (id: string): string =>
  id.replace(/[^A-Za-z0-9]/g, (c) => `_${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
export const dec = (s: string): string =>
  s.replace(/_([0-9a-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)));
export const shareField = (memberId: string): string => `sh_${enc(memberId)}`;
export const payerField = (memberId: string): string => `pd_${enc(memberId)}`;

const alive = (rec: RecordState, f: Field | undefined): f is Field =>
  !!f && rec.createdBy !== '' && (rec.deleted === undefined || compareHlc(f[1], rec.deleted) > 0);

const toBig = (v: unknown): bigint | null => {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
  return null;
};

function readMap(rec: RecordState, prefix: string, legacy?: string): Map<string, bigint> {
  const best = new Map<string, Field>();
  const take = (id: string, f: Field): void => {
    const c = best.get(id);
    if (!c || compareHlc(f[1], c[1]) > 0) best.set(id, f);
  };
  const blob = legacy ? rec.fields[legacy] : undefined;
  if (alive(rec, blob) && blob[0] && typeof blob[0] === 'object')
    for (const [id, v] of Object.entries(blob[0] as Record<string, unknown>))
      take(id, [v, blob[1]]);
  for (const [name, f] of Object.entries(rec.fields))
    if (name.startsWith(prefix) && alive(rec, f)) take(dec(name.slice(prefix.length)), f);
  const out = new Map<string, bigint>();
  for (const [id, f] of best) {
    const n = toBig(f[0]);
    if (n !== null) out.set(id, n);
  }
  return out;
}

/** Shares by member id. Reads v1 (`shares` object) and v2; per member the newer write wins. */
export const sharesOf = (rec: RecordState): Map<string, bigint> => readMap(rec, 'sh_', 'shares');
export const payersOf = (rec: RecordState): Map<string, bigint> => readMap(rec, 'pd_', 'payers');

/**
 * v1 to v2: a put that rewrites the legacy `shares`/`payers` objects as per-member fields at the
 * SAME hlc as the blob. Every phone derives identical ops, so upgrading twice or on many phones
 * converges. Returns null when there is nothing to upgrade.
 */
export function upgradeOps(rec: RecordState): PutOp | null {
  const fields: Record<string, Field> = {};
  for (const [legacy, mk] of [
    ['shares', shareField],
    ['payers', payerField],
  ] as const) {
    const blob = rec.fields[legacy];
    if (blob && blob[0] && typeof blob[0] === 'object')
      for (const [id, v] of Object.entries(blob[0] as Record<string, unknown>))
        fields[mk(id)] = [v, blob[1]];
  }
  const keys = Object.keys(fields);
  if (!keys.length || (rec.fields.v && Number(rec.fields.v[0]) >= SHARED_SCHEMA_VERSION))
    return null;
  const hlc = keys.map((k) => fields[k]![1]).sort(compareHlc)[0]!;
  // One tick after the blob so the new version beats the old `v` written with it.
  const t = parseHlc(hlc);
  fields.v = [SHARED_SCHEMA_VERSION, formatHlc({ ...t, counter: t.counter + 1 })];
  return { op: 'put', id: rec.id, kind: rec.kind, createdBy: rec.createdBy, fields };
}

/** Restore a deleted record: re-stamp every field it holds with `hlc` (must exceed the delete). */
export function restoreOp(rec: RecordState, hlc: string): PutOp {
  const fields: Record<string, Field> = {};
  for (const [k, f] of Object.entries(rec.fields)) fields[k] = [f[0], hlc];
  return { op: 'put', id: rec.id, kind: rec.kind, createdBy: rec.createdBy, fields };
}

/**
 * Settlement status is the highest-ranked flag present, so merge is order independent.
 * CANCEL BEATS CONFIRM (cancelled outranks confirmed and auto_confirmed): if one side cancelled
 * while the other confirmed, the settlement is cancelled and `balances` does not apply it, so money
 * is never shown as settled when either side said no. Spec: "settlement states are monotonic".
 * Flags are grow-only (validateOp rejects any st_ value other than true). Cost: a wrongly
 * cancelled settlement is recorded again as a new settlement, not revived.
 */
const STATUS_RANK: Record<string, number> = {
  initiated: 0,
  disputed: 1,
  confirmed: 2,
  auto_confirmed: 2,
  cancelled: 3,
};
export const settlementStatus = (rec: RecordState): string => {
  let best = 'initiated';
  for (const [name, f] of Object.entries(rec.fields)) {
    if (!name.startsWith('st_') || !alive(rec, f) || !f[0]) continue;
    const s = name.slice(3);
    const r = STATUS_RANK[s];
    if (r === undefined) continue;
    const b = STATUS_RANK[best]!;
    if (r > b || (r === b && s < best)) best = s;
  }
  return best;
};

const val = (rec: RecordState, name: string): unknown => {
  const f = rec.fields[name];
  return alive(rec, f) ? f[0] : undefined;
};

/**
 * ghostId -> claiming account. Only a claim authored by the claiming account counts. If several
 * accounts claim one ghost, the earliest claim (hlc, then account id) wins on every phone.
 */
export function resolveClaims(store: Store): Map<string, string> {
  const win = new Map<string, { hlc: string; account: string }>();
  for (const rec of Object.values(store)) {
    if (rec.kind !== 'member_claim') continue;
    const g = val(rec, 'ghostId');
    const a = val(rec, 'account');
    if (typeof g !== 'string' || typeof a !== 'string' || a !== rec.createdBy) continue;
    const hlc = rec.fields.ghostId![1];
    const c = win.get(g);
    if (!c || compareHlc(hlc, c.hlc) < 0 || (compareHlc(hlc, c.hlc) === 0 && a < c.account))
      win.set(g, { hlc, account: a });
  }
  return new Map([...win].map(([g, w]) => [g, w.account]));
}

/** Net position per member (integer minor units, claims applied). Positive = is owed. */
export function balances(store: Store): Record<string, bigint> {
  const claims = resolveClaims(store);
  const who = (m: string): string => claims.get(m) ?? m;
  const net: Record<string, bigint> = {};
  const add = (m: string, n: bigint): void => {
    net[who(m)] = (net[who(m)] ?? 0n) + n;
  };
  for (const rec of Object.values(store)) {
    if (rec.kind === 'expense') {
      if (rec.createdBy === '' || !Object.values(rec.fields).some((f) => alive(rec, f))) continue;
      for (const [m, n] of payersOf(rec)) add(m, n);
      for (const [m, n] of sharesOf(rec)) add(m, -n);
    }
  }
  for (const rec of Object.values(store)) {
    if (rec.kind !== 'settlement' || !Object.values(rec.fields).some((f) => alive(rec, f)))
      continue;
    const st = settlementStatus(rec);
    const from = val(rec, 'from_member_id') ?? val(rec, 'from');
    const to = val(rec, 'to_member_id') ?? val(rec, 'to');
    const amt = toBig(val(rec, 'amount'));
    if (
      (st !== 'confirmed' && st !== 'auto_confirmed') ||
      typeof from !== 'string' ||
      typeof to !== 'string' ||
      amt === null
    )
      continue;
    add(from, amt);
    add(to, -amt);
  }
  return Object.fromEntries(Object.entries(net).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}
