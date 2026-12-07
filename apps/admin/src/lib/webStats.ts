/** Pure helpers for the Website > Traffic tab (the SQL aggregate is waves_admin_web_traffic). */

export interface Labelled {
  label: string;
  views: number;
}

export interface SourceRow extends Labelled {
  clicks: number;
}

export interface WebTraffic {
  daily: { day: string; views: number }[];
  pages: Labelled[];
  referrers: Labelled[];
  campaigns: Labelled[];
  countries: Labelled[];
  devices: Labelled[];
  sources: SourceRow[];
  views: number;
  clicks: number;
}

/** Clicks over views as a 0-1 ratio; null when there were no views. */
export const clickThrough = (clicks: number, views: number): number | null =>
  views > 0 ? clicks / views : null;

export const formatPct = (ratio: number | null, digits = 1): string =>
  ratio === null ? '-' : `${(ratio * 100).toFixed(digits)}%`;

/** Share of `total`, 0-1. */
export const share = (n: number, total: number): number => (total > 0 ? n / total : 0);

/** One row per day for the last `days` days ending `now` (UTC), zero where nothing was counted. */
export function fillDays(
  daily: readonly { day: string; views: number }[],
  days: number,
  now = new Date(),
): { day: string; value: number }[] {
  const byDay = new Map(daily.map((d) => [d.day.slice(0, 10), Number(d.views)]));
  const out: { day: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    out.push({ day, value: byDay.get(day) ?? 0 });
  }
  return out;
}

/** Counts arrive from jsonb, where bigint-ish values can be strings. */
export function normalise(raw: Partial<WebTraffic> | null | undefined): WebTraffic {
  const n = (v: unknown) => Number(v ?? 0);
  const l = (rows: Labelled[] | undefined) =>
    (rows ?? []).map((r) => ({ label: r.label, views: n(r.views) }));
  return {
    daily: (raw?.daily ?? []).map((d) => ({ day: d.day, views: n(d.views) })),
    pages: l(raw?.pages),
    referrers: l(raw?.referrers),
    campaigns: l(raw?.campaigns),
    countries: l(raw?.countries),
    devices: l(raw?.devices),
    sources: (raw?.sources ?? []).map((r) => ({
      label: r.label,
      views: n(r.views),
      clicks: n(r.clicks),
    })),
    views: n(raw?.views),
    clicks: n(raw?.clicks),
  };
}
