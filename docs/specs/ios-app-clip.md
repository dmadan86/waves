# iOS App Clip: join a group from an invite link

Status: **spec only** (1 Dec 2026). No app code yet. A builder agent works from this.
Ships **only with the next native store build**.

## Goal

Someone without Waves taps a group invite on an iPhone. They get an App Clip, join the
group, see what they owe, and can settle up. Then they are offered the full app.

## Decision

**A small native SwiftUI App Clip, added as a `clip` target with `@bacons/apple-targets`.
No React Native in the clip.**

| Option                                                       | Verdict    | Why                                                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------ | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SwiftUI clip via `@bacons/apple-targets` (`type: 'clip'`)    | **Chosen** | Same pattern as the four targets we already ship (all Swift, no RN). No pods, so it cannot break the main build. About 1 to 2 MB.                                                                                                                                                                                                                                       |
| React Native clip via apple-targets (`exportJs` + `pods.rb`) | Rejected   | `exportJs` embeds the **main app's whole JS bundle**, and autolinking pulls every pod (Firebase, ads, SQLite, Sentry). Shopify's RN "hello world" clip was 28 MB before hand-pruning pods and 9.1 MB after months of work. `expo-updates` must be removed from the clip by hand. The apple-targets README says clip code signing with EAS "is not fully automated yet". |
| `react-native-app-clip` / other config plugins               | Rejected   | A second plugin editing the same Xcode project as apple-targets, plus all the size problems above.                                                                                                                                                                                                                                                                      |

Size limits (Apple, uncompressed, after thinning): 10 MB on iOS 15, 15 MB on iOS 16, and
up to **100 MB on iOS 17+ only if the clip has no physical invocations**. Our invites are
shown as QR codes, and a QR is a physical invocation, so the larger limit is not open to
us. Plan for 15 MB. (The task brief said 50 MB; Apple's page now says 100 MB.)

**Expected clip size: 1 to 2 MB.** Build check fails above 5 MB.

Shared code: none in Swift. All money logic stays on the server (TDR: clients do not
compute money). The clip is a thin screen over four HTTP calls.

## What the user sees (one screen, nothing jumps)

1. **Preview.** Group emoji, name, member count. No sign-in needed yet.
2. **Sign in with Apple** button. The server refuses guest joins (`ACCOUNT_REQUIRED`), so
   a real account is required. Apple is the only sign-in in v1.
3. **"Is one of these you?"** Shown only when the group has unclaimed people. Pick a name,
   or "I'm new". This matters: a friend usually added the person as a placeholder first,
   and their debts sit on that placeholder.
4. **Balance.** "You owe ₹500 to Asha" per currency, or "You are all settled".
   If the claim needs an admin's OK, say so plainly: "Asked the group admin. Your balance
   shows once they agree." Then offer the full app.
5. **Settle.** Per payment: **Pay** (opens the payee's payment link when one exists,
   otherwise shows their handle with Copy), then **Mark as paid**. The payee confirms later,
   as today (ADR-007).
6. **Get Waves.** `SKOverlay` at the bottom after joining. Never required to finish.

Follows the calm system (not scenic). Compact. Strings in en, hi, ta, ar, like
`targets/assistant`.

## Architecture

```
Invite link ─► iOS ─► App Clip card ─► WavesClip (SwiftUI)
                                         │
   preview, join ──────────────► Supabase edge fn  invite-accept        (exists)
   sign in ────────────────────► Supabase auth     /auth/v1/token?grant_type=id_token
   balance + who to pay ───────► app.wavs.co.in    POST /api/clip/summary   (NEW)
   mark as paid ───────────────► Supabase RPC      waves_record_settlement  (exists)
   handoff hint ───────────────► App Group         group.app.wavs.mobile
```

### Invocation

Invite links today: `https://app.wavs.co.in/join#<token>` (built by `groupJoinLink` in
`apps/mobile/src/lib/webUrl.ts`). Older forms `/join/<token>` and `/join?token=` still
work. The token is in the fragment on purpose, so it never reaches server logs.

- **AASA** (`apps/web/src/app/.well-known/apple-app-site-association/route.ts`): add
  `"appclips": { "apps": ["JBAY4E524Q.app.wavs.mobile.clip"] }` beside `applinks`.
- **Associated domains**: `appclips:app.wavs.co.in` on **both** the app (`app.json`) and
  the clip target.
- **Smart App Banner + card** on the web invite pages (`/join` and `/join/[token]`):

  ```html
  <meta
    name="apple-itunes-app"
    content="app-id=6813446645, app-clip-bundle-id=app.wavs.mobile.clip, app-clip-display=card"
  />
  <meta property="og:image" content="https://app.wavs.co.in/<clip-card>.png" />
  ```

  This also covers links shared in Messages. `app-argument` is not passed to clips.

- **App Clip experiences** (App Store Connect, owner):
  - Default experience (required).
  - Advanced experience with URL `https://app.wavs.co.in/join`. Matching is by prefix, so
    it covers `/join/<token>` too. Needed for QR codes scanned with Camera.
- **With Waves installed**, the universal link wins and the full app opens. Nothing changes.
- The clip reads the URL from `NSUserActivityTypeBrowsingWeb` → `webpageURL`, and parses it
  with a Swift port of `tokenFromScan` (`apps/mobile/src/lib/inviteLink.ts`): fragment,
  then path, then query; two forms that disagree mean no token.
- **No token** (relaunch from the App Switcher, or iOS dropped it): if a joined group is
  saved, show its balance. Otherwise show "Open your invite link again" with a system
  `PasteButton`.

Where the card does **not** appear: Chrome on iOS, in-app web views (Instagram, Gmail),
Safari Private Browsing, and Messages when the sender is not in the recipient's contacts.
Those keep today's web join page.

### Scope, mapped to what exists

| Step         | Call                                                                                        | Notes                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Preview      | `POST {SUPABASE}/functions/v1/invite-accept` `{token, mode:'preview'}`                      | Anon key only. Returns `group`, `memberCount`, `claimable`. Company groups: show name, then "Get Waves" (members stay private, as on mobile).                                 |
| Sign in      | `ASAuthorizationAppleIDProvider` → `POST {SUPABASE}/auth/v1/token?grant_type=id_token`      | Same nonce rule as `appleNativeSignIn`: hashed nonce to Apple, raw nonce to Supabase.                                                                                         |
| Name         | `PUT /auth/v1/user` + `PATCH /rest/v1/profiles`                                             | Mirrors `persistDisplayName`. Apple gives the name once only. If there is none, one inline name field. Also set `signup_source: 'app_clip'` in user metadata (growth metric). |
| Join         | `invite-accept` `{token, mode:'join', claimMemberId, displayName}`                          | Handle `pending`, `alreadyMember`, `ACCOUNT_REQUIRED`, `REMOVED_FROM_GROUP`, `LEFT_GROUP`, `INVITE_INVALID`.                                                                  |
| Balance      | **NEW** `POST https://app.wavs.co.in/api/clip/summary` `{groupId}`, bearer = Supabase token | See below.                                                                                                                                                                    |
| Mark as paid | `POST {SUPABASE}/rest/v1/rpc/waves_record_settlement`                                       | Params as in `recordSettlement` (`packages/api-client/src/client.ts`). `p_client_mutation_id` = one UUID per payment, kept across retries. `p_allocations: []`.               |

**`/api/clip/summary`** (new, read-only, in `apps/web`). Runs as the caller, so RLS decides
what they see; no service key. It reuses the existing settlement-plan code:

- Move the body of the `settlement_plan` tool (`apps/agent-mcp/src/tools.ts`, about line 434) into an exported function, and call it from both the tool and this route. It
  already honours `simplify_debts`, placeholders and pending settlements.
- Build each pay link with `buildPaymentUri` from `@waves/core`
  (`packages/core/src/settlement/rails.ts`).
- Response:

  ```json
  {
    "group": { "id": "…", "name": "…", "coverEmoji": "…" },
    "me": { "memberId": "…" },
    "net": [{ "currency": "INR", "balance": "-50000" }],
    "pay": [
      {
        "toMemberId": "…",
        "toName": "Asha",
        "amount": "50000",
        "currency": "INR",
        "display": "₹500",
        "rail": "upi",
        "method": "upi",
        "handle": "asha@bank",
        "link": { "kind": "app", "uri": "upi://pay?…" }
      }
    ],
    "receive": [{ "fromName": "…", "display": "…" }],
    "pendingMine": 1
  }
  ```

  The server formats `display` and derives `method` (`coarseMethod`), so Swift does no
  money maths and no currency formatting.

### Global-first

- Currency comes from each transfer, never assumed. A group can hold several currencies.
- Rails come from the payee's saved rail and handle (`payableFor`). A link is offered only
  where `buildPaymentUri` returns one today: UPI (INR only), Cash App (USD only), PayPal
  (any currency). Everyone else gets the handle to copy. No handle: just **Mark as paid**.
- **Mark as paid** works in every country and is the primary action. UPI is one rail of
  many, never the only path.
- Open links with `UIApplication.open` and read its success flag (no `canOpenURL`, so no
  `LSApplicationQueriesSchemes`). If it fails, fall back to the handle.

### Persistence and handoff to the full app

| What                             | Where                                              | Why                                                           |
| -------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
| Supabase session (refresh token) | Clip's own keychain                                | Relaunch within the clip's lifetime without signing in again. |
| Last joined `groupId`            | Clip `UserDefaults`                                | Relaunch with no URL shows the balance.                       |
| `clipHandoff` = `{groupId, at}`  | App Group `UserDefaults` (`group.app.wavs.mobile`) | The full app reads it on first run. Not a secret.             |

The account lives on the server, so there is nothing to migrate. In the full app:
if `clipHandoff` exists and nobody is signed in, the start screen leads with **Continue
with Apple** ("to open <group>"). After sign-in and first sync, go to `/group/<id>` and
clear the hint. One tap, same account, group already there.

Not in v1 (add only if the second tap hurts conversion): passing the session through the
shared keychain (iOS 15.4+) so the full app needs no sign-in at all.

### Notifications

None in v1. `NSAppClipRequestEphemeralUserNotification` stays `false`. Ephemeral permission
lasts 8 hours after each launch, and the clip has no push token path (the app uses Expo
push). Payee confirmation and reminders are a reason to get the full app.

## Files to add or change

**Native (PR B, held until the next store build)**

| Path                                                | Change                                                                                                                                                                                                                    |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile/targets/clip/expo-target.config.js`    | New. See below.                                                                                                                                                                                                           |
| `apps/mobile/targets/clip/WavesClipApp.swift`       | `@main`, reads the invocation URL.                                                                                                                                                                                        |
| `apps/mobile/targets/clip/InviteLink.swift`         | Pure Foundation port of `tokenFromScan`.                                                                                                                                                                                  |
| `apps/mobile/targets/clip/Backend.swift`            | `URLSession` calls. Supabase URL and publishable key as constants (same values as `eas.json`).                                                                                                                            |
| `apps/mobile/targets/clip/Store.swift`              | Keychain session, `UserDefaults`, App Group hint.                                                                                                                                                                         |
| `apps/mobile/targets/clip/ClipView.swift`           | The one screen and its states.                                                                                                                                                                                            |
| `apps/mobile/targets/clip/{en,hi,ta,ar}.lproj/`     | `Localizable.strings`.                                                                                                                                                                                                    |
| `apps/mobile/targets/clip/Info.plist`               | Generated on first prebuild; commit it.                                                                                                                                                                                   |
| `apps/mobile/app.json`                              | `ios.associatedDomains` += `appclips:app.wavs.co.in`.                                                                                                                                                                     |
| `apps/mobile/src/lib/clipHandoff.ts` + start screen | Read and clear the hint. Read the App Group with `ExtensionStorage` from `@bacons/apple-targets` if it is linked into the app; if not, add one small function to `modules/waves-share` (it already opens this App Group). |
| `apps/mobile/scripts/clip-selftest.swift`           | Parser self-check, compiled with `InviteLink.swift` on macOS. Kept **outside** `targets/clip`, because every file in that folder is compiled into the clip.                                                               |
| `apps/mobile/test/clipTarget.test.ts`               | Guard test, see test plan.                                                                                                                                                                                                |

```js
// apps/mobile/targets/clip/expo-target.config.js
module.exports = {
  type: 'clip',
  name: 'WavesClip', // not `Waves`: two Waves.app products break the build (see targets/watch)
  displayName: 'Waves',
  bundleIdentifier: '.clip', // app.wavs.mobile.clip
  icon: '../../assets/images/icon.png',
  deploymentTarget: '16.0',
  exportJs: false, // apple-targets defaults this to TRUE for clips
  frameworks: ['AuthenticationServices', 'StoreKit'],
  // Must be present: apple-targets only adds parent-application-identifiers
  // when an entitlements object exists.
  entitlements: {
    'com.apple.developer.associated-domains': ['appclips:app.wavs.co.in'],
    'com.apple.security.application-groups': ['group.app.wavs.mobile'],
    'com.apple.developer.applesignin': ['Default'],
  },
};
```

**Web and server (PR A, can merge and deploy any time)**

| Path                                                               | Change                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| `apps/web/src/app/.well-known/apple-app-site-association/route.ts` | Add `appclips`.                                                                 |
| `apps/web/test/appleAppSiteAssociation.test.ts`                    | Assert `appclips.apps` equals `<team>.<bundle>.clip`.                           |
| `apps/web/src/app/join/layout.tsx`                                 | New server layout: `metadata.other['apple-itunes-app']` and `openGraph.images`. |
| `apps/web/src/app/api/clip/summary/route.ts` + test                | New route.                                                                      |
| `apps/agent-mcp/src/tools.ts` (+ a new export in `package.json`)   | Extract the settlement plan into a function. Behaviour unchanged.               |
| `apps/web/public/<clip-card>.png`                                  | Preview image for Messages (owner supplies).                                    |

## Build plan (for the builder)

1. **PR A.** AASA + test. `join/layout.tsx`. Extract the plan function (existing
   agent-mcp tests must stay green). `/api/clip/summary` + tests. Deploy web.
2. **Clip skeleton.** `expo-target.config.js` and a "hello" `WavesClipApp.swift`. Run
   `npx expo prebuild -p ios --clean --no-install` and check the project (test plan, 3).
   Do not commit `ios/`.
3. **Parser.** `InviteLink.swift` and the self-test, using the cases from the existing
   `inviteLink` tests.
4. **Backend + Store**, then **ClipView** states: loading, preview, sign-in, claim picker,
   pending, balance, settle, error or dead link, no token.
5. **Simulator run** with an invocation URL (test plan, 4). Fix layout at the smallest
   iPhone and at the largest text size.
6. **Size check** (test plan, 5).
7. **Handoff** in the full app (`clipHandoff.ts`).
8. **Guard test.** Then stop: PR B stays open, like `wear-fixes-pending`, until the owner
   starts the next store build. The new target and the `app.json` change alter the native
   fingerprint, so merging early would make `scripts/ota-publish.mjs` refuse OTAs.
9. **Device gate, before the store build is submitted** (owner + builder): on a TestFlight
   build, confirm the token in the `#fragment` reaches the clip. See risk 1.

## Test plan

**Without a device**

1. `pnpm` tests already in CI: AASA test, `/api/clip/summary` route tests (member sees own
   transfers; non-member gets nothing; simplify on and off; multi-currency; no handle;
   UPI link only for INR), agent-mcp tests unchanged.
2. Parser: `swiftc apps/mobile/targets/clip/InviteLink.swift apps/mobile/scripts/clip-selftest.swift -o <tmp>/t && <tmp>/t`.
   Cases: fragment, path, query, wrong host, `/x/join`, disagreeing forms, percent-encoded,
   empty.
3. After prebuild, in `ios/*.xcodeproj/project.pbxproj` and the generated entitlements:
   product type `application.on-demand-install-capable`; bundle id `app.wavs.mobile.clip`;
   an "Embed App Clips" copy phase on the main target; `parent-application-identifiers`
   present; `MARKETING_VERSION` equals the app's; no "Bundle React Native code" phase on
   the clip; share, watch, widgets and assistant targets still present and unchanged.
4. Simulator: `xcodebuild -scheme WavesClip -sdk iphonesimulator build` (pure Swift, no
   pods needed), install, then
   `SIMCTL_CHILD__XCAppClipURL='https://app.wavs.co.in/join#<token>' xcrun simctl launch booted app.wavs.mobile.clip`.
   Preview, claim list and errors can be exercised against a test group.
5. Size: `du -sk` on the Release `WavesClip.app`. Final number from Xcode's "App Thinning
   Size Report" on the archive. Fail above 5 MB.
6. `clipTarget.test.ts` (vitest, reads files): `exportJs: false`; bundle id and App Group
   match `app.json`; Supabase URL and key in `Backend.swift` equal `eas.json`; Swift files
   import only `SwiftUI`, `Foundation`, `UIKit`, `AuthenticationServices`, `StoreKit`,
   `CryptoKit`, `Security` (so no ads or analytics SDK can slip in).
7. After the web deploy: `curl -s https://app.wavs.co.in/.well-known/apple-app-site-association`
   shows `appclips`, with no redirect. Then Apple's copy:
   `https://app-site-association.cdn-apple.com/a/v1/app.wavs.co.in`.

**Needs a device**

- Sign in with Apple end to end (the simulator is unreliable for it), new and returning.
- TestFlight: launch the clip from the invocation URL list. Settings → Developer → Local
  Experiences for a QR code.
- Fragment survival (risk 1), from each of: TestFlight, Camera QR, Safari card, Messages.
- Pay link opens (UPI app, PayPal, Cash App). Mark as paid appears in the full app.
- `SKOverlay` shows. Install the full app, one-tap Apple sign-in, lands in the group.
- Full app installed: the same link opens the app, not the clip.
- Safari card and Messages can only be tested **after** a version with the clip is live.

## Risks

1. **The token may not reach the clip.** It lives in the URL fragment. Apple documents
   fragments as part of an invocation URL, but developers report Messages and the Safari
   banner sometimes dropping path or query parts, and nobody confirms fragments either way.
   Mitigation: the paste fallback, and the device gate in step 9. If Safari or Messages
   drop it, the owner must choose: accept the paste step, or switch iOS invites to
   `/join/<token>`, which puts the token in server logs. Do not decide this in code.
2. **Signing.** apple-targets says clip signing on EAS is not fully automated. The clip App
   ID must be an App Clip identifier with `app.wavs.mobile` as parent. The main app also
   needs `associated-appclip-app-identifiers`, which Xcode adds at archive; check with
   `codesign -d --entitlements -` on both bundles. Local builds use automatic signing.
3. **Sign in with Apple audience.** The identity token from the clip is expected to carry
   the clip's bundle id, which Supabase rejects until it is added to the Apple provider.
   Not verified here; the first device sign-in settles it.
4. **App Review.** 2.5.16(a): everything in the clip must exist in the app (it does), and
   **no advertising** in the clip (2.5.18 too). 5.1.1(v): the clip creates accounts, so link
   the existing delete-account page next to Privacy and Terms. Do not require install to
   finish the task. Sign in with Apple satisfies 4.8.
5. **Reach.** No card in Chrome, in-app browsers, Private Browsing, or from unknown senders
   in Messages. WhatsApp opens links in the default browser, so it works when that is Safari.
6. **CNG and the other targets.** A SwiftUI clip adds no pods and no plugin. The known traps
   are in the config above: `exportJs` defaults to true for clips, entitlements must be
   given, and the target must not be named `Waves`. The clip's build number must match the
   app's; EAS sets it, a local build must set it the same way it does for the watch app.
7. **Claim needs an admin.** A person who picks their placeholder may wait for approval and
   see no balance in the clip. The screen says so. This is existing policy (ADR-006).
8. **Clip lifetime.** iOS deletes an unused clip and its data. The account and membership
   are on the server, so nothing is lost.

## Owner manual steps

1. Apple Developer portal: register `app.wavs.mobile.clip` as an **App Clip** identifier
   with parent `app.wavs.mobile`. Enable Associated Domains, App Groups
   (`group.app.wavs.mobile`), Sign in with Apple (grouped with the main app).
2. EAS: `eas credentials` → iOS → create the provisioning profile for the clip target.
3. Supabase → Auth → Providers → Apple → Client IDs: add `app.wavs.mobile.clip`. Change
   that one key only (dashboard or Management API). Never `config push`.
4. Supply two images: the App Clip card header, **1800×1200, no transparency**, and the
   Messages preview image (1200×630).
5. Deploy web (PR A) to production before uploading the build, so Apple can validate the
   domain.
6. App Store Connect, on the new build: default App Clip experience (header image,
   subtitle, action "Open"); advanced experience for `https://app.wavs.co.in/join`. Check
   the build's App Clip section → View Status → domain validated.
7. TestFlight: add the invocation URL `https://app.wavs.co.in/join#<a real test token>`
   and run the device tests.
8. Decide risk 1 after the device gate.
9. Release as usual (Publish, then bump `app_releases`).

## Sources

- Apple: [Choosing the right functionality for your App Clip](https://developer.apple.com/documentation/appclip/choosing-the-right-functionality-for-your-app-clip) (size limits, unavailable frameworks, privacy limits)
- Apple: [Creating an App Clip with Xcode](https://developer.apple.com/documentation/appclip/creating-an-app-clip-with-xcode) (entitlements, size report)
- Apple: [Associating your App Clip with your website](https://developer.apple.com/documentation/appclip/associating-your-app-clip-with-your-website) (AASA, domains)
- Apple: [Supporting invocations from your website and the Messages app](https://developer.apple.com/documentation/appclip/supporting-invocations-from-your-website-and-the-messages-app) (meta tag, Messages rules)
- Apple: [Configuring the launch experience of your App Clip](https://developer.apple.com/documentation/appclip/configuring-the-launch-experience-of-your-app-clip) and [Responding to invocations](https://developer.apple.com/documentation/appclip/responding-to-invocations)
- Apple: [Encoding a URL in an App Clip Code](https://developer.apple.com/documentation/appclip/encoding-a-url-in-an-app-clip-code) (fragments in invocation URLs)
- Apple: [Sharing data between your App Clip and your full app](https://developer.apple.com/documentation/appclip/sharing-data-between-your-app-clip-and-your-full-app), [Enabling notifications in App Clips](https://developer.apple.com/documentation/appclip/enabling-notifications-in-app-clips), [Recommending your app to App Clip users](https://developer.apple.com/documentation/appclip/recommending-your-app-to-app-clip-users)
- Apple: [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) 2.5.16, 2.5.18, 4.8, 5.1.1(v)
- Apple forums: [Messages removing query parameters from the invocation URL](https://developer.apple.com/forums/thread/727632), [URL prefix matching](https://developer.apple.com/forums/thread/672280)
- `@bacons/apple-targets` 5.0.0: README and the installed source (`build/with-widget.js`, `build/target.js`, `build/configuration-list.js`)
- Shopify Engineering: [Building an App Clip with React Native](https://shopify.engineering/building-app-clip-react-native) (28 MB → 9.1 MB)
- Expo's `expo-app-clip` agent skill (AASA and meta tag checklist)
