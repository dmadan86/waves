# Rules for agents working in this repo

These are the owner's standing rules. Every agent (Claude, Codex, Copilot or any other) follows them.

## Testing on the owner's phone: build locally, install directly

- **To let the owner check a change before it merges, build the app on this machine and install it on the phone over adb.** Do not publish a preview OTA through GitHub Actions for this.
- **GitHub Actions OTA (`ota-release.yml` / `ota.yml`) is only for publishing to the public**, the `production` channel, after the owner has approved the change.
- Android preview build: `apps/mobile/android`, `./gradlew assemblePreview` (package `app.waves.mobile.preview`, same signing key as the installed Preview app), then `adb install -r` the APK. Before `assemblePreview`, run `rm -rf app/build/generated/assets/createPreviewUpdatesResources app/build/generated/assets/react app/build/intermediates/assets/preview` (a stale asset manifest makes new images render blank, and a stale JS bundle runs old code). Before `assembleRelease`, clear `createReleaseUpdatesResources`, `react` and `intermediates/assets/release` instead. JDK 17 is required.
- Building in a git worktree: copy the untracked files the build needs from the main checkout first: `apps/mobile/.env` (without it the app freezes on launch with "EXPO_PUBLIC_SUPABASE_URL … not set"), `apps/mobile/google-services.json` and `apps/mobile/GoogleService-Info.plist`, plus the generated `apps/mobile/android` folder (rsync, excluding `build`, `.gradle` and `.cxx`). After changing `.env`, run `./gradlew :app:createBundlePreviewJsAndAssets --rerun assemblePreview`, because Gradle does not notice `.env` changes.
- Phone over Wi-Fi: `adb connect <ip>:<port>`. The port changes after a restart or Wi-Fi reconnect: find it with `adb mdns services | grep adb-tls-connect`, or ask the owner for the IP:port shown under Settings › Developer options › Wireless debugging.
- After every install: launch the app, scroll, and check `adb logcat -b crash -d` for crashes.
