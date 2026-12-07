import { unstable_cache } from 'next/cache';

import { googleAccessToken } from './googleAuth';

/**
 * SEO from the Google Search Console API (searchAnalytics.query), read with a
 * service account in GSC_SA_JSON for the property in GSC_SITE_URL (for example
 * `sc-domain:wavs.co.in`). The account's email must be added as a user of the
 * property in Search Console.
 */

export interface GscRow {
  keys?: string[];
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscTotals {
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscTop {
  label: string;
  clicks: number;
  impressions: number;
  ctr: number;
  position: number;
}

export interface GscReport {
  current: GscTotals;
  previous: GscTotals;
  queries: GscTop[];
  pages: GscTop[];
  /** YYYY-MM-DD, inclusive. */
  range: { start: string; end: string; prevStart: string; prevEnd: string };
}

export type GscResult =
  | { status: 'ok'; report: GscReport }
  | { status: 'not_connected' }
  | { status: 'error'; message: string };

const ZERO: GscTotals = { clicks: 0, impressions: 0, ctr: 0, position: 0 };

/** A no-dimension query returns one row of totals, or none when there is no data. */
export const mapTotals = (rows: readonly GscRow[] | undefined): GscTotals => {
  const r = rows?.[0];
  return r
    ? { clicks: r.clicks, impressions: r.impressions, ctr: r.ctr, position: r.position }
    : ZERO;
};

export const mapTop = (rows: readonly GscRow[] | undefined): GscTop[] =>
  (rows ?? []).map((r) => ({
    label: r.keys?.[0] ?? '',
    clicks: r.clicks,
    impressions: r.impressions,
    ctr: r.ctr,
    position: r.position,
  }));

/** Percent change from previous to current; null when there is nothing to compare to. */
export const delta = (current: number, previous: number): number | null =>
  previous === 0 ? null : (current - previous) / previous;

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Two adjacent 28-day windows ending 2 days ago (Search Console data lags). */
export function windows(now = new Date()): GscReport['range'] {
  const day = 86_400_000;
  const end = new Date(now.getTime() - 2 * day);
  const start = new Date(end.getTime() - 27 * day);
  const prevEnd = new Date(start.getTime() - day);
  const prevStart = new Date(prevEnd.getTime() - 27 * day);
  return { start: iso(start), end: iso(end), prevStart: iso(prevStart), prevEnd: iso(prevEnd) };
}

async function fetchGsc(): Promise<GscResult> {
  const raw = process.env.GSC_SA_JSON;
  const site = process.env.GSC_SITE_URL;
  if (!raw || !site) return { status: 'not_connected' };
  try {
    const token = await googleAccessToken(
      JSON.parse(raw),
      'https://www.googleapis.com/auth/webmasters.readonly',
    );
    const range = windows();
    const query = async (startDate: string, endDate: string, dimension?: string) => {
      const res = await fetch(
        `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            startDate,
            endDate,
            ...(dimension ? { dimensions: [dimension], rowLimit: 10 } : {}),
          }),
          cache: 'no-store',
        },
      );
      if (!res.ok) throw new Error(`Search Console answered ${res.status}`);
      return ((await res.json()) as { rows?: GscRow[] }).rows;
    };
    const [cur, prev, queries, pages] = await Promise.all([
      query(range.start, range.end),
      query(range.prevStart, range.prevEnd),
      query(range.start, range.end, 'query'),
      query(range.start, range.end, 'page'),
    ]);
    return {
      status: 'ok',
      report: {
        current: mapTotals(cur),
        previous: mapTotals(prev),
        queries: mapTop(queries),
        pages: mapTop(pages),
        range,
      },
    };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Search Console failed' };
  }
}

/** Cached for 6 hours. A failure is cached too, so a bad key is not hammered on every load. */
export const gscReport = (): Promise<GscResult> =>
  process.env.GSC_SA_JSON && process.env.GSC_SITE_URL
    ? unstable_cache(fetchGsc, ['gsc-report'], { revalidate: 6 * 3600 })()
    : Promise.resolve({ status: 'not_connected' });
