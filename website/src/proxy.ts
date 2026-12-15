import { NextResponse, type NextRequest } from 'next/server';

import { defaultLocale, locales } from './i18n/config';
import { buildCsp, CSP_HEADER, newNonce } from './lib/csp';
import { legacyRedirectUrl } from './lib/legacy-redirect';
import { isEnglishOnlyPath } from './lib/route-locales';

/**
 * Every page lives under a locale segment, so a bare `/` has to become
 * `/en`, `/ta`, `/hi` or `/ar`. The choice is made from `Accept-Language`
 * once and then redirected — a person who lands on `/ta` because they were
 * sent that link keeps Tamil, regardless of what their browser prefers.
 *
 * This was `middleware.ts`; Next 16 deprecated that name in favour of `proxy`.
 */

const PUBLIC_FILE = /\.[^/]+$/;
const HOME_ANCHORS = new Set(['pricing', 'features', 'faq']);

/**
 * The quality value of one `Accept` or `Accept-Language` entry.
 *
 * Parameter names are case-insensitive in RFC 9110, so `Q=0` is exactly as
 * much a refusal as `q=0` — matching only the lowercase spelling silently
 * promoted a refusal to the default weight of 1. A `q` that is not a number
 * falls back to that same default rather than to `NaN`, which would otherwise
 * poison every comparison the value took part in.
 */
function qualityOf(params: string[]): number {
  const q = params.find((param) => param.trim().toLowerCase().startsWith('q='));
  if (!q) return 1;
  const value = Number.parseFloat(q.slice(q.indexOf('=') + 1));
  return Number.isFinite(value) ? value : 1;
}

/**
 * Content negotiation for the markdown twin.
 *
 * An agent that says it would rather have `text/markdown` than `text/html`
 * gets the markdown; everything else gets the page. The decision is made from
 * the `Accept` header and its q-values only — never from the user agent, which
 * would be cloaking — and the response carries `Vary: Accept` so a cache keeps
 * the two apart.
 */
function prefersMarkdown(accept: string | null): boolean {
  if (!accept?.includes('markdown')) return false;

  const weights = new Map<string, number>();
  for (const part of accept.split(',')) {
    const [type, ...params] = part.trim().split(';');
    weights.set(type.trim().toLowerCase(), qualityOf(params));
  }

  const markdown = weights.get('text/markdown') ?? 0;
  const html = Math.max(weights.get('text/html') ?? 0, weights.get('*/*') ?? 0);
  return markdown > 0 && markdown >= html;
}

function negotiate(header: string | null): string {
  if (!header) return defaultLocale;

  const ranked = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      return { tag: tag.toLowerCase(), q: qualityOf(params) };
    })
    // `q=0` is an explicit refusal of that language, not a weak preference.
    .filter((entry) => entry.q > 0)
    .sort((a, b) => b.q - a.q);

  for (const { tag } of ranked) {
    const base = tag.split('-')[0];
    const match = locales.find((locale) => locale === base);
    if (match) return match;
  }

  return defaultLocale;
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const moved = legacyRedirectUrl(
    request.headers.get('host'),
    pathname,
    search,
    process.env.CANONICAL_HOST,
  );
  if (moved) return NextResponse.redirect(moved, 308);

  // /get is the QR "scan to download" route: locale-free by design, so it is not prefixed.
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname === '/get' ||
    // Site search for AI agents, forwarded to Cloudflare AI Search (next.config rewrites).
    pathname === '/search' ||
    pathname.startsWith('/search/') ||
    PUBLIC_FILE.test(pathname)
  ) {
    return NextResponse.next();
  }

  const hasLocale = locales.some(
    (locale) => pathname === `/${locale}` || pathname.startsWith(`/${locale}/`),
  );

  if (hasLocale) {
    const locale = pathname.split('/')[1];

    // People guess /en/pricing, /en/features and /en/faq; those are sections of
    // the home page, so send them to the anchor instead of a 404.
    const anchor = pathname.slice(locale.length + 2).replace(/\/$/, '');
    if (HOME_ANCHORS.has(anchor)) {
      const url = request.nextUrl.clone();
      url.pathname = `/${locale}`;
      url.hash = anchor;
      return NextResponse.redirect(url, 308);
    }

    if (pathname === `/${locale}` && prefersMarkdown(request.headers.get('accept'))) {
      const url = request.nextUrl.clone();
      url.pathname = `/${locale}/index.md`;
      const rewritten = NextResponse.rewrite(url);
      rewritten.headers.set('Vary', 'Accept');
      return rewritten;
    }

    // Per-request nonce: Next stamps its scripts from the request's CSP header,
    // the layout stamps the theme script from x-nonce. Reading it makes pages dynamic.
    const nonce = newNonce();
    const csp = buildCsp(nonce);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-nonce', nonce);
    // Next only reads the nonce from the enforced header name; request headers never reach the browser.
    requestHeaders.set('Content-Security-Policy', csp);
    const response = NextResponse.next({ request: { headers: requestHeaders } });
    response.headers.set(CSP_HEADER, csp);
    // A headless reader looks at this header; a DOM crawler looks at the
    // <link> the home page puts in its head. Both are published and point at
    // the same URL — and only from the one route that has a Markdown twin.
    // `/{locale}/privacy` announcing `/{locale}/index.md` would be claiming
    // the home document is an alternate representation of the policy.
    if (pathname === `/${locale}`) {
      response.headers.set(
        'Link',
        `<${request.nextUrl.origin}/${locale}/index.md>; rel="alternate"; type="text/markdown"`,
      );
    }
    // Deliberately no `Vary: Accept` here. Browsers send wildly different
    // Accept headers, so varying the HTML on it would shred the CDN's hit rate
    // to guard against a failure that is only ever "an agent got the HTML".
    // The markdown response above does carry it, which is the direction that
    // matters: a cached markdown body must never be served to a browser.
    return response;
  }

  // Compare, alternatives, press and use-case pages are English only; a Tamil browser must not be sent to a 404.
  const locale = isEnglishOnlyPath(pathname)
    ? defaultLocale
    : negotiate(request.headers.get('accept-language'));
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${pathname === '/' ? '' : pathname}`;

  const response = NextResponse.redirect(url);
  // The destination depends on the request's own Accept-Language, so a shared
  // cache must not hand one visitor's redirect to the next visitor.
  response.headers.set('Vary', 'Accept-Language');
  return response;
}

export const config = {
  matcher: ['/((?!_next|api|.*\\..*).*)'],
};
