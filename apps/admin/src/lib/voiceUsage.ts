/**
 * Shaping for the Voice usage page: rates, the engine roll-up and time labels.
 * Pure, so it is tested without a database.
 */

/** Postgres bigint comes back as a string; anything unreadable is 0. */
export const n = (value: number | string | null | undefined): number => {
  const v = Number(value);
  return Number.isFinite(v) ? v : 0;
};

/** Percent of `part` in `whole`, one decimal; null when there is no whole to divide by. */
export function rate(part: number | string, whole: number | string): number | null {
  const w = n(whole);
  if (w <= 0) return null;
  return Math.round((n(part) / w) * 1000) / 10;
}

/** "12.5%", or "—" when the rate has no denominator. */
export const pctLabel = (value: number | null): string => (value === null ? '—' : `${value}%`);

/** "640 ms" under a second, "1.2 s" above, "—" when unknown. */
export function msLabel(ms: number | string | null | undefined): string {
  if (ms === null || ms === undefined || ms === '') return '—';
  const v = n(ms);
  return v < 1000 ? `${Math.round(v)} ms` : `${(v / 1000).toFixed(1)} s`;
}

export type EngineClass = 'on_device' | 'network' | 'other';

export const ENGINE_CLASS_LABEL: Record<EngineClass, string> = {
  on_device: 'On the phone',
  network: 'Network',
  other: 'Other / none',
};

export const ENGINE_LABEL: Record<string, string> = {
  phone: 'Phone recogniser',
  pack: 'Phone, language pack',
  'cloud-stream': 'Cloud, streaming',
  'cloud-batch': 'Cloud, batch',
  none: 'No engine started',
};

export interface EngineRowLike {
  engine_class: string;
  clips: number | string;
  errors: number | string;
}

export interface EngineClassTotal {
  cls: EngineClass;
  label: string;
  clips: number;
  errors: number;
  share: number;
}

/**
 * Clips and errors per engine class, always all three in a fixed order. People
 * are not summed here: one person can use two engines.
 */
export function engineClasses(rows: readonly EngineRowLike[]): EngineClassTotal[] {
  const order: EngineClass[] = ['on_device', 'network', 'other'];
  const total = rows.reduce((sum, r) => sum + n(r.clips), 0);
  return order.map((cls) => {
    const mine = rows.filter((r) =>
      cls === 'other'
        ? !order.slice(0, 2).includes(r.engine_class as EngineClass)
        : r.engine_class === cls,
    );
    const clips = mine.reduce((sum, r) => sum + n(r.clips), 0);
    return {
      cls,
      label: ENGINE_CLASS_LABEL[cls],
      clips,
      errors: mine.reduce((sum, r) => sum + n(r.errors), 0),
      share: total > 0 ? Math.round((clips / total) * 100) : 0,
    };
  });
}

export interface DailyRowLike {
  day: string;
  clips: number | string;
  people: number | string;
  voice_expenses: number | string;
}

export interface VoiceTrendPoint {
  day: string;
  clips: number;
  people: number;
  expenses: number;
}

/** The daily rows as plain numbers, `day` as YYYY-MM-DD. */
export function trendPoints(rows: readonly DailyRowLike[]): VoiceTrendPoint[] {
  return rows.map((r) => ({
    day: String(r.day).slice(0, 10),
    clips: n(r.clips),
    people: n(r.people),
    expenses: n(r.voice_expenses),
  }));
}

/** A breakdown word made readable: `google_app` → "google app". */
export const wordLabel = (value: string | null | undefined): string =>
  value ? value.replace(/[_-]+/g, ' ') : 'unknown';
