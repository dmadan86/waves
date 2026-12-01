/**
 * The Apple App Site Association: the iOS twin of `assetlinks.json`.
 *
 * An invite is an ordinary https URL (`https://app.wavs.co.in/join#token`, or a
 * short `/g/<code>`). Scanning its QR code with the camera, or tapping it in a
 * chat, opened Safari even with Waves installed, because nothing told iOS the
 * app was entitled to this site's links: there was no document here, and the
 * app declared no associated domain. With this, and
 * `applinks:app.wavs.co.in` in the app's entitlements (`ios.associatedDomains`
 * in `apps/mobile/app.json`), iOS hands those paths straight to the app — and
 * to the web page only when the app is not installed.
 *
 * Only the invite paths are claimed. Everything else on this site is the web
 * app, and a link to it should keep opening in the browser.
 *
 * The rules Apple sets, and which fail silently when broken:
 *   - exactly `/.well-known/apple-app-site-association`, no extension;
 *   - served as JSON over https with **no redirect** — Apple's CDN follows none;
 *   - the app id is `<Team ID>.<bundle id>`.
 * iOS fetches this through Apple's CDN when the app is installed or updated,
 * not when a link is tapped, so a change here reaches a phone on its next
 * install or update of Waves.
 */

/** `<Apple Team ID>.<bundle id>` — `ios.appleTeamId` and `ios.bundleIdentifier`. */
export const APP_ID = 'JBAY4E524Q.app.wavs.mobile';

/** The invite and referral paths (the same five the Android intent filter claims), plus the iOS scan control's `/capture`. */
export const INVITE_COMPONENTS = [
  { '/': '/join', comment: 'Invite, token in the fragment or the query' },
  { '/': '/join/*', comment: 'Invite, the older path form' },
  { '/': '/g', comment: 'Short group invite' },
  { '/': '/g/*', comment: 'Short group invite with its code' },
  { '/': '/r/*', comment: "A friend's referral link (the app remembers the code)" },
  // iOS only: the Scan a bill control's OpenURLIntent accepts universal links, not `waves://`.
  { '/': '/capture', comment: 'Scan a bill control (lock screen / Control Center)' },
  // iOS only: the Siri / Shortcuts App Intents (targets/assistant) open these.
  { '/': '/friends', comment: 'Siri: show what I owe' },
  { '/': '/settle-up', comment: 'Siri: settle up' },
];

/**
 * The App Clip's app id: the app's, plus `.clip`. Apple reads `appclips` from
 * this same document, so an invite link can launch the clip on a phone that does
 * not have Waves (targets/clip, docs/specs/ios-app-clip.md).
 */
export const CLIP_APP_ID = `${APP_ID}.clip`;

export const runtime = 'nodejs';

export function GET(): Response {
  return Response.json(
    {
      applinks: {
        details: [{ appIDs: [APP_ID], components: INVITE_COMPONENTS }],
      },
      appclips: { apps: [CLIP_APP_ID] },
    },
    {
      headers: {
        // Apple's CDN re-fetches on its own schedule; a day matches
        // `assetlinks.json` and keeps a fix from waiting on anything else.
        'Cache-Control': 'public, max-age=86400',
      },
    },
  );
}
