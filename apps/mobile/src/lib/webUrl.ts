/**
 * The one place the marketing/web-lite site's domain is named.
 *
 * `INVITE_HOST` (the QR scanner's allowlist, {@link ../lib/qrScan}) and
 * `INVITE_BASE` (the link generator, `groupJoinLink`) used to carry the same
 * domain as two separate hardcoded strings — an unowned placeholder left over
 * from before the app was renamed. Two copies of a
 * security-relevant host is a drift risk: change one and the QR scanner
 * silently stops trusting the app's own invite links, or worse, still trusts
 * whatever the old one was. This is the single source both read from.
 *
 * Pure — no React Native, no network — so it can be imported into
 * `mapTiles.ts` (deliberately RN-free, see its own header) without pulling
 * anything heavier along with it.
 */

const DEFAULT_WEB_URL = 'https://app.wavs.co.in';

/**
 * Origin only — scheme + host, no path, query or fragment — however
 * `EXPO_PUBLIC_WEB_URL` was typed. `INVITE_BASE` below assumes it can append
 * `/join` and get exactly that path back; a misconfigured value carrying its
 * own path (`https://wavs.co.in/app`, say) would otherwise produce
 * `.../app/join`, which `tokenFromScan`'s `path !== '/join'` check — a fixed
 * literal, not derived from this — would then reject as somebody else's QR,
 * including the app's own freshly generated links. An unparseable value
 * falls back to the default rather than shipping `undefined/join`.
 */
export const WEB_URL = (() => {
  const configured = process.env.EXPO_PUBLIC_WEB_URL;
  if (!configured) return DEFAULT_WEB_URL;
  try {
    return new URL(configured).origin;
  } catch {
    return DEFAULT_WEB_URL;
  }
})();

/**
 * Hosts accepted on incoming links besides the configured one: the web app's own
 * domain, and the legacy one, whose old links must open the app forever.
 */
export const LEGACY_HOSTS = ['app.openwaves.ai', 'app.wavs.co.in', 'wavs.co.in', 'www.wavs.co.in'];

/** Base of a group's durable join link — see `groupJoinLink`. */
export const INVITE_BASE = `${WEB_URL}/join`;

/** The join link's host: the one outgoing links are built with. */
export const INVITE_HOST = new URL(INVITE_BASE).hostname.toLowerCase();

/** Every host an incoming join link may carry: the configured one plus legacy. */
export const INVITE_HOSTS = new Set([INVITE_HOST, ...LEGACY_HOSTS]);

/** The public website origin (privacy, terms), from `EXPO_PUBLIC_SITE_URL`. */
export const SITE_URL = (() => {
  try {
    return new URL(process.env.EXPO_PUBLIC_SITE_URL ?? '').origin;
  } catch {
    return 'https://wavs.co.in';
  }
})();

/** A group's durable join link from its join token — the same string the invite
 *  screen paints as a QR and shares. Kept here so every place that shares a link
 *  (the invite screen, the post-merge invite sheet) builds the identical URL. */
export function groupJoinLink(token: string): string {
  return `${INVITE_BASE}#${token}`;
}
