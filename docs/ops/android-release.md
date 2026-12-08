# Android release from GitHub Actions

`.github/workflows/android-release.yml` builds the phone and Wear AABs on a
runner (JDK 17, `expo prebuild --clean`, `gradlew :app:bundleRelease
:wear:bundleRelease`), signed with the Play upload key, then uploads them with
`scripts/play-upload.mjs` (Play Developer API edit). Manual dispatch only.

The job uses the `play-release` environment, so a reviewer must approve it
before it can read the keystore and service-account secrets. Version codes come
from `apps/mobile/app.json` (phone) and phone + 1,000,000 (Wear). Bump
`android.versionCode` first and merge it.

Release notes: the `release_notes` input, else `docs/release/play-notes-<version>.txt`
(max 500 characters). A real release fails without either.

```sh
# Dry run: builds, checks the upload-key SHA1, validates the Play edit, deletes it.
gh workflow run android-release.yml --ref main -f dry_run=true

# Real release to production (default track and status).
gh workflow run android-release.yml --ref main -f dry_run=false

# Internal track, or leave a draft for the Play Console:
gh workflow run android-release.yml --ref main -f dry_run=false -f track=internal
gh workflow run android-release.yml --ref main -f dry_run=false -f status=draft
```

Then approve the run in the Actions UI. The AABs are kept as a run artifact for
7 days. After the store shows the version, bump `app_releases` as usual.
