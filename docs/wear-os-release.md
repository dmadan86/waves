# Wear OS release (Waves)

Researched 2026-11-29 from the official Android docs. Re-check the dated pages before each release; Google changes these rules.

## How the watch app is built

- The Wear app is the `:wear` Gradle module, emitted by `apps/mobile/plugins/withWavesWear.js`. It is a separate AAB from the phone app.
- It uses the **same applicationId as the phone** (`app.waves.mobile`) and the **same signing key** (the upload key from `~/.gradle/gradle.properties`; debug builds use `android/app/debug.keystore`). Its Kotlin namespace stays `app.waves.wear`.
- versionCode = phone `android.versionCode` (app.json) + 1,000,000, so the two AABs never collide.
- Manifest: `uses-feature android.hardware.type.watch` (required, not optional) and `com.google.android.wearable.standalone = false`, because the watch app needs the phone to book anything.
- Target SDK 34 on purpose (see the comment in the plugin: Wear OS 5 crash for higher targets with wear-compose-navigation). Google requires 34 or higher for new apps; 34 passes.
- No native libraries, so the 64-bit rule (Wear OS apps, from 2026-09-15) is met.
- This changes the Android native fingerprint. It ships only with the next store build, never as an OTA.

## What Google requires (sources)

| Rule                                                                                                                                                                | Source (read 2026-11-29)                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Data Layer only connects the same package name AND the same signing certificate on watch and phone                                                                  | developer.android.com/training/wearables/data/overview, "Security of communications" |
| Same package name and same app signing key for the Wear and phone apps (WO-G7)                                                                                      | developer.android.com/docs/quality-guidelines/wear-app-quality                       |
| Wear APK is uploaded separately; its versionCode must be unique across all form factors; use the same Play listing as the phone                                     | developer.android.com/training/wearables/packaging                                   |
| `uses-feature android.hardware.type.watch`; do not set `required=false`                                                                                             | same page                                                                            |
| Declare `com.google.android.wearable.standalone`; `false` is still downloadable but needs the phone app. A wrongly "standalone" app is hidden on untethered watches | same page and developer.android.com/training/wearables/apps/standalone-apps          |
| New apps must target API 34+ (from 2025-08-31); 64-bit support required from 2026-09-15                                                                             | wear-app-quality page, "Requirements"                                                |
| Listing needs at least one Wear screenshot, 1:1, app UI only, no device frames or masks (WO-G5); describe main features; must pass Play policies                    | wear-app-quality page                                                                |
| Quality: font scale, 48dp touch targets, swipe to dismiss, black background, min font 12sp, fits round screens down to 192dp                                        | wear-app-quality page                                                                |
| Play Console: Test and release > Advanced settings > Form factors > Add form factor > Wear OS; needs a closed-testing release before opting in                      | developer.android.com/training/wearables/packaging                                   |

Note: the "standalone" element is described as required on the packaging page, yet the quality page says the manifest requirement was dropped in Aug 2023. We declare it anyway, as `false`.

## Owner's Play Console checklist (nothing here has been done)

1. Build both AABs locally with JDK 17 from the main checkout after merging this branch: `./gradlew :app:bundleRelease :wear:bundleRelease` in `apps/mobile/android` (run the usual `rm -rf` of the stale updates folder first; pass `--config.node-linker=hoisted` to any pnpm install). Check both are signed with `~/keys/waves-upload.jks` (`apksigner`/`keytool -printcert -jarfile`), not debug.
2. Bump `android.versionCode` in app.json for the phone as usual. The watch code follows automatically. Check Play's highest versionCode across all form factors first.
3. Play Console > app `app.waves.mobile` > Test and release > Advanced settings > Form factors > Add form factor > Wear OS. Add Wear screenshots (1:1, from the emulator with Android Studio "Play Store Compatible" screenshots, or crop the ones in `docs/qa/`).
4. Upload the wear AAB to a closed-testing track in the Wear OS form factor. Add testers. Wait for the pre-launch report.
5. Listing text: mention Wear OS and the main features (quick add, voice add, recent).
6. Advanced settings: opt in to Wear OS and accept the review policy. Review runs separately from the phone; it can reject (no Wear screenshot, round-screen layout, broken basics).
7. After approval, promote to production together with the phone release, then bump `app_releases` as usual. Do not do this before the owner is confident.
8. Also test on a real watch (Pixel Watch or similar) paired to a real phone with the Play-installed phone build: Add, Speak, Recent, and an offline add.

## Testing notes

- Pair a Wear OS emulator to a Google Play phone emulator with the Wear OS companion app (needs a Google account on the phone emulator). Without pairing, the watch app only runs standalone and reports "Phone not connected".
- Debug builds use the `.debug` suffix on both sides, so a debug phone and a debug watch pair.
