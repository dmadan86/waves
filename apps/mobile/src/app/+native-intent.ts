import AsyncStorage from '@react-native-async-storage/async-storage';
import { CategoryId } from '@waves/core';

import { stashLink } from '@/lib/pendingLink';
import { stripResumeParam } from '@/lib/resumeParam';
import { noteExternalLink } from '@/lib/deepLink';
import { tokenFromScan } from '@/lib/inviteLink';
import { referralCodeFromUrl } from '@/lib/referral';
import { isShareLaunchUrl } from '@/lib/sharedReceipt';
import { widgetTapGate, widgetTapKind } from '@/lib/captureSource';

const widgetTapIsNew = widgetTapGate();

/**
 * Count a widget, tile or control tap (`feature_used` `widget_tap` with its kind).
 * Every widget link crosses this boundary, cold or warm. Analytics is loaded
 * lazily so it adds nothing to link handling, and nothing here can throw.
 */
function noteWidgetTap(path: string, url: URL): void {
  try {
    const kind = widgetTapKind(url);
    if (!kind || !widgetTapIsNew(path, kind, Date.now())) return;
    void import('@/lib/events').then((m) => m.trackWidgetTap(kind)).catch(() => {});
  } catch {
    // Counting a tap must never stand in the way of opening it.
  }
}

export { stripResumeParam };

/**
 * Rewrite incoming native deep links before expo-router tries to match them.
 *
 * Two kinds of link arrive here. An invite — now that the app claims its own
 * https links (`expo.android.intentFilters` plus the Digital Asset Links
 * statement the web app serves at `/.well-known/assetlinks.json`) — and the
 * OAuth callback.
 *
 * The OAuth callback: Google and Apple
 * sign-in redirect to `waves://auth?code=…` — see
 * `makeRedirectUri({ scheme: 'waves', path: 'auth' })` in `lib/auth.tsx`. The
 * code exchange is already done in-process: `WebBrowser.openAuthSessionAsync`
 * hands that URL straight back to the caller, which calls
 * `exchangeCodeForSession` (a one-time code; a second delivery is worthless). So
 * by the time the OS *also* delivers the link as an app intent, it carries
 * nothing left to do — and there is no `/auth` screen, so letting the router match it
 * lands on "Unmatched Route — page could not be found" right after a successful
 * Google login. Send it to the root instead, where the session (now set)
 * decides between the tabs and the sign-in screen.
 *
 * This runs outside the app context, so it cannot read auth state — it only
 * rewrites the path. It must never throw: a crash here would take the cold
 * launch down with it, so anything unexpected passes straight through.
 *
 * @param path the incoming link. Named `path` but it is the full URL (e.g.
 *   `waves://auth#…`), not just the path portion.
 */
export function redirectSystemPath(args: { path: string; initial: boolean }): string | null {
  const target = rewriteSystemPath(args);
  // The link the router is about to open is written down too, so a splash, lock
  // or intro in front of it cannot lose it (see `lib/pendingLink`).
  if (target) void stashLink(AsyncStorage, target);
  return target;
}

function rewriteSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    // Strip any externally supplied `resume` param before any other handling.
    // The only legitimate setter is in-app (PendingInviteResume.tsx via
    // router.replace), which never goes through this function.
    path = stripResumeParam(path);

    // Firebase's phone check coming back from its reCAPTCHA page
    // (`waves://firebaseauth/link?deep_link_id=…`). The Firebase SDK reads it
    // natively; it is not a screen, and handing it to the router drew
    // "Unmatched Route" over the code field on iPhone and iPad. Ignored while
    // the app is running (null tells the router to stay put); on the unlikely
    // cold start it lands on Home rather than on nothing.
    if (
      /^[a-z][a-z0-9+.-]*:\/\/firebaseauth(\/|\?|$)/i.test(path) ||
      path.startsWith('/firebaseauth')
    ) {
      return initial ? '/' : null;
    }
    // A photo shared to Waves: Android may report the content:// stream as the
    // launch link, and iOS opens `waves://share-receipt` after the Share
    // Extension has parked the file. Neither is a screen; the share is read
    // natively and routed by SharedReceiptHandler.
    if (isShareLaunchUrl(path)) return initial ? '/' : null;
    // A friend's referral link (`https://app.wavs.co.in/r/<CODE>` or
    // `waves://r/<CODE>`): sent to the screen that remembers the code. A path
    // that is not shaped like ours is left to fall through unchanged.
    const referral = referralCodeFromUrl(path);
    if (referral !== null) return `/r/${referral}`;

    // An invite, arriving as an App Link. The token is in the fragment
    // (`https://app.wavs.co.in/join#abc`), and a fragment is not a route: left
    // alone, expo-router matches `/join` with no params and the screen asks for
    // a token that was in the person's hand the whole time. Rewritten to the
    // query form the screen already reads.
    //
    // `tokenFromScan` is the scanner's parser, and deliberately so: it knows all
    // three link shapes, it checks the host against the same constant outgoing
    // links are built from, and it refuses a link whose shapes disagree about
    // which token they name. A second parser here is how the QR and the tap
    // would come to mean two different groups.
    //
    // A non-invite https link that the OS handed over anyway falls through to
    // the rewrites below and then out unchanged.
    // The custom schemes too: on iOS `waves://join#abc` reaches the router with the fragment
    // stripped (no token), and Android hands the same URL over, so both are rewritten here.
    // (A `?token=` query already reaches the screen as a param, so it passes through untouched.)
    if (
      /^https?:\/\//i.test(path) ||
      (/^(waves|exp\+waves):\/\//i.test(path) && !/[?&]token=/.test(path))
    ) {
      const token = tokenFromScan(path);
      if (token !== null) return `/join?token=${encodeURIComponent(token)}`;
    }

    // A base is required for the custom-scheme URL to parse. `waves://auth`
    // lands `auth` in the hostname; a `waves:///auth` triple-slash form lands it
    // in the pathname instead — cover both. The base only matters when `path`
    // arrives schemeless; a full `waves://` URL parses on its own.
    const url = new URL(path, 'waves://app');
    const firstSegment = url.pathname.replace(/^\/+/, '').split('/')[0];
    if (url.hostname === 'auth' || firstSegment === 'auth') {
      return '/';
    }
    // Drive-backup consent used to redirect to `waves://oauthredirect`. It no
    // longer does — Google withdrew custom URI schemes for Android clients, so
    // that consent is now asked for by Play services with no redirect at all
    // (see `lib/cloud/nativeGoogle.ts`). The guard stays because the link can
    // still arrive: a phone carrying an older build's pending intent, or
    // anything else that has the scheme. Letting the router match it lands on
    // "Unmatched Route", so it goes to the screen the flow belonged to rather
    // than to the root. A `navigate` to a route already in the stack returns to
    // it rather than pushing a second copy.
    if (url.hostname === 'oauthredirect' || firstSegment === 'oauthredirect') {
      return '/settings/backup';
    }
    // The scan-receipt home-screen widget carries a fixed `?scan=1` — its link
    // is baked at build time and cannot mint a fresh value per tap. The capture
    // screen's consume-once guard keys off the nonce *value*, so a constant one
    // fires the scanner only on the first tap of a warm process and silently
    // drops to the plain form thereafter. Rewriting to a fresh `Date.now()`
    // here — the boundary every incoming link crosses, cold or warm — gives
    // each tap a unique nonce while still letting the guard swallow the
    // duplicate Android delivers when it returns from the native camera.
    // A tap from a widget, tile or control carries `src=widget`, kept through the
    // rewrite (that exact value only) so the draft it makes says where it came from.
    const fromWidget = url.searchParams.get('src') === 'widget' ? '&src=widget' : '';
    noteWidgetTap(path, url);
    if (
      (url.hostname === 'capture' || firstSegment === 'capture') &&
      url.searchParams.has('scan')
    ) {
      return `/capture?scan=${Date.now()}${fromWidget}`;
    }
    // The Photo tile of the home widget: `?gallery=1` opens the photo library on
    // capture. Same fresh-nonce rewrite as `scan`, for the same reason.
    if (
      (url.hostname === 'capture' || firstSegment === 'capture') &&
      url.searchParams.has('gallery')
    ) {
      return `/capture?gallery=${Date.now()}${fromWidget}`;
    }
    // A link that opens quick add with a category already chosen
    // (`?category=food`; the retired Search widget's chips sent these, and the
    // capture screen still honours the preset). Only a built-in id is
    // let through: a link from outside the app has no business naming a custom
    // tag, and an unknown id would leave the category row blank. Anything else
    // still opens quick add, just without a preset.
    if (
      (url.hostname === 'capture' || firstSegment === 'capture') &&
      url.searchParams.has('category')
    ) {
      const id = url.searchParams.get('category') ?? '';
      return (Object.values(CategoryId) as string[]).includes(id)
        ? `/capture?category=${id}${fromWidget}`
        : `/capture${fromWidget ? '?src=widget' : ''}`;
    }
    noteExternalLink(path);
    return path;
  } catch {
    return path;
  }
}
