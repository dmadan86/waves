/**
 * Shaping for the Watch and Widgets sections of the Voice usage page. Pure, so
 * it is tested without a database. Rows come from the waves_admin_source_*
 * functions (20270403090000_admin_watch_usage).
 */

import { n, type VoiceTrendPoint } from './voiceUsage';

export type CaptureSource = 'watch' | 'widget';

export interface SourceDailyRowLike {
  day: string;
  signal_people: number | string;
  senders: number | string;
  entries: number | string;
}

/**
 * The daily rows in the Voice trend chart's shape: entries as the area, people
 * with an entry and people sending the signal event as lines (see
 * `SOURCE_TREND_LABELS` for what each series is called).
 */
export function sourceTrendPoints(rows: readonly SourceDailyRowLike[]): VoiceTrendPoint[] {
  return rows.map((r) => ({
    day: String(r.day).slice(0, 10),
    clips: n(r.entries),
    people: n(r.senders),
    expenses: n(r.signal_people),
  }));
}

export const SOURCE_TREND_LABELS: Record<
  CaptureSource,
  { clips: string; people: string; expenses: string; noun: string }
> = {
  watch: {
    clips: 'Watch entries',
    people: 'People sending',
    expenses: 'Watch app in use',
    noun: 'Watch entries',
  },
  widget: {
    clips: 'Widget entries',
    people: 'People sending',
    expenses: 'Widget users',
    noun: 'Widget entries',
  },
};

/** A platform word, named for the source: an iPhone's watch is an Apple Watch. */
export function platformLabel(source: CaptureSource, value: string): string {
  if (source === 'watch') {
    if (value === 'ios') return 'Apple Watch (iPhone)';
    if (value === 'android') return 'Wear OS (Android)';
  }
  if (value === 'ios') return 'iPhone';
  if (value === 'android') return 'Android';
  return value === 'unknown' ? 'Unknown' : value;
}

/** What each widget tap kind is on the phone. */
export const WIDGET_KIND_LABEL: Record<string, string> = {
  speak: 'Speak (mic)',
  scan: 'Scan a receipt',
  gallery: 'Photo of a bill',
  capture: 'Quick add',
  other: 'Other',
};

export interface SourceBreakdownRowLike {
  value: string;
  signal_people: number | string;
  signal_events: number | string;
  senders: number | string;
  entries: number | string;
}

/**
 * True when every row is zero people and zero entries: the section shows an
 * empty state rather than a table of zeros.
 */
export function breakdownEmpty(rows: readonly SourceBreakdownRowLike[]): boolean {
  return rows.every((r) => n(r.signal_people) === 0 && n(r.senders) === 0 && n(r.entries) === 0);
}

/**
 * App versions newest first, so "which version" reads top-down. Dotted numbers
 * compare part by part; anything unreadable (`unknown`) sorts last.
 */
export function byVersionDesc<T extends { value: string }>(rows: readonly T[]): T[] {
  const parts = (v: string) => (/^\d+(\.\d+)*$/.test(v) ? v.split('.').map(Number) : null);
  return [...rows].sort((a, b) => {
    const pa = parts(a.value);
    const pb = parts(b.value);
    if (!pa || !pb) return pa ? -1 : pb ? 1 : a.value.localeCompare(b.value);
    for (let i = 0; i < Math.max(pa.length, pb.length); i += 1) {
      const d = (pb[i] ?? 0) - (pa[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  });
}
