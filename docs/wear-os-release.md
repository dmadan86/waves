# Wear OS release (Waves)

Researched 2026-11-29 from the official Android docs. Re-check the dated pages before each release; Google changes these rules.

## How the watch app is built

- The Wear app is the `:wear` Gradle module, emitted by `apps/mobile/plugins/withWavesWear.js`. It is a separate AAB from the phone app.
- It uses the **same applicationId as the phone** (`app.waves.mobile`) and the **same signing key** (the upload key from `~/.gradle/gradle.properties`; debug builds use `android/app/debug.keystore`). Its Kotlin namespace stays `app.waves.wear`.
- versionCode = phone `android.versionCode` (app.json) + 1,000,000, so the two AABs never collide. Play keeps every uploaded code, so to rebuild only the watch set `WAVES_WEAR_VERSION_CODE` (for example `1000026`) before prebuild; the phone code stays as it is.
- Manifest: `uses-feature android.hardware.type.watch` (required, not optional) and `com.google.android.wearable.standalone = false`, because the watch app needs the phone to book anything.
- Target SDK 35 (Play rejected 34 for 1.3.4). wear-compose is 1.4.1: Wear OS 5+ denies the `reduce_motion` setting to apps targeting 35+, and 1.4.0 crashed on launch with a SecurityException there; 1.4.1 catches it and falls back to "motion on". Checked 2026-11-30: on the Wear OS 5 (API 34) emulator 1.4.0 + target 35 crashes (`Settings key: <reduce_motion> is only readable to apps with targetSdkVersion lower than or equal to: 34`); 1.4.1 logs a warning and runs, on Wear OS 5 and Wear OS 6 (API 36).
- No native libraries, so the 64-bit rule (Wear OS apps, from 2026-09-15) is met.
- The plugin is in `ignorePaths` in `apps/mobile/fingerprint.config.js`, so watch-only edits do not change the phone's OTA fingerprint. The plugin also edits the phone build (the `include ':wear'` in settings.gradle and the Compose compiler classpath in the root build.gradle): if you change those parts, bump `runtimeVersion` in app.json by hand.
- Advertising ID: the watch has no ads and its manifest has no `AD_ID` permission. Play's declaration says the app uses advertising ID (the phone does), so when uploading the wear AAB choose **Release without permission** for that artifact.

## Watch UI (review basics)

- Launcher icon: the phone's `ic_launcher` / `ic_launcher_round` mipmaps, copied into the wear module at build time (Gradle `copyPhoneIcons`), so they always match the phone.
- Home and Recent use a Scaffold with TimeText and a scroll indicator, and a ScalingLazyColumn with auto-centering.
- Quick add: amount, then +1 / +10 / +100, then Add (disabled at 0), then Clear. After Add a short "Added INR 240" confirmation shows before returning Home. It fits a 192dp round screen at font scale 1.3.
- Speak shows "Voice not available on this watch" when the watch has no speech recogniser, instead of crashing.
- Checked 2026-11-30 on Wear OS 5 (API 34, 454px) and a small round Wear OS 6 (API 36, 192dp) at font scale 1.3: launch, quick add, the voice path with the recogniser disabled. No crashes.
- Screenshots (1:1, 454px, font scale 1.0): `docs/qa/watch-screens/2026-12-01/`. The Recent rows are demo data, injected through a temporary local edit because the emulator was not paired to a phone.

## What Google requires (sources)

| Rule                                                                                                                                                                                                      | Source (read 2026-11-29)                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| Data Layer only connects the same package name AND the same signing certificate on watch and phone                                                                                                        | developer.android.com/training/wearables/data/overview, "Security of communications" |
| Same package name and same app signing key for the Wear and phone apps (WO-G7)                                                                                                                            | developer.android.com/docs/quality-guidelines/wear-app-quality                       |
| Wear APK is uploaded separately; its versionCode must be unique across all form factors; use the same Play listing as the phone                                                                           | developer.android.com/training/wearables/packaging                                   |
| `uses-feature android.hardware.type.watch`; do not set `required=false`                                                                                                                                   | same page                                                                            |
| Declare `com.google.android.wearable.standalone`; `false` is still downloadable but needs the phone app. A wrongly "standalone" app is hidden on untethered watches                                       | same page and developer.android.com/training/wearables/apps/standalone-apps          |
| New apps must target API 34+ (from 2025-08-31); 64-bit support required from 2026-09-15. In practice Play Console rejected target 34 for the wear AAB on 2026-11-30 ("must target at least API level 35") | wear-app-quality page, "Requirements"; Play Console                                  |
| Listing needs at least one Wear screenshot, 1:1, app UI only, no device frames or masks (WO-G5); describe main features; must pass Play policies                                                          | wear-app-quality page                                                                |
| Quality: font scale, 48dp touch targets, swipe to dismiss, black background, min font 12sp, fits round screens down to 192dp                                                                              | wear-app-quality page                                                                |
| Play Console: Test and release > Advanced settings > Form factors > Add form factor > Wear OS; needs a closed-testing release before opting in                                                            | developer.android.com/training/wearables/packaging                                   |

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
