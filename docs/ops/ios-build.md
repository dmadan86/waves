# iOS builds on GitHub Actions

`.github/workflows/ios-build.yml` builds the iOS app on a free GitHub-hosted macOS runner
(`xcode-27`, Xcode 27.2, the same Xcode as EAS's `macos-tahoe-26.6-xcode-27.2` image). It runs
`eas build --local`, which does not count against the EAS free plan's 15 cloud iOS builds a
month. Signing still uses the EAS-managed credentials, and `autoIncrement` still bumps the
remote build number. This replaces EAS cloud iOS builds for normal use.

## One-time setup

Add the repo secret `EXPO_TOKEN` (Expo access token). Optional: `OTA_PUBLIC_ENV` (same dotenv
text as `ota.yml`) and `GOOGLE_SERVICE_INFO_PLIST_B64` (only if EAS does not hand its file
secret to a local build). The workflow fails at once if `EXPO_TOKEN` is missing.

## Run it

The workflow is manual only (`workflow_dispatch`), and can only be dispatched once the file is on
the default branch.

```
gh workflow run ios-build.yml -f profile=production -f submit=false
```

The IPA is attached to the run as artifact `ios-<profile>` for 7 days. With `-f submit=true`
(production only) it is also sent to App Store Connect with `eas submit`, which is not a build
and does not use quota. After a store release, bump `app_releases` as usual.
