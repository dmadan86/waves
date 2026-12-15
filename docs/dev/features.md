# Features

## Saying the note instead of typing it

The mic beside "What was it for?" is the platform's own recogniser —
`SFSpeechRecognizer` on iOS, `SpeechRecognizer` on Android, via
`expo-speech-recognition`. On-device whenever the phone has a model for the
language, so what somebody says across a restaurant table is not sent anywhere;
where it has none, the OS falls back to the same network recogniser its own
keyboard mic uses.

Three decisions worth knowing:

- **It recognises in the language the app is showing**, and keeps the phone's
  own region when the two agree — `en-GB` stays `en-GB`, a bare `ta` becomes
  `ta-IN`. `speechLocale` in `apps/mobile/src/lib/dictation.ts`.
- **Member names are passed as `contextualStrings`.** A general model guesses at
  Indian names and gets them wrong, and the note is where they turn up.
- **Dictation adds to the field, never replaces it.** Interim results arrive in
  full each time, so the text is recomputed from what was there when the mic was
  tapped rather than appended — `mergeTranscript`, and the test that pins it.

Native module, so it needs a new dev build or store build: `npx expo prebuild`
then `eas build`. The mic does not render on web, and an existing binary will
not grow it from an over-the-air change.

That last point cost an app launch once. `requireNativeModule` throws at the
top of the module's own file, and expo-router loads every route file to build
the route tree — so on a binary that predates the module, the throw is not a
missing microphone, it is a red screen at launch naming a screen nobody had
opened. The import therefore lives in `DictateVoice.tsx` and is reached from
`DictateButton.tsx` through a `require` inside a `try`. **Any native module
added from here on wants the same treatment**, unless every binary that will
ever run the bundle is guaranteed to contain it.

## Scanning the bill instead of typing it

The camera on the add-expense screen is the platform's document scanner —
`VNDocumentCameraViewController` on iOS, ML Kit's document scanner on Android,
via `react-native-document-scanner-plugin`. It finds the page edges and
corrects the perspective, which matters more than it sounds: what follows is
OCR, and OCR reads characters without knowing which ones are on the receipt. A
flat crop of the bill is a different proposition from a photograph of a table.

Capture is one function, `captureReceipt` in `apps/mobile/src/lib/image.ts`,
used by both the add-expense screen and Split by item. It falls back to the
plain camera on a build with no scanner, so the screen asking for a receipt
never has to know which one it got.

What a scan does depends on where it was started:

- **Add expense** takes the grand total and the merchant's name, and leaves the
  splitting alone. Most bills are split some way that has nothing to do with
  what each line cost, and dropping somebody into claiming items because they
  photographed a bill would be worse than letting them type a total.
- **Split by item** fills the lines, as it always has.

A scan started on one and finished on the other is not re-taken. The parsed
receipt is handed over through the draft store — `apps/mobile/src/lib/handover.ts`
— keyed per group, consumed once, cleared immediately, and ignored after ten
minutes. A scan costs the group one of its free scans (ADR-011), so asking for
the same bill twice is a real cost; a receipt left lying in the store to
pre-fill somebody's screen days later is a real bug.

Native module, so it needs `npx expo prebuild` and a new build, and it gets the
lazy-require treatment described above — `TurboModuleRegistry.get` answers
"is it in this binary" without throwing, and the package is only required once
the answer is yes.

### Building it natively

```bash
cd apps/mobile
npx expo prebuild --platform android    # ios needs macOS; Expo refuses on Windows
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
```

Needs JDK 17, and an Android SDK with `platform-tools`, `platforms;android-36`
and `build-tools;36.0.0`. The APK lands in
`android/app/build/outputs/apk/debug/`.

Two things in this repo exist only because of pnpm, and both fail in ways that
name a file nobody here wrote:

- **`plugins/withShortNativeBuildPath.js`** moves the CMake staging directory to
  `C:\cxx\<module>` on Windows. Five dependencies compile C++, and CMake refuses
  an object path over 250 characters — pnpm's store spends 192 of them before
  the object is named. What you see is not a path error: ninja regenerates its
  manifest in a loop and dies with `manifest 'build.ninja' still dirty after 100
tries`, ten minutes in, blaming `react-native-screens`. Windows long paths do
  not help; the limit is CMake's.
- **`packageExtensions`** in `pnpm-workspace.yaml` declares
  `@expo/config-plugins` for `react-native-document-scanner-plugin`, whose
  config plugin requires it without depending on it. Always present under npm's
  flat layout; absent under pnpm's, where the build dies in
  `expo-constants:createExpoConfig`.

## Where the money went

The Spending screen (`group/[id]/insights`) draws two charts over
`waves_group_spending(group_id)` — what each category cost, and month by month,
for the whole group or for you alone. The function returns the finest grain it
can (member × category × month × currency) and the screen adds up whichever way
it is being asked; summing server-side would answer only one of the two
questions.

Three things it will not do, all of them inherited from the ledger:

- **No currency conversion.** An expense carries the rate that was used
  (ADR-003). Multiplying it out for a chart would print a rounded,
  unreproducible number next to exact ones, so each currency gets its own
  section.
- **No re-dividing.** The per-person figures are the shares the ledger stored,
  odd paisa and all.
- **No history.** Only the current version of a live expense counts, the same
  rule the balances use.

The category comes from a guess, not a menu: `guessCategory` in
`packages/core/src/category` matches whole tokens against an India-first keyword
table — auto, chai, Swiggy, Zepto, IRCTC, kirana — and the chip it picks can be
changed with one tap. Whole tokens, never substrings: `ola` is a cab company and
also the middle of "chocolate". The guess stops the moment somebody taps a chip,
and opening an old expense never re-guesses.

The charts are plain views, not victory-native. That library renders through
Skia now, which is another native module and another prebuild, to animate a list
of bars and a row of columns.

## Taking your ledger elsewhere, and bringing it back

Export is JSON (lossless) or CSV, for one group or all of them, free forever
(ADR-012). The import screen reads three things: a Splitwise CSV, and Waves's own
JSON export, through one RPC — `waves_import_ledger`, of which
`waves_import_splitwise` is now a thin wrapper.

What comes back from our own file is every balance, to the paisa, in every
currency, settlements included. What does not: ids, edit history, and settlement
allocations. None of the three changes what anybody owes, and the screen says so
in those words before the import runs. `packages/db/test/m5-import-export.test.ts`
proves the round trip against a real database rather than in the abstract.

## Backing the personal ledger up to Drive

The "Me" tab — solo expenses, income, recurring rules, loans, budgets — can be
copied to the person's **own** Google Drive, WhatsApp-style: back up now, an
Off/Daily/Weekly/Monthly schedule, Wi‑Fi-only or Wi‑Fi-and-data, a "last backup"
line, and a restore for the new phone. `apps/mobile/src/app/settings/backup.tsx`
is the screen; `apps/mobile/src/lib/backup` is the machinery and
`apps/mobile/src/lib/cloud` is the provider seam it sits on.

Three decisions worth knowing:

- **The narrowest scope Google offers.** `drive.appdata`, not `drive.file` and
  never full `drive`. The backup lives in the hidden per-application folder: the
  app cannot see, list or read anything else in the user's Drive, because the
  token was never issued for it. The file does not appear in their Drive either
  — Drive's storage settings are where they can see and delete it.

- **Two tiers, and the default asks for nothing.** The file is sealed with
  XChaCha20-Poly1305 under a 256-bit key, the same `seal`/`open` the offline
  mirror uses. What differs is where that key lives.

  **Standard**, the default: the key is minted silently and a copy is written
  into the _same hidden `appDataFolder` as the backup_, so signing into the same
  Google account on a new phone finds both and restores with no ceremony. The
  honest trade, which the screen states plainly rather than dressing up: whoever
  reaches the Google account can read the backup.

  **Extra protection**, opt-in: the key is shown once as 64 hexadecimal
  characters, lives only in this device's keystore, and is never escrowed, so
  Waves and Google are both locked out and **a lost key is a lost backup**. That
  is what the previous build made everybody do before they could have a backup
  at all, which is why it is now a choice instead of a toll-gate.

  Upgrading re-seals the blob under a key Drive does not hold and only then
  deletes the escrowed copy. There is no downgrade — the way back is to unlink
  the account and link it again. The reasoning is in the headers of
  `apps/mobile/src/lib/backup/tier.ts` and `recoveryKey.ts`.

- **A restore only adds.** Records carry client-chosen ids that are already the
  idempotency key for `personal.upsert`, so a restore re-queues what this device
  is missing and touches nothing it already has — including things it has
  deleted on purpose. Running it twice does nothing the second time.

- **Everything is per-account, on a phone that is not always one person's.** The
  keystore slots for the Drive tokens and the recovery key, the schedule and
  last-backup preferences, and the remote filename all carry the owner id, and
  signing out wipes the departing account's set (`clearBackupState`, called from
  `clearLocalPrivateData`). The Drive file itself is left alone: it is the
  user's, and outliving the app's state is the whole point of it. On Extra
  protection it is unreadable without the key the person kept; on Standard the
  key is still in their Google account, which is what makes signing in on a new
  phone enough.

Drive needs **its own OAuth clients**, which the app does not otherwise have:
sign-in goes through Supabase's hosted Google flow and holds no Google client id
of its own.

Consent is asked for by Play services, not by a browser tab. Google
[withdrew custom URI schemes](https://developers.google.com/identity/protocols/oauth2/native-app)
for Android clients — any app can claim a scheme and catch the redirect — so
there is no `waves://` redirect left to register, and no Android client id to put
in the bundle either: Android apps are identified by their package name and
signing certificate. That is also why a debug-signed build and a release-signed
build need one client each.

In the Google Cloud console, on a project with the Drive API enabled:

1. Create an **Android** OAuth client per signing key, bound to
   `app.waves.mobile` plus that key's SHA-1
   (`keytool -list -v -keystore ~/.android/debug.keystore -storepass android`
   for the debug one). Nothing references its id; registering it is the point.
2. Create an **iOS** client bound to the bundle id, if you build for iOS.
3. Add `.../auth/drive.appdata` to the consent screen.
4. Set the two ids the SDK does need:

| Variable                                 | Where              | What it does                               |
| ---------------------------------------- | ------------------ | ------------------------------------------ |
| `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID_WEB` | `apps/mobile/.env` | names the Cloud project — required on both |
| `EXPO_PUBLIC_GOOGLE_DRIVE_CLIENT_ID_IOS` | `apps/mobile/.env` | the iOS client, and its URL scheme         |

These are not secrets — none of these flows has a client secret, which is the
whole reason they are usable on a phone — but they name a Google project, so
they are read from the environment rather than committed. Both are read at
**build** time, so changing one means rebuilding the app, not restarting it.
With neither set the app builds and runs; the backup screen says the destination
is unavailable in this build rather than opening a consent page Google would
reject.

Play services keeps the grant and issues an access token about an hour long,
so there is no refresh token on the phone: a renewal asks it again, silently,
for as long as the person leaves the access granted in their Google account.

A `drive.appdata` app stays in testing until the consent screen is verified;
until then only accounts added as test users can link one.

