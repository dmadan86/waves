/**
 * Permanent redirect from the legacy hosts to the canonical host.
 *
 * Off unless `CANONICAL_HOST` is set (server-only, production only). Only
 * the listed legacy hosts are ever redirected, so previews and the canonical
 * host itself are untouched.
 */

const LEGACY_HOSTS = new Set(['wavs.co.in', 'www.wavs.co.in']);

/**
 * Never redirected: a 308 would drop the bearer token of an old app or MCP
 * client, break an in-flight OAuth/PKCE round trip, or break the files the
 * OS fetches to verify app links.
 */
const KEEP_PATHS = [
  '/.well-known',
  '/apple-app-site-association',
  '/api',
  '/auth',
  '/oauth',
  '/_next',
];

export function legacyRedirectUrl(
  host: string | null,
  pathname: string,
  search: string,
  canonicalHost: string | undefined,
): string | null {
  const canonical = canonicalHost?.trim().toLowerCase();
  if (!canonical) return null;
  const name = (host ?? '').split(':')[0]?.toLowerCase() ?? '';
  if (!LEGACY_HOSTS.has(name) || name === canonical) return null;
  if (KEEP_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return `https://${canonical}${pathname}${search}`;
}
