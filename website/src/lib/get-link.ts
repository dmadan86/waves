/**
 * The permanent "scan to download" link: openwaves.ai/get (and /api/download).
 * One printed QR code sends a phone to its own store listing, carrying the
 * poster's source so the stores and our own counter can tell posters apart.
 *
 * Pure apart from the injected `schedule` and `fetch`, so the node self-check
 * (website/tests/get-link.test.mjs) can drive it without Next.
 */
import { buildRow, isBotUa, makeLimiter, optedOut, recordPageView } from './pv.ts';

export type Platform = 'android' | 'ios' | 'fallback';

export interface Stores {
  /** Play listing, e.g. https://play.google.com/store/apps/details?id=app.waves.mobile */
  android: string;
  /** App Store listing, e.g. https://apps.apple.com/app/id6813446645 */
  ios: string;
  /** Apple provider token for App Analytics campaigns. Empty or missing adds no `pt`. */
  appleProviderToken?: string;
}

export interface Scan {
  source: string;
  campaign: string | null;
}

/** Lowercase, `[a-z0-9-]` only, at most 40 characters. Anything that ends up empty is null. */
export function sanitizeSlug(raw: string | null | undefined): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 40);
  return s || null;
}

/** `source` (or its aliases `s`, `utm_source`) and an optional `campaign`, sanitised. */
export function readScan(params: URLSearchParams): Scan {
  const raw = params.get('source') ?? params.get('s') ?? params.get('utm_source');
  return {
    source: sanitizeSlug(raw) ?? 'direct',
    campaign: sanitizeSlug(params.get('campaign') ?? params.get('utm_campaign')),
  };
}

/**
 * Where a user agent should go. Crawlers and anything we cannot place get the
 * fallback page. iPadOS Safari sends a desktop Mac user agent that a server
 * cannot tell from a Mac, so Macintosh is left to the page's touch check.
 */
export function resolvePlatform(ua: string | null): Platform {
  if (isBotUa(ua)) return 'fallback';
  const s = ua ?? '';
  if (/android/i.test(s)) return 'android';
  if (/iphone|ipod|ipad/i.test(s)) return 'ios';
  return 'fallback';
}

const join = (base: string, query: string) => `${base}${base.includes('?') ? '&' : '?'}${query}`;

/** Play listing with the campaign in the install referrer, which Play Console reports. */
export function playUrl(stores: Stores, scan: Scan): string {
  let referrer = `utm_source=${scan.source}&utm_medium=qr`;
  if (scan.campaign) referrer += `&utm_campaign=${scan.campaign}`;
  return join(stores.android, `referrer=${encodeURIComponent(referrer)}`);
}

/** App Store listing with the campaign token (`ct`), plus `pt` only when a provider token is set. */
export function appStoreUrl(stores: Stores, scan: Scan): string {
  const pt = stores.appleProviderToken?.trim();
  const query = pt && /^\d+$/.test(pt) ? `pt=${pt}&ct=${scan.source}` : `ct=${scan.source}`;
  return join(stores.ios, query);
}

/** Every answer from /get: never cached by a shared cache, and keyed on the user agent. */
export const GET_HEADERS = {
  'Cache-Control': 'private, no-store',
  Vary: 'User-Agent',
} as const;

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );

/** JSON for an inline <script>, safe against `</script>`. */
const js = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');

/**
 * The page for anything the server cannot place: a desktop, an iPad that looks
 * like a Mac, a crawler. Both badges are plain links, so it works without JS.
 * The script (left out for crawlers, which must never be redirected) sends a
 * touch "Mac" to the App Store and an Android to Play.
 */
export function fallbackHtml(stores: Stores, scan: Scan, { script }: { script: boolean }): string {
  const play = playUrl(stores, scan);
  const ios = appStoreUrl(stores, scan);
  const redirect = script
    ? `<script>(function(){var u=navigator.userAgent||"";if(/Macintosh/.test(u)&&navigator.maxTouchPoints>1){location.replace(${js(ios)})}else if(/Android/i.test(u)){location.replace(${js(play)})}})();</script>`
    : '';
  return `<!DOCTYPE html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#06142b">
<title>Get Waves</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>
*{box-sizing:border-box}
html,body{margin:0;min-height:100%}
body{min-height:100vh;display:grid;place-items:center;padding:32px 20px;background:#06142b;background-image:radial-gradient(60rem 40rem at 50% -10%,#12335f 0%,transparent 60%);color:#f2f7ff;font:16px/1.5 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:26rem;text-align:center}
.mark{width:72px;height:72px;border-radius:18px;box-shadow:0 14px 34px rgb(2 8 24/.45)}
h1{margin:20px 0 8px;font-size:2rem;line-height:1.1;letter-spacing:-.02em}
p{margin:0;color:#bfd2ec}
ul{list-style:none;margin:28px 0 0;padding:0;display:flex;flex-wrap:wrap;gap:10px;justify-content:center}
a.badge{display:inline-flex;align-items:center;gap:10px;height:48px;min-width:10rem;padding:0 16px;border-radius:10px;border:1px solid rgb(255 255 255/.15);background:#000;color:#fff;text-decoration:none;box-shadow:0 6px 16px rgb(10 8 24/.22)}
a.badge:hover{transform:translateY(-2px)}
a.badge:focus-visible{outline:2px solid #4da3f5;outline-offset:3px}
a.badge svg{width:26px;height:26px;flex:none}
.l{display:flex;flex-direction:column;text-align:left;line-height:1}
.l small{font-size:.6rem;letter-spacing:.06em;text-transform:uppercase;opacity:.85}
.l b{margin-top:4px;font-size:1.05rem;letter-spacing:-.01em}
.scan{margin-top:28px;padding-top:20px;border-top:1px solid #1e3a66;font-size:.95rem;color:#8da3c4}
.scan a{color:#4da3f5}
</style>
</head>
<body>
<main>
<svg class="mark" viewBox="0 0 1024 1024" role="img" aria-label="Waves"><rect width="1024" height="1024" rx="232" fill="#0A66C2"/><path d="M262 420C285 640 385 700 450 590C505 495 565 480 600 580C640 695 715 650 772 400" fill="none" stroke="#fff" stroke-width="88" stroke-linecap="round" stroke-linejoin="round"/><circle cx="790" cy="290" r="46" fill="#fff"/></svg>
<h1>Get Waves</h1>
<p>Split bills, track who owes what, and settle up. Free on iPhone and Android.</p>
<ul aria-label="Download Waves">
<li><a class="badge" href="${esc(ios)}" rel="noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M16.2 12.4c0-2.3 1.9-3.4 2-3.4-1.1-1.6-2.8-1.8-3.4-1.9-1.4-.1-2.8.9-3.5.9s-1.8-.8-3-.8c-1.5 0-2.9.9-3.7 2.3-1.6 2.7-.4 6.8 1.1 9 .7 1.1 1.6 2.3 2.8 2.3 1.1 0 1.5-.7 2.9-.7s1.7.7 2.9.7 2-1.1 2.7-2.1c.9-1.2 1.2-2.4 1.2-2.4s-2-.8-2-3.9Z"/><path d="M14 5.2c.6-.7 1-1.7.9-2.7-.9 0-2 .6-2.6 1.3-.6.6-1.1 1.7-1 2.6 1 .1 2-.5 2.7-1.2Z"/></svg><span class="l"><small>Download on the</small><b>App Store</b></span></a></li>
<li><a class="badge" href="${esc(play)}" rel="noreferrer"><svg viewBox="0 0 24 26" aria-hidden="true"><path d="M1.5 1.3c-.3.3-.5.8-.5 1.4v20.6c0 .6.2 1.1.5 1.4L13 13.5 1.5 1.3Z" fill="#00d7fe"/><path d="m16.8 17.3-3.8-3.8 3.8-3.8 4.4 2.5c1.3.7 1.3 1.9 0 2.6l-4.4 2.5Z" fill="#ffce00"/><path d="M13 13.5 1.5 25.7c.4.4 1.1.5 1.9.1l13.4-8.5L13 13.5Z" fill="#ff3a44"/><path d="M13 13.5 16.8 9.7 3.4 1.2c-.8-.4-1.5-.3-1.9.1L13 13.5Z" fill="#00f076"/></svg><span class="l"><small>Get it on</small><b>Google Play</b></span></a></li>
</ul>
<p class="scan">On a computer? Scan with your phone, or open <a href="/en">openwaves.ai</a> to learn more.</p>
</main>
${redirect}
</body>
</html>
`;
}

export interface GetHandlerDeps {
  stores: Stores | (() => Stores);
  /** Run work after the response is sent (Next's `after`). */
  schedule: (task: () => Promise<void>) => void;
  /** Supabase URL and anon key; without both, scans are not counted. */
  supabase: () => { url?: string; key?: string };
  fetch?: typeof fetch;
  /** How long the counter may take before it is dropped. */
  timeoutMs?: number;
}

/**
 * Build the /get handler. Every scan is counted through the same cookieless
 * pipeline as page views (`waves_record_page_view`): event `view`, path
 * `/get/<platform>`, utm_source = the source, utm_medium = `qr`, utm_campaign
 * = the campaign, plus country and device class. No IP or user agent is stored;
 * Do Not Track / GPC and bots are not counted. The write runs after the
 * response, so a slow database never delays the redirect.
 */
export function createGetHandler(deps: GetHandlerDeps) {
  const allow = makeLimiter();
  // The same IP, source and platform inside 5 seconds is a double fire, not a second scan.
  const first = makeLimiter(1, 5000);

  return function handle(request: Request): Response {
    const stores = typeof deps.stores === 'function' ? deps.stores() : deps.stores;
    const scan = readScan(new URL(request.url).searchParams);
    const ua = request.headers.get('user-agent');
    const platform = resolvePlatform(ua);

    const { url, key } = deps.supabase();
    if (url && key && !optedOut(request.headers)) {
      const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
      const row = buildRow(
        {
          event: 'view',
          path: `/get/${platform}`,
          utm: { utm_source: scan.source, utm_medium: 'qr', utm_campaign: scan.campaign },
        },
        { userAgent: ua, country: request.headers.get('x-vercel-ip-country') },
      );
      if (row && allow(ip) && first(`${ip}|${scan.source}|${platform}`)) {
        deps.schedule(() =>
          recordPageView(
            row,
            { url, key },
            { fetch: deps.fetch, timeoutMs: deps.timeoutMs ?? 1500 },
          ),
        );
      }
    }

    if (platform === 'android' || platform === 'ios') {
      const location = platform === 'android' ? playUrl(stores, scan) : appStoreUrl(stores, scan);
      return new Response(null, { status: 302, headers: { ...GET_HEADERS, Location: location } });
    }
    return new Response(fallbackHtml(stores, scan, { script: !isBotUa(ua) }), {
      status: 200,
      headers: {
        ...GET_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  };
}
