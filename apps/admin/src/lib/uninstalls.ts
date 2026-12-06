/**
 * Uninstall maths, pure so a test can import it: the per-user badge and the
 * store report parsers. The readers that fetch the reports live beside it
 * (`playReports.ts`, `ascReports.ts`).
 */

export const INACTIVE_DAYS = 14;
const DAY = 86_400_000;

export type UserSignal = 'probably-uninstalled' | 'inactive' | null;

/**
 * `diedAt`: when the last live push token died, or null when the person has a
 * live token or never had one. `lastSeen`: last sign-in or activity.
 *
 * "Probably uninstalled" needs every token dead AND no sign of life since the
 * last died (a reinstall re-registers a token, but a person who opens the app
 * without allowing notifications must not stay flagged). It is an estimate:
 * no token (notifications never allowed) gives no signal here.
 */
export function userSignal(input: {
  diedAt: string | null;
  lastSeen: string | null;
  now?: number;
}): UserSignal {
  const now = input.now ?? Date.now();
  const seen = input.lastSeen ? Date.parse(input.lastSeen) : null;
  if (input.diedAt) {
    const died = Date.parse(input.diedAt);
    if (!Number.isNaN(died) && (seen === null || Number.isNaN(seen) || seen <= died)) {
      return 'probably-uninstalled';
    }
  }
  if (seen !== null && !Number.isNaN(seen) && now - seen > INACTIVE_DAYS * DAY) return 'inactive';
  return null;
}

/* ── store reports ─────────────────────────────────────────────────────── */

export interface StoreDay {
  /** YYYY-MM-DD */
  day: string;
  installs: number;
  uninstalls: number;
}

export interface StoreTotals {
  installs: number;
  uninstalls: number;
  net: number;
}

export function totals(days: readonly StoreDay[]): StoreTotals {
  const installs = days.reduce((s, d) => s + d.installs, 0);
  const uninstalls = days.reduce((s, d) => s + d.uninstalls, 0);
  return { installs, uninstalls, net: installs - uninstalls };
}

/** Keep the newest `n` days, oldest first. */
export const lastDays = (days: readonly StoreDay[], n = 30): StoreDay[] =>
  [...days].sort((a, b) => a.day.localeCompare(b.day)).slice(-n);

/** Minimal RFC 4180 reader for comma or tab separated text. */
export function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

const num = (v: string | undefined): number => {
  const n = Number((v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};

/** Play writes these reports as UTF-16LE with a BOM; accept UTF-8 too. */
export function decodeReport(bytes: Uint8Array): string {
  const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe;
  return new TextDecoder(utf16 ? 'utf-16le' : 'utf-8').decode(bytes).replace(/^﻿/, '');
}

/**
 * Play's `installs_<package>_YYYYMM_overview.csv`: one row per day. User
 * columns are preferred (a person, not a device), the event columns are the
 * fallback the older reports carry.
 */
export function parsePlayCsv(text: string): StoreDay[] {
  const [head, ...body] = parseDelimited(text, ',');
  if (!head) return [];
  const col = (...names: string[]) =>
    head.findIndex((h) => names.some((n) => h.trim().toLowerCase() === n.toLowerCase()));
  const date = col('Date');
  const ins = col('Daily User Installs', 'Install events');
  const un = col('Daily User Uninstalls', 'Uninstall events');
  if (date < 0 || ins < 0 || un < 0) return [];
  return body
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test((r[date] ?? '').trim()))
    .map((r) => ({ day: r[date]!.trim(), installs: num(r[ins]), uninstalls: num(r[un]) }));
}

/**
 * App Store Connect "App Store Installation and Deletion" segment: one row per
 * (day, event, source...) with a `Counts` column and `Event` of Install or
 * Delete. Rows are summed per day.
 */
export function parseAscSegment(text: string): StoreDay[] {
  const delimiter = text.split('\n', 1)[0]!.includes('\t') ? '\t' : ',';
  const [head, ...body] = parseDelimited(text, delimiter);
  if (!head) return [];
  const idx = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n);
  const date = idx('date');
  const event = idx('event');
  const counts = idx('counts');
  if (date < 0 || event < 0 || counts < 0) return [];
  const byDay = new Map<string, StoreDay>();
  for (const r of body) {
    const day = (r[date] ?? '').trim();
    const kind = (r[event] ?? '').trim().toLowerCase();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (kind !== 'install' && kind !== 'delete')) continue;
    const d = byDay.get(day) ?? { day, installs: 0, uninstalls: 0 };
    if (kind === 'install') d.installs += num(r[counts]);
    else d.uninstalls += num(r[counts]);
    byDay.set(day, d);
  }
  return [...byDay.values()];
}

/** Segments overlap on re-delivery: keep one row per day, the last seen. */
export function mergeDays(days: readonly StoreDay[]): StoreDay[] {
  return [...new Map(days.map((d) => [d.day, d])).values()];
}

/** What a reader tells the page: data, or why there is none yet. */
export type StoreReport =
  | { status: 'ok'; days: StoreDay[] }
  | { status: 'not_connected' }
  | { status: 'pending'; message: string }
  | { status: 'error'; message: string };
