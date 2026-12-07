/**
 * PageSpeed Insights (free API; PSI_API_KEY optional but avoids the shared
 * quota). `mapPsi` is pure so a test can feed it a captured response.
 */

export const SITE = 'https://wavs.co.in';
export const STRATEGIES = ['mobile', 'desktop'] as const;
export type Strategy = (typeof STRATEGIES)[number];

export interface SpeedReading {
  performance: number | null;
  accessibility: number | null;
  lcpMs: number | null;
  cls: number | null;
}

export interface SpeedSnapshot extends SpeedReading {
  day: string;
  strategy: Strategy;
}

interface PsiResponse {
  lighthouseResult?: {
    categories?: Record<string, { score?: number | null }>;
    audits?: Record<string, { numericValue?: number }>;
  };
}

const pct = (s: number | null | undefined) => (typeof s === 'number' ? Math.round(s * 100) : null);

/** Lighthouse scores are 0-1; the page shows 0-100. LCP is rounded to ms, CLS to 3 places. */
export function mapPsi(json: PsiResponse): SpeedReading {
  const lh = json.lighthouseResult;
  const lcp = lh?.audits?.['largest-contentful-paint']?.numericValue;
  const cls = lh?.audits?.['cumulative-layout-shift']?.numericValue;
  return {
    performance: pct(lh?.categories?.performance?.score),
    accessibility: pct(lh?.categories?.accessibility?.score),
    lcpMs: typeof lcp === 'number' ? Math.round(lcp) : null,
    cls: typeof cls === 'number' ? Math.round(cls * 1000) / 1000 : null,
  };
}

export async function runPsi(strategy: Strategy): Promise<SpeedReading> {
  const params = new URLSearchParams({ url: SITE, strategy });
  params.append('category', 'performance');
  params.append('category', 'accessibility');
  if (process.env.PSI_API_KEY) params.set('key', process.env.PSI_API_KEY);
  const res = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`PageSpeed Insights answered ${res.status}`);
  return mapPsi((await res.json()) as PsiResponse);
}

/** Strategies that have no snapshot for `day` (YYYY-MM-DD). */
export const missingToday = (rows: readonly SpeedSnapshot[], day: string): Strategy[] =>
  STRATEGIES.filter((s) => !rows.some((r) => r.day === day && r.strategy === s));
