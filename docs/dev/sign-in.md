# Sign-in

## Signing in without a browser

Tapping Google or Apple used to send somebody out of the app: Waves asked
Supabase for an `/authorize` URL, a browser tab opened on `<project-ref>.supabase.co`,
Supabase bounced it on to the provider, and a redirect came back through
`waves://auth`. It works, and it is still the fallback — but it shows a domain
that is neither ours nor Google's on the way to somebody's own account.

The native path (`apps/mobile/src/lib/nativeIdentity.ts`) presents the sheet the
OS already has — Play services on Android, `expo-apple-authentication` on iOS —
and hands the **identity token** it issues to `signInWithIdToken`. Same
mechanism the Drive link uses (`lib/cloud/nativeGoogle.ts`), asking who you are
instead of for your files.

It applies to a **fresh sign-in only**. Supabase has no id-token form of
`linkIdentity`, so a guest upgrading in place (ADR-006, the common path here)
still goes out through the browser. So does every case the sheet cannot serve:
no Play services, no native module in the binary, Apple off iOS, the web app,
and a build with no OAuth client registered for its signature. None of those
surfaces as an error — the browser flow runs and the person signs in.

Google's client ids are the Drive ones, because they are the same ids: Google
allows one iOS client per bundle id, and identifies an Android build by its
package name and signing certificate rather than by anything in the bundle. Set
the neutral names instead if a build offers sign-in but no backup; either works.

| Variable                           | Where              | What it does                                         |
| ---------------------------------- | ------------------ | ---------------------------------------------------- |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID_WEB` | `apps/mobile/.env` | names the Cloud project; falls back to the Drive one |
| `EXPO_PUBLIC_GOOGLE_CLIENT_ID_IOS` | `apps/mobile/.env` | the iOS client and its URL scheme; same fallback     |

**What the consoles need.** Google, per signing key:

1. An **Android** OAuth client bound to `app.waves.mobile` plus that key's SHA-1
   — the debug keystore's and the release keystore's are different clients.
   Nothing reads its id; registering it is the point. Without one Play services
   refuses with `DEVELOPER_ERROR` (status 10) before Google ever sees the
   request, and Waves quietly uses the browser instead.
2. An **iOS** client bound to the bundle id, for iOS builds.
3. In Supabase → Authentication → Providers → Google, put the **Web** client id
   in _Client ID_ and list every id whose tokens should be accepted under
   **Authorized Client IDs** — the web one (the audience of an Android native
   token) and the iOS one. A token whose `aud` is not listed is rejected, which
   is the only check standing in for the nonce Google's SDK does not let us set.

Apple needs nothing new: the native iOS path already ran before this change, and
its provider config is the section below — including the client-id order, which
is load-bearing.

## Sign in with Apple

Back, and live since 2026-09-05. This section previously said it had been
removed; that was true for a while and stopped being true when the entitlement,
`expo-apple-authentication` and the native sheet came back. App Store guideline
4.8 is why it is not optional: an app offering a third-party social login must
offer an equivalent private one, and this app offers Google.

Two audiences share one Supabase provider, and **the order they are listed in is
load-bearing**:

```
app.wavs.web,app.wavs.mobile
```

GoTrue accepts every id here as a valid audience when it verifies an identity
token, but it sends only the **first** to Apple as `client_id` when it starts a
browser round trip. A bundle id is not a valid web client. Put it first and
Apple answers `invalid_request` on every Android and web sign-in while native
iOS keeps working — which looks like a platform bug rather than like one field
in the wrong order.

So: the Services ID (`app.wavs.web`) first, for the browser fallback used on
Android and web; the bundle id (`app.wavs.mobile`) second, for the iOS
id-token flow.

**The secret expires.** Apple issues no static one — what Supabase stores is an
ES256 JWT signed with the Sign in with Apple `.p8`, and six months is the
maximum lifetime Apple accepts. Apple sign-in fails on the day it lapses and
nothing else does. Regenerating it needs the `.p8`, the Key ID, the Team ID and
the Services ID; the signature must be raw R||S (`dsaEncoding: 'ieee-p1363'` in
Node), because the DER encoding Node produces by default yields a token Apple
rejects as malformed, which reads like a wrong key.

**Testing either provider without a device.** Ask the hosted project for an
authorize URL and follow it:

```bash
curl -s -o /dev/null -w '%{redirect_url}\n' \
  "https://<project-ref>.supabase.co/auth/v1/authorize?provider=apple&redirect_to=waves://auth"
```

The `Location` carries the exact `client_id` and `redirect_uri` being sent,
which is what makes a mismatch obvious. Follow it: a working client returns
Apple's full sign-in page, a rejected one a bare shell. The same probe against
`provider=google` returns a plain `Error 400: redirect_uri_mismatch` page when
the console is wrong. Both providers were broken in exactly these two ways on
2026-09-05, and this is how it was found.

