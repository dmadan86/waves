# Watch companions QA, 2026-11-26

Screens: docs/qa/watch-screens/. Scratch logs: /private/tmp/claude-502/-Users-in45889244-madan-baaki/d893deb9-6c4c-4479-a487-7b29bf4f9176/scratchpad/qa-watch/

## Phase 1: automated tests

`cd apps/mobile && ./node_modules/.bin/vitest run --config vitest.watch.config.ts` -> 7 files, 80 tests, all PASS (3 s).
Covers: phone bridge (buildRecentItems, quickAdd/voiceAdd/requestRecent handling, payer-explicit rejection), native module wrapper, send-failure cache reset, voice clip parse/process, voice expense parsing, blocked states, and the Wear plugin text output (wearPlugin.test.ts, 6 tests: settings include, gradle/classpath edits).
Does NOT cover: any Swift or Kotlin runtime behaviour, WatchConnectivity/Data Layer delivery, zero-decimal currencies on the wrist.

Features supported by code:

- watchOS: Home (Speak / Quick add / Recent), crown amount entry (whole units, x100), voice clip record + transferFile + status (sending/queued/added/review/failed), Type instead (TextFieldLink), recent list, "last expense didn't reach your phone" warning, ack/settings/voiceResult handling. No categories or destination choice (everything lands as an unassigned capture on the phone).
- Wear OS: Home (Speak via system RecognizerIntent / Add / Recent), stepper amount, recent list, settings (currency) from phone. No ack handling, no failure feedback, no clip recording.
- Phone: all intents become normal captures (unassigned, review later); payer-explicit voice is refused.

## Phase 2: watchOS (Xcode 27.2, iPhone 17 Pro iOS 26.5 + Watch Series 11 46mm watchOS 26.5, paired)

Build:

- Command given (`-sdk iphonesimulator`) FAILS: `/targets/watch/Assets.xcassets: error: The stickers icon set, app icon set, or icon stack named "AppIcon" did not have any applicable content.` Cause: `-sdk iphonesimulator` forces the watchOS target to build with the iPhone SDK (actool ran with `--platform iphonesimulator --target-device iphone`). Drop `-sdk`.
- Corrected command (no `-sdk`, Release, CODE_SIGNING_ALLOWED=NO) compiled for ~15 min and then died with `No space left on device` (disk 100% full; 1.7 GB free). NOT a code failure. Not re-run (needs ~12 GB free).
- Used the existing 2026-11-25 Release simulator build in apps/mobile/ios/build/Build/Products (Waves.app with Watch/WavesWatchApp.app embedded, plus Release-watchsimulator/WavesWatchApp.app). Watch sources unchanged since Nov 16 and bridge.tsx since Nov 5, so it is representative; JS bundle is of 25 Nov though.
- ios/ already had the watch target; no prebuild run, no backup needed. No pod install.

Install: both installed with simctl (watch app app.wavs.mobile.watch, companion app.wavs.mobile). Pair state: active, connected. No crash logs for either process.

Tap driving: NOT possible. maestro (2.11) hangs on simulator driver setup and has no watchOS support; idb not installed; osascript cannot see Simulator (no accessibility). So watch flows below are render-only.

| Feature                                        | Result             | Note                                                                                                    |
| ---------------------------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------- |
| Watch app installs and launches (46mm)         | Pass               | Home shows Speak / Quick add / Recent, no crash                                                         |
| Launch on 42mm (Series 11)                     | Pass               | all 3 rows visible                                                                                      |
| Launch on Ultra 3 49mm                         | Pass (launch only) | screenshot taken, not reviewed in detail                                                                |
| Quick add (crown amounts, send)                | Blocked            | no tap/crown input                                                                                      |
| Categories / destination                       | N/A                | not in watch UI by design                                                                               |
| Voice add + mic permission prompt              | Blocked            | no taps; sim audio unreliable                                                                           |
| Type instead                                   | Blocked            | no taps                                                                                                 |
| Recent list with data                          | Blocked            | phone is signed out (email/phone/Apple/Google login, no code access)                                    |
| Phone unreachable / offline warning            | Blocked            | needs taps                                                                                              |
| Phone receives quick-add, review/privacy rules | Blocked            | needs sign-in and taps; code review: lands as unassigned capture via useCreateCapture, idempotent by id |
| Dynamic Type                                   | Blocked            | `simctl ui content_size` -> "Runtime does not support dynamic text"                                     |
| Dark / light mode                              | Blocked            | `simctl ui appearance` unsupported on watch sim (watch is always dark)                                  |
| Crash log check                                | Pass               | log show: no crash/fault for WavesWatchApp                                                              |

## Phase 3: Wear OS (Wear OS 5 API 34 arm64, AVD wear34, wearos_large_round, port 5562)

Setup: no cmdline-tools existed. Downloaded commandlinetools-mac-11076708 (works through Zscaler), copied to ~/Library/Android/sdk/cmdline-tools/latest, installed `system-images;android-34;android-wear;arm64-v8a`.
Build: `:wear:assembleDebug` BUILD SUCCESSFUL in 2m51s, no errors, no Kotlin warnings. The "UNVERIFIED" header can be updated: it compiles with the current Kotlin/AGP/Compose matrix.
Install + launch on emulator-5562: OK. One unrelated emulator HAL crash (sensors multihal) at boot in `logcat -b crash`; app itself did not crash.

| Feature                                  | Result         | Note                                                                                           |
| ---------------------------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| Launch / Home                            | Pass           | Waves, Speak, Add, Recent chips                                                                |
| Add stepper                              | Pass with bug  | works, but steps by 10 (bug W2)                                                                |
| Add -> send                              | Fail           | no feedback, silent loss with no phone (bug W1)                                                |
| Recent (phone unreachable)               | Pass with note | "Nothing yet", indistinguishable from empty (W3)                                               |
| Speak                                    | Pass (partial) | launches system recognizer; sim had no connection ("Oh no! connection issue") so no transcript |
| Phone pairing / real relay               | Needs device   | requires Wear companion app on a Play-image phone emulator                                     |
| Small round / square screens, font scale | Not tested     | only large round                                                                               |
| Dark mode                                | N/A            | Wear is dark-only                                                                              |

## Bugs

- W1 (P0, money/data) Wear quick-add and voice-add are lost silently. `WearRelay.send` swallows every exception and sends to `connectedNodes` only; with no connected node (watch off the phone) the loop does nothing, the UI pops back, no error, no queue, no ack handling. watchOS has `lastSendFailed` plus transferUserInfo queueing; Wear has neither. Steps: emulator with no phone > Add > + > Add. Expected: warning or queued delivery. Actual: Home with no message (screens/wear-after-add.png).
- W2 (P1) Wear stepper `valueProgression = 0..100000 step 10`, so amounts are only multiples of 10 (3 taps = USD 30, screens/wear-add3.png). Cannot enter 5 or 45.
- X1 (P0 money, static finding, not runtime verified) Both watches convert the whole-unit amount with x100 regardless of currency (watchOS `Int(amount*100)`, Wear `amount*100`), and the phone books `BigInt(amountMinor)` as given. For zero-decimal default currencies (JPY, KRW; core knows JPY has none, packages/core sms/parse.ts) a wrist "500" books as 50,000. Check relay/phone for currency exponent before shipping to such users.
- W3 (P2) Wear Recent shows "Nothing yet" when the phone is unreachable; no offline state (screens/wear-recent.png).
- I1 (P1 tooling/docs) The documented simulator build command with `-sdk iphonesimulator` cannot build this project (see above). Use destination only.
- I2 (P2 tooling) Untracked stray `targets/watch/Assets.xcassets/AppIcon.appiconset/App-Icon-1024x1024@1x.png` gives actool warning "unassigned child"; harmless but leftover from a prebuild.
- Env: machine disk was 100% full (1.7 GB free) during the iOS build; had to delete my derived data. Free ~15 GB before rerunning.

## How to rerun

```
# unit tests
cd apps/mobile && ./node_modules/.bin/vitest run --config vitest.watch.config.ts

# Wear OS
export JAVA_HOME=$(find ~/.gradle/jdks/eclipse_adoptium-17-aarch64-os_x.2 -maxdepth 3 -name Home -type d) ANDROID_HOME=~/Library/Android/sdk
(cd apps/mobile/android && ./gradlew :wear:assembleDebug)
$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager create avd -n wear34 -k "system-images;android-34;android-wear;arm64-v8a" -d wearos_large_round
$ANDROID_HOME/emulator/emulator -avd wear34 -port 5562 -no-snapshot-save -no-audio &
adb -s emulator-5562 install -r apps/mobile/android/wear/build/outputs/apk/debug/wear-debug.apk
adb -s emulator-5562 shell am start -n app.waves.wear/.MainActivity   # wait ~1 min after boot_completed; taps via adb shell input tap

# watchOS (needs ~15 GB free). Use -destination ONLY. Never pass -sdk iphonesimulator: it forces the
# embedded watch target onto the iPhone SDK and the AppIcon actool step fails (I1).
P=$(xcrun simctl create QA-iPhone com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro com.apple.CoreSimulator.SimRuntime.iOS-26-5)
W=$(xcrun simctl create QA-Watch com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Series-11-46mm com.apple.CoreSimulator.SimRuntime.watchOS-26-5)
xcrun simctl pair $W $P; xcrun simctl boot $P; xcrun simctl boot $W
cd apps/mobile/ios && xcodebuild -workspace Waves.xcworkspace -scheme Waves -configuration Release -destination "platform=iOS Simulator,id=$P" -derivedDataPath <dd> CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO CODE_SIGNING_ALLOWED=YES build
# Ad-hoc signing, NOT CODE_SIGNING_ALLOWED=NO: an unsigned sim app has no keychain entitlement
# (KeyChainException) and renders blank, so nobody can sign in (I3). Do not hand-sign with codesign.
# Zscaler: sim needs the root CA or every Supabase call fails -9802: xcrun simctl keychain $P add-root-cert <Tesco Root CA pem>
xcrun simctl install $P <dd>/Build/Products/Release-iphonesimulator/Waves.app
xcrun simctl install $W <dd>/Build/Products/Release-watchsimulator/WavesWatchApp.app
xcrun simctl launch $W app.wavs.mobile.watch; xcrun simctl io $W screenshot out.png
```

Gap to close for a real watch test: a way to tap watchOS (none found) and a signed-in test user on the phone sim.

## Fixes (branch fix/watch-qa)

- X1: watches now send `amount` (whole units as dialled, no scaling). The phone's relay decoder (`parseWatchToPhone`, @waves/core) multiplies by the currency exponent (INR x100, JPY x1, KWD x1000). An already-installed watch still sends `amountMinor` (= units x 100); the decoder rescales it for non-2-decimal currencies, unchanged for INR. Failing-first tests: apps/mobile/test/watchBridge.test.ts, packages/core/test/watchRelay.test.ts.
- W1: Wear quick-add/voice-add are written to disk (SharedPreferences) before sending, resent when the phone speaks / app opens (phone dedupes by intent id), Home shows "Phone not connected. Saved here, will send when it is." and a refused ack shows "Your phone couldn't add that". watchOS already queued via transferUserInfo and the phone acks only after the capture is queued; added a visible warning for a refused ack (`ack ok:false`), which was previously ignored. Needs device/emulator verification.
- W2: Wear stepper step 1 plus +10 / +100 buttons. Device verification.
- W3: Wear Recent says "Phone not connected" when the last probe found no phone. Device verification.
- I2: Contents.json only references App-Icon-1024x1024.png; the stray @1x file is untracked in the owner's checkout and left alone (delete it locally to silence the warning).
- I1: rerun section above uses -destination only.

## Device retest 2026-11-28

Screens: docs/qa/watch-screens/2026-11-28/. Build: main at 59e5cfe5b. Not tested: branch feat/watch-offline.

Setup that worked (reusable):

- watchOS tap driving: idb 1.7.7 installs (`PIP_INDEX_URL=https://pypi.org/simple pipx install --python python3.12 fb-idb`) and reads the AX tree, but HID taps fail (companion hardcodes the pre-Xcode-27 SimulatorKit path). osascript/DeviceHub blocked (no assistive access). What works: an XCUITest bundle (xcodegen, `platform: watchOS`, `bundle.ui-testing`, `XCUIApplication(bundleIdentifier: "app.wavs.mobile.watch")`) run with `xcodebuild test -destination platform=watchOS Simulator,id=<watch>`. `XCUIDevice.shared.rotateDigitalCrown(delta:velocity:)` drives the crown (about 7 units per full rotation, so 500 takes ~70 rotations). Same trick (iOS bundle) drives the phone. Attachments exported with `xcresulttool export attachments`. No project changes needed (project lives in the scratchpad).
- Phone sim build needs `CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO CODE_SIGNING_ALLOWED=YES`. With `CODE_SIGNING_ALLOWED=NO` the app has no keychain entitlement (`KeyChainException: A required entitlement isn't present`) and renders a blank screen, so nobody can sign in. Hand-signing with codesign broke launch; let xcodebuild sign.
- Zscaler: sim does not trust the Tesco Root CA, every Supabase call fails with -9802 ("Check your connection"). Fix: `xcrun simctl keychain <sim> add-root-cert <Tesco Root CA pem exported from the macOS keychain>`.
- Sign-in: test account 4, email code (newest Waves email only). Wear OS pairing: NOT possible. Available phone AVDs qa33/qa33b are `google_apis` (no Play Store); I made qa35p from `google_apis_playstore`, but the Wear OS companion app needs a Google account sign-in in Play to install, which I do not have. Wear was tested standalone.
- IMPORTANT: main does not contain the Wear fixes. #1889 (84281aa6c, "Unblock Android OTA") restored withWavesWear.js to its native-1 content; the Wear half of #1885 is parked on origin/wear-fixes-pending. So Wear W1/W2/W3 below are tested as shipped on main. The watchOS and phone (core relay) fixes from #1885 are on main.

### Apple Watch (watchOS 26.5, Series 11 46mm, paired to iPhone 17 Pro iOS 26.5, signed-in test account)

| Feature                                         | Result               | Note                                                                                                                                                                                                                                                                     |
| ----------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Launch / Home (Speak, Quick add, Recent)        | Pass                 | 46mm, no crash. 42mm and Ultra 3 launch seen on 2026-11-26 only (not re-run)                                                                                                                                                                                             |
| Quick add 5 / 45 / 1234                         | Partial              | 45, 459 (target 500), 7 all dial and send. 5 and 1234 not run. Crown is the only input (Add stays disabled at 0) and is slow (~7 units per rotation)                                                                                                                     |
| Add arrives on phone as capture, amount correct | Pass                 | Review shows "Saved for later, Which group?" with $45 and $459 (whole units, not x100). Captures are unassigned as designed                                                                                                                                              |
| Currency of the capture                         | FAIL                 | Phone default is INR (Account: India, INR). Both watch adds booked in USD ($45, $459). See X2                                                                                                                                                                            |
| X1 JPY 500 -> 500 yen, KWD 500 -> 0.500         | Blocked              | Could not change the phone default currency: the Choose currency sheet's search field never got keyboard focus under XCUITest, and X2 means the watch would not send JPY/KWD anyway. Covered only by unit tests (watchRelay.test.ts). Re-run by hand                     |
| Voice (Speak): mic prompt, recording, status    | Pass (watch side)    | Prompt text correct; recorder 0:03 .. 0:19; Stop -> Sending... -> "Queued, Will add when your phone..." (screens w-speak3-*). Denied mic -> "Microphone Off. Allow the microphone for Waves in the Watch app's settings, or type instead." Pass                          |
| Voice clip arrives and is added on phone        | Fail / not confirmed | Review count unchanged after clip (stayed "queued"); sim audio is silent so a transcript is unlikely; not diagnosed                                                                                                                                                      |
| Type instead                                    | Partial              | Screen renders (Type, placeholder, Send disabled). Text entry into the system input sheet not driven                                                                                                                                                                     |
| Recent list with data                           | Blocked              | Shows "Nothing yet". Test account has only unassigned captures and no expenses, and I did not create one. Round trip unverified                                                                                                                                          |
| Phone unreachable then reconnect, no duplicate  | Pass                 | Phone sim shut down, watch add 7 (no warning shown, by design: transferUserInfo queues). Phone booted: Review shows exactly 3 items (45, 459, 7), no duplicate                                                                                                           |
| Refused ack ("couldn't add")                    | Blocked              | needs a phone-side refusal; none triggered                                                                                                                                                                                                                               |
| Crash logs                                      | Pass                 | No WavesWatchApp crash. Waves (phone) and Carousel (watch SpringBoard) each logged a SIGSEGV on thread `XCTAutomationSession initWithAccessibilityFramework`, i.e. the UI-test accessibility snapshot, not app code (ips copies in the screens dir). Not counted as bugs |

### Wear OS (Wear OS 5 API 34, wear34 on 5562, standalone, no paired phone)

| Feature                                                                 | Result                          | Note                                                                                         |
| ----------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------- |
| Launch / Home                                                           | Pass                            | Waves / Speak / Add / Recent; no crash in `logcat -b crash`                                  |
| Stepper amount                                                          | FAIL (W2 still present on main) | 2 taps = USD 20; cannot enter 5 / 45 / 1234                                                  |
| Add -> phone not connected message "Phone not connected. Saved here..." | FAIL (W1 still present on main) | After Add the app pops to Home with no message, nothing queued (wear-after-add-no-phone.png) |
| Recent with phone away                                                  | FAIL (W3 still present on main) | "Nothing yet" (wear-recent-no-phone.png)                                                     |
| Reconnect delivered exactly once; refused ack text                      | Blocked                         | no pairing, and the code is not on main                                                      |
| Speak                                                                   | Pass (partial)                  | system recognizer opens; offline-error screen in sim, no transcript                          |
| Currency / X1 on Wear                                                   | Blocked                         | needs phone pairing                                                                          |

### Bugs

- X2 (P0, money) Watch books in USD when the phone default is not USD. `WatchRelay.currency` starts as "USD" and only changes on a `settings` message; the phone sends it once (transferUserInfo) when its bridge mounts. In this run it never reached the watch, so INR user's adds were saved as $45 / $459. Repro: sign in on phone (INR), open watch app, Quick add 45 -> Review shows $45. Fix idea: watch should not default to a currency, phone should resend settings on watch launch/requestRecent, or phone should book watch adds in its own default currency when the watch has not confirmed settings. Screens: w-qa45-*, p-review-after-tap.png, p-r2-after-tap.png.
- W1 / W2 / W3 (P0 / P1 / P2) Wear fixes are not on main (reverted by #1889, kept on wear-fixes-pending). Rebase and re-verify before shipping Wear. Screens: wear-add-2taps.png, wear-after-add-no-phone.png, wear-recent-no-phone.png.
- V1 (P1) Voice clip from the watch stays "Queued" and no capture appears on the phone within ~10 minutes (sim, phone app foreground then relaunched). Silent sim audio may explain a rejected transcript, but the watch never moved to added/review/failed. Needs a real device check.
- Q1 (P2, UX/tooling) watchOS Quick add is crown-only; there is no tap/steps fallback and 500 needs ~70 crown rotations in the simulator. Fine on hardware, but note for accessibility (VoiceOver users cannot dial).
- I3 (P2 tooling) `CODE_SIGNING_ALLOWED=NO` simulator builds (the documented rerun command) give a phone app with no keychain entitlement (blank screen, no sign-in). Add the ad-hoc signing flags above to the "How to rerun" block.
- I4 (P3 observation) Settings > Plans screen has a large blank band above the title on iPhone 17 Pro (p-set screens not kept).
  Cleanup: derived data, scratch AVD qa35p deleted; QA sims and wear34 shut down. Installed on the Mac: fb-idb (pipx), xcodegen (brew).
