/**
 * Content-Security-Policy, built per request so scripts can carry a nonce.
 *
 * `script-src` is nonce + `'strict-dynamic'`: no `'unsafe-inline'`, no `data:`,
 * no scheme or host wildcards, so Mozilla Observatory scores it as safe. Next
 * reads the nonce from the request's CSP header and stamps its own scripts; the
 * layout stamps the theme script from `x-nonce`. Scripts those load are trusted
 * by `'strict-dynamic'`, so Vercel Analytics (`/_vercel/insights/script.js`)
 * needs no host entry.
 *
 * Third parties the site really loads: `assets.wavs.co.in` (videos and posters,
 * lazy-video.tsx). Nothing else: fonts are self-hosted by next/font, store
 * badges are local files, there are no iframes or embeds.
 */

/** One-line switch: set to 'Content-Security-Policy' to enforce. */
export const CSP_HEADER = 'Content-Security-Policy-Report-Only';

const ASSETS_ORIGIN = 'https://assets.wavs.co.in';

export function buildCsp(nonce: string): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'`,
    // Next injects style tags and React writes style attributes.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' blob: data: ${ASSETS_ORIGIN}`,
    `media-src 'self' ${ASSETS_ORIGIN}`,
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
}

export function newNonce(): string {
  return btoa(crypto.randomUUID());
}
