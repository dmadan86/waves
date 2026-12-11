/**
 * Shaping for the Notifications page: the trend points, the device-model label
 * and the person line. Pure, so it is tested without a database.
 *
 * How notify-fanout records a push (see the migration
 * 20270404090000_admin_notifications_usage): `sent` is Expo accepting it;
 * `failed` with no try counted is "no live token, not attempted"; `failed`
 * after one or more tries is a real failure.
 */

import { n } from './voiceUsage';

export interface NotifDailyRowLike {
  day: string;
  created: number | string;
  delivered: number | string;
  failed_with_token: number | string;
  no_token: number | string;
}

export interface NotifTrendPoint {
  day: string;
  delivered: number;
  failed: number;
  noToken: number;
}

/** The daily rows as plain numbers, `day` as YYYY-MM-DD. */
export function notifTrendPoints(rows: readonly NotifDailyRowLike[]): NotifTrendPoint[] {
  return rows.map((r) => ({
    day: String(r.day).slice(0, 10),
    delivered: n(r.delivered),
    failed: n(r.failed_with_token),
    noToken: n(r.no_token),
  }));
}

/**
 * A device name cut to its model, never its owner. The database already does
 * this (waves_admin_notif_model); this is the same rule again on the way out,
 * so a name cannot reach the page even from an older function body.
 */
export function modelLabel(name: string | null | undefined): string {
  const words = afterLastApostrophe(name ?? '')
    .split(/\s/)
    .filter(Boolean);
  // "iPhone de Juan": everything from an owner word on goes, if a name follows it.
  const owner = words.findIndex(
    (w, i) => i > 0 && i < words.length - 1 && OWNER_WORDS.has(w.toLowerCase()),
  );
  const cut = (owner < 0 ? words : words.slice(0, owner))
    .join(' ')
    .replace(/[^A-Za-z0-9 ()+.,_-]/g, '')
    .trim()
    .slice(0, 40)
    .trim();
  return cut || 'unknown';
}

const APOSTROPHES = new Set(["'", '’', '`', 'ʼ']);
const OWNER_WORDS = new Set(['de', 'di', 'da', 'do', 'du', 'del', 'von', 'van', 'of']);

/** "Raj's Pixel 7" → " Pixel 7": the text after the last apostrophe, and its "s". */
function afterLastApostrophe(value: string): string {
  let at = -1;
  for (let i = 0; i < value.length; i += 1) if (APOSTROPHES.has(value[i]!)) at = i;
  if (at < 0) return value;
  const rest = value.slice(at + 1);
  return rest.startsWith('s') ? rest.slice(1) : rest;
}

/** "android · Raj's Pixel 7" → "android · Pixel 7": the platform word stays. */
export function deviceLabel(value: string): string {
  const at = value.indexOf(' · ');
  if (at < 0) return modelLabel(value);
  return `${value.slice(0, at)} · ${modelLabel(value.slice(at + 3))}`;
}

export const PLATFORM_LABEL: Record<string, string> = {
  android: 'Android',
  ios: 'iOS',
  web: 'Web',
};

export interface UserNotifLike {
  devices: { platform: string; model: string; last_seen_at: string }[];
  created: number;
  delivered: number;
  failed_with_token: number;
  no_token: number;
  last_delivered_at: string | null;
}

/**
 * "2 devices with notifications on (Android Pixel 7, iOS iPhone)" or
 * "Notifications off (no device with a live token)".
 */
export function devicesLine(devices: UserNotifLike['devices']): string {
  if (devices.length === 0) return 'off (no device with a live token)';
  const names = devices.map(
    (d) => `${PLATFORM_LABEL[d.platform] ?? d.platform} ${modelLabel(d.model)}`,
  );
  const count = devices.length === 1 ? '1 device' : `${devices.length} devices`;
  return `on, ${count} (${names.join(', ')})`;
}

/** Share of `part` in `whole` as a whole percent for a bar, 0 with no whole. */
export const barPct = (part: number | string, whole: number | string): number =>
  n(whole) > 0 ? Math.round((n(part) / n(whole)) * 100) : 0;
