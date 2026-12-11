/**
 * A marker the website (wavs.co.in) reads to show "Dashboard" instead of
 * "Sign in". It holds no token or id: the session itself stays in this
 * origin's storage. Shared with the parent domain only on wavs.co.in hosts.
 */
export const SIGNED_IN_COOKIE = 'waves_signed_in';

export function signedInCookie(signedIn: boolean, host: string): string {
  // The legacy parent domain, plus the configured site's (NEXT_PUBLIC_SITE_URL).
  let configured = '';
  try {
    configured = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? '').hostname.toLowerCase();
  } catch {
    // unset or malformed
  }
  const parent = ['wavs.co.in', configured].find(
    (d) => d && (host === d || host.endsWith(`.${d}`)),
  );
  const domain = parent ? `; Domain=${parent}` : '';
  const value = signedIn ? '1; Max-Age=2592000' : '; Max-Age=0';
  return `${SIGNED_IN_COOKIE}=${value}; Path=/; SameSite=Lax; Secure${domain}`;
}

export function markSignedIn(signedIn: boolean): void {
  document.cookie = signedInCookie(signedIn, window.location.hostname);
}
