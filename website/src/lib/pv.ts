/**
 * Server side of the cookieless page counter (/api/pv). Pure, so the node
 * self-check can import it. A row is only ever built from the fields below:
 * nothing about the visitor (IP, user agent, cookies) reaches the database.
 */

export const PV_EVENTS = ['view', 'get_app_click'] as const;
export type PvEvent = (typeof PV_EVENTS)[number];

export interface PvRow {
  event: PvEvent;
  path: string;
  referrer_host: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  country: string | null;
  device: 'mobile' | 'desktop' | 'tablet';
  locale: string | null;
}

const LOCALES = ['en', 'ta', 'hi', 'ar', 'de', 'id'];
const OWN_HOSTS = new Set(['wavs.co.in', 'www.wavs.co.in']);
// The configured site host is ours too (NEXT_PUBLIC_SITE_URL moves the public domain).
try {
  const configured = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '').hostname.toLowerCase();
  OWN_HOSTS.add(configured);
  OWN_HOSTS.add(`www.${configured}`);
} catch {
  // unset or malformed: legacy hosts only
}
const BOT_UA =
  /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|monitor|uptime|curl|wget|python|node-fetch|axios|go-http|java\/|facebookexternalhit|vercel|chrome-lighthouse/i;

export const isBotUa = (ua: string | null): boolean => !ua || BOT_UA.test(ua);

/** Coarse class only; the user agent itself is never kept. */
export function deviceClass(ua: string): PvRow['device'] {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android/i.test(ua)) return 'mobile';
  return 'desktop';
}

/** Do Not Track / Global Privacy Control, as request headers. */
export const optedOut = (h: { get(name: string): string | null }): boolean =>
  h.get('dnt') === '1' || h.get('sec-gpc') === '1';

const clamp = (v: unknown, max = 100): string | null => {
  if (typeof v !== 'string') return null;
  const s = v
    .replace(/\p{Cc}/gu, '')
    .trim()
    .slice(0, max);
  return s || null;
};

/** The referrer's host only, and nothing when it is this site. */
export function referrerHost(referrer: unknown): string | null {
  const raw = clamp(referrer, 500);
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    return host && !OWN_HOSTS.has(host) && !OWN_HOSTS.has(`www.${host}`)
      ? host.slice(0, 100)
      : null;
  } catch {
    return null;
  }
}

/** Build the row to store, or null when the beacon is unusable or from a bot. */
export function buildRow(
  body: unknown,
  req: { userAgent: string | null; country: string | null },
): PvRow | null {
  if (isBotUa(req.userAgent) || !body || typeof body !== 'object') return null;
  const b = body as Record<string, unknown>;
  const event = PV_EVENTS.find((e) => e === b.event) ?? (b.event === undefined ? 'view' : null);
  // Query and hash are dropped: only the path is counted.
  const path = typeof b.path === 'string' ? b.path.split(/[?#]/)[0] : '';
  if (!event || !/^\/[A-Za-z0-9\-._~/%]{0,199}$/.test(path)) return null;
  const utm = (b.utm && typeof b.utm === 'object' ? b.utm : {}) as Record<string, unknown>;
  const first = path.split('/')[1] ?? '';
  const country = req.country?.toUpperCase() ?? '';
  return {
    event,
    path,
    referrer_host: referrerHost(b.referrer),
    utm_source: clamp(utm.utm_source),
    utm_medium: clamp(utm.utm_medium),
    utm_campaign: clamp(utm.utm_campaign),
    country: /^[A-Z]{2}$/.test(country) ? country : null,
    device: deviceClass(req.userAgent ?? ''),
    locale: LOCALES.includes(first) ? first : null,
  };
}

/**
 * Per-IP fixed window, in memory. shortcut: per serverless instance, not global,
 * so a flood spread over instances gets through; upgrade to a shared store if it matters.
 */
export function makeLimiter(max = 60, windowMs = 60_000) {
  const hits = new Map<string, { n: number; reset: number }>();
  return (ip: string, now = Date.now()): boolean => {
    if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    const h = hits.get(ip);
    if (!h || h.reset <= now) {
      hits.set(ip, { n: 1, reset: now + windowMs });
      return true;
    }
    return ++h.n <= max;
  };
}

/**
 * Write one row through `waves_record_page_view` with the public anon key.
 * Best-effort: a timeout or an error is swallowed, never thrown.
 */
export async function recordPageView(
  row: PvRow,
  db: { url: string; key: string },
  opts: { fetch?: typeof fetch; timeoutMs?: number } = {},
): Promise<void> {
  const doFetch = opts.fetch ?? fetch;
  try {
    await doFetch(`${db.url}/rest/v1/rpc/waves_record_page_view`, {
      method: 'POST',
      headers: {
        apikey: db.key,
        authorization: `Bearer ${db.key}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        p_event: row.event,
        p_path: row.path,
        p_referrer_host: row.referrer_host,
        p_utm_source: row.utm_source,
        p_utm_medium: row.utm_medium,
        p_utm_campaign: row.utm_campaign,
        p_country: row.country,
        p_device: row.device,
        p_locale: row.locale,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 3000),
    });
  } catch {
    // counting is best-effort
  }
}
