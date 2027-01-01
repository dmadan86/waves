# Over-the-air updates (self-hosted)

JavaScript-only changes reach phones without a store release. This replaces
EAS Update: same client (`expo-updates`), our own server and storage.

> **Owner rule:** OTA through GitHub Actions is only for publishing to the
> public (`production`). To let the owner check a change on their phone before
> it merges, build locally and install it over adb; see [AGENTS.md](../AGENTS.md).

## How it works

1. `apps/mobile/scripts/ota-publish.mjs` uploads an `expo export` to Cloudflare
   R2: the files under `ota/<runtime>/<folder>/`, then, per platform and
   channel, a **manifest built and signed at publish time**
   (`ota/<runtime>/<channel>/<platform>/<updateId>/manifest.json` + `manifest.sig`,
   plus `directive.sig`), and the pointer `.../latest.json` **last** (the atomic
   switch).
2. The `ota` Supabase edge function (`supabase/functions/ota`, public,
   `verify_jwt = false`) implements the expo-updates protocol. It reads the
   pointer for the device's `expo-runtime-version`, `expo-platform` and
   `expo-channel-name` and serves the stored manifest bytes **verbatim** in a
   multipart/mixed response, with the stored signature when the device sends
   `expo-expect-signature`. If the device already runs that update, or nothing is
   published, it answers `noUpdateAvailable`.
3. Asset URLs inside the manifest are `OTA_ASSET_BASE_URL/<key>`: the bucket must
   have a public custom domain (or `r2.dev` URL). Assets are public by design;
   devices verify each one against the SHA-256 in the signed manifest.
4. Signing: the app embeds `apps/mobile/certs/certificate.pem`. The private key
   (`OTA_PRIVATE_KEY`) exists only in the `publish` job of the GitHub workflow
   (and on the owner's machine for rollbacks). The edge function never holds it,
   so stolen R2 credentials, or a compromised function, cannot get code signed:
   devices reject anything not signed with that key.

**Runtime version** is a fixed label in `app.json` (`"runtimeVersion": "native-2"` since 1.3.4):
an update reaches every installed binary with the same label, whatever its
`version` or `versionCode`, so several store releases share one OTA stream.
`apps/mobile/native-fingerprint.json` records the native fingerprint that label
stands for, computed on CI (`fingerprint.config.js` ignores the version name and
code). The OTA workflow recomputes it and **refuses to publish** if native code,
a native dependency or a config plugin changed: then bump the label
(`native-2`), record the new fingerprint, and ship a store build. The
fingerprint is only ever computed on CI, because it depends on the
`node_modules` layout (this machine is isolated, CI is hoisted). The
`OTA fingerprint` workflow (`.github/workflows/ota-fingerprint.yml`) prints both
hashes and fails until they are recorded: it runs on any PR that touches
`app.json` or `native-fingerprint.json`, or by hand (`gh workflow run
ota-fingerprint.yml --ref <branch>`). The guard always fingerprints with the
`production` channel, because the channel header is part of the Expo config and
would otherwise give preview and production different hashes for the same
native code (native-1's recorded hash was the preview one). **Channel** comes from the build:
EAS profile `production` / `preview` (or `OTA_CHANNEL`); a preview build never
sees a production update. The channel header is baked into the native manifest,
so a **local** Gradle build gets `production` unless `EAS_BUILD_PROFILE=preview`
(or `OTA_CHANNEL=preview`) is exported before prebuild/gradle. The `preview`
build type (`<package>.preview`, `withSideBySideDebug` plugin) overrides the header
to `preview` itself after a fresh prebuild, so Settings > App updates shows it.

## One-time setup

1. **Bucket.** Create an R2 bucket (e.g. `waves-ota`) and attach a public custom
   domain (e.g. `https://ota.example.com`); this is `OTA_ASSET_BASE_URL`.
2. **R2 token.** Create an R2 API token with Object Read & Write on that bucket
   only.
3. **GitHub environments** (Settings > Environments): create `ota-production`
   and `ota-preview`. On `ota-production` add **required reviewers**, so every
   production publish waits for approval. Put these as **environment secrets**
   on both (so the approval gates them): `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`,
   `R2_SECRET_ACCESS_KEY`, `OTA_R2_BUCKET`, `OTA_ASSET_BASE_URL`,
   `OTA_PRIVATE_KEY` (the full PEM from `~/.waves-keys/updates/private-key.pem`).
   Optional repo secret `OTA_PUBLIC_ENV`: the `EXPO_PUBLIC_*` values the store
   build gets from the EAS environment (ad unit ids, RevenueCat keys, ...) as
   dotenv lines, so the OTA bundle is built with the same values.
4. **Signing key.** The committed certificate already pairs with that key;
   confirm with `node apps/mobile/scripts/ota-keys.mjs check`. (Only if the key
   is lost: `node apps/mobile/scripts/ota-keys.mjs generate`, which refuses to
   overwrite, then ship a new store build, because installed apps trust the old
   certificate.)
5. **Supabase function secrets** (`supabase secrets set ...`): `OTA_R2_BUCKET`,
   `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. The function only
   _reads_; use a read-only token for it if you can. **Do not set
   `OTA_PRIVATE_KEY` there.**
6. **Deploy** the function: `supabase functions deploy ota`. Do not run
   `supabase config push` (prod auth config drifts from the repo); the
   `[functions.ota] verify_jwt = false` entry is picked up by the deploy.
7. **Ship one store build** (Play / App Store). `app.json` now points
   `updates.url` at `https://ywojpnfyxxltvihqmcni.supabase.co/functions/v1/ota`
   and enables code signing. Installed builds keep asking EAS until they are
   replaced by this build, so OTA starts working only for users who install it.

## Publish

GitHub > Actions > "OTA update" > Run workflow: pick platform, channel, and a
message. The `build` job (no secrets) exports the bundles; the `publish` job
(secrets, behind the environment approval for production) signs and uploads. It
is manual only; the push trigger in `.github/workflows/ota.yml` is commented out.

Locally, from `apps/mobile` (needs the env vars listed in the script header):

```
npx expo export --platform android --platform ios --output-dir dist
node scripts/ota-publish.mjs --dry-run          # list what would upload
node scripts/ota-publish.mjs --channel production --message "fix X"
```

The script prints the update's **folder id**; keep it for rollbacks. Devices
fetch the update on next launch and apply it on the launch after (or on
"Settings > App updates > Check for updates").

## Roll back

Run on a machine that has the signing key (the workflow has no rollback input):

```
OTA_PRIVATE_KEY="$(cat ~/.waves-keys/updates/private-key.pem)" \
R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... \
OTA_R2_BUCKET=... OTA_ASSET_BASE_URL=... \
node scripts/ota-publish.mjs --rollback <folderId> --channel production
```

This signs a new manifest (fresh update id and date, old files) and then moves
`latest.json`, so devices see a newer update and move back on their next check.

## Waves Business

The Waves Business app has updates of its own. Same protocol, layout and
publisher; everything else is separate:

|                 | Waves                                                     | Waves Business                                        |
| --------------- | --------------------------------------------------------- | ----------------------------------------------------- |
| Function        | `ota`                                                     | `business-ota`                                        |
| Bucket setting  | `OTA_R2_BUCKET`, else `R2_BUCKET`                         | `BUSINESS_OTA_R2_BUCKET`, nothing else                |
| Read with       | `R2_ACCESS_KEY_ID`, shared with the other functions       | `BUSINESS_OTA_READ_ACCESS_KEY_ID`, its own, read only |
| Runtimes served | Any that is published                                     | Only those starting with `business-`                  |
| Signing key     | `~/.waves-keys/updates/private-key.pem`                   | Its own pair; the certificate is in that app          |
| Check-ins       | Recorded (`waves_record_ota_checkin`), shown in the admin | Not recorded                                          |

If one of its four settings is missing, `business-ota` answers "no update", reads
nothing and logs the name of the missing setting. For another runtime it also answers
"no update" without reading. If the bucket cannot be read, or has not answered after
5 seconds, it answers 500 and the app keeps the code it has. The app does not wait for
the answer when it starts (`fallbackToCacheTimeout: 0`).

### Setup, once

1. Create a second R2 bucket (e.g. `waves-business-ota`) with a public custom domain
   of its own.
2. Create two R2 tokens, both for that bucket only. No token of Waves changes.

   |            | Publishing key                                                       | Reading key                                                              |
   | ---------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
   | Permission | Object Read & Write                                                  | Object Read only                                                         |
   | Kept in    | GitHub environments of the Waves Business repo                       | Supabase function secrets                                                |
   | Names      | `BUSINESS_OTA_R2_ACCESS_KEY_ID`, `BUSINESS_OTA_R2_SECRET_ACCESS_KEY` | `BUSINESS_OTA_READ_ACCESS_KEY_ID`, `BUSINESS_OTA_READ_SECRET_ACCESS_KEY` |

   Do not put the publishing key in Supabase: the function never writes.
   `BUSINESS_OTA_R2_ACCOUNT_ID` and `BUSINESS_OTA_R2_BUCKET` have the same name and
   value in both places.

3. Set the four function secrets in Supabase (dashboard, or `supabase secrets set`):
   `BUSINESS_OTA_R2_ACCOUNT_ID`, `BUSINESS_OTA_R2_BUCKET`,
   `BUSINESS_OTA_READ_ACCESS_KEY_ID` and `BUSINESS_OTA_READ_SECRET_ACCESS_KEY`.
4. The signing key pair exists already: the certificate is committed in the Waves
   Business repo, the private key is on the owner's computer and in no repository. Do
   not make another one: phones refuse updates signed with a key that does not belong to
   the certificate in their build. Put the private key into the GitHub environments of
   that repo, with the publishing key, the account, the bucket and its address. That
   repo's `docs/ota.md` has the names.
5. Deploy `business-ota`, together with the other business functions or after them
   ([release steps](dev/edge-functions.md)).
6. Ship a store build of Waves Business that has updates turned on, with
   `updates.url` = `https://<project-ref>.supabase.co/functions/v1/business-ota`, a
   `runtimeVersion` that starts with `business-`, and the new certificate. Only that
   build and later ones can receive updates.

To turn it off, remove `BUSINESS_OTA_R2_BUCKET` from Supabase: phones keep the update they have and get no more.

### Try an update without Cloudflare

`scripts/business-ota-local.ts` serves a folder in place of the bucket, through the
real handler:

```
deno run --no-config --node-modules-dir=none --allow-net --allow-env --allow-read \
  scripts/business-ota-local.ts <folder> 54390
adb reverse tcp:54390 tcp:54390
```

- `<folder>` holds the files the publisher would upload (`ota/business-1/...`), made
  with `BUSINESS_OTA_ASSET_BASE_URL=http://localhost:54390`.
- The test build has `updates.url` = `http://localhost:54390/functions/v1/business-ota`,
  allows plain HTTP to `localhost`, and carries the certificate of a throwaway key.
  Never use a real signing key for this.
- Keep `--no-config`: without it Deno edits the root `package.json`.
- The server prints one line per request, so you can see the phone ask, and then fetch
  the bundle. The update runs from the next start.

## Check on a phone

Settings > App updates shows "Built-in" or "Over-the-air", the update id and
date, the channel and the runtime version.
