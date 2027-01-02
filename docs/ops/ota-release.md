# OTA release (all store runtimes, from GitHub)

One store build = one runtime (`native-N`). Phones on an older runtime still need main's JavaScript, but
the JS may only ship if the native side matches that store build (`ota-publish.mjs` fingerprint guard).
`ota-release.yml` does the whole job on GitHub runners: no laptop, no hand-made branches.

## Run it

Actions > "OTA release" > Run workflow, or:

```sh
# preview channel test (no approval gate, nothing reaches store apps)
gh workflow run ota-release.yml -f runtimes=native-2 -f platforms=ios -f channel=preview -f message="test"

# production: every live runtime, then approve each `ota-production` gate in GitHub
gh workflow run ota-release.yml -f runtimes=all -f platforms=all -f channel=production -f message="what changed"
```

Inputs: `runtimes` (comma list or `all`), `platforms` (`android|ios|all`), `channel` (default `preview`), `message`.

What happens, per runtime and platform (`ota-runtimes.json` lists them):

1. **prep** builds `ota/<runtime>-<platform>-from-main` = `origin/main` + that runtime's native files from its
   `ota-pin/*` tag, and force-pushes it. The current runtime has no pin and publishes `main` as is.
2. **publish** calls `ota.yml` on that branch, one at a time (`max-parallel: 1`; the `ota-publish` concurrency
   group keeps only one pending run).
3. `ota.yml` export runs the fingerprint guard, then **verify** compares this run's `fingerprint source` lines
   with the export job of the newest earlier production run for the same runtime and platform. Any difference
   fails the run before the gate; the job summary shows the diff. No earlier run = a warning, compare by hand.
4. The `ota-production` approval gate is unchanged: the owner approves each publish in GitHub.

`platforms=all` inside a single `ota.yml` run skips the source comparison (it needs one platform per run);
`ota-release.yml` always dispatches per platform.

## `ota-runtimes.json`

```json
"native-2": {
  "paths": ["apps/mobile/app.json", "apps/mobile/plugins", "apps/mobile/targets"],
  "deps": { "@sentry/react-native": "~8.36.0" },
  "platforms": { "android": { "pin": "ota-pin/native-2-android" }, "ios": { "pin": "ota-pin/native-2-ios" } }
}
```

- `paths` are synced exactly from the pin: removed from main, then restored from the pin. A path missing in the
  pin ends up deleted (that is how android drops `targets/clip`). Use directories for native code, so files main
  adds later do not leak in.
- `deps` pin native npm packages to the store build's versions in `apps/mobile/package.json`, then
  `pnpm install --lockfile-only` re-resolves the lockfile. Chosen over restoring `package.json` and
  `pnpm-lock.yaml` wholesale, because that would roll back main's JS-only dependency changes too. If a pinned
  package is dropped from the app the prep fails loudly.
- `ignoreSources` (optional, per runtime): substrings of `fingerprint source` lines the comparison ignores.
- A runtime without `pin` publishes `main` untouched.

## After a store release (new runtime native-N)

1. In the release PR, record `native-fingerprint.json` as usual. Once the store build is made from commit
   `<sha>` (a main commit that is the release):
   `git tag ota-pin/native-N <sha> && git push origin ota-pin/native-N`.
2. Move the previous runtime to a pin: add `native-(N-1)` to `ota-runtimes.json` with `pin: "ota-pin/native-(N-1)"`
   (tag the release commit of that runtime the same way), `paths` = every native path that changed since, and
   `deps` for any native package whose version changed since. Leave `native-N` with empty platform objects.
3. Preview-test the old runtime (`channel=preview`) and check the verify job and the guard before any production run.
   The guard fails if the pin is incomplete: fix `paths`/`deps` rather than editing `native-fingerprint.json`.

Pin tags are never moved. Existing: `ota-pin/native-5`, `ota-pin/native-2-android`, `ota-pin/native-2-ios`.

## Retire a runtime

When `app_releases.minimum_version` (per platform) passes the runtime's app version, nobody on it can open the
app any more: delete its entry from `ota-runtimes.json` (keep the tag). Until then it stays in `all`.

Then free its storage: Actions > "OTA cleanup" lists every runtime in R2 that is not in `ota-runtimes.json`; run it
again with `delete` ticked to remove them (waits for the `ota-production` approval). This cannot be undone.

Retired 2027-01-02, when the minimum became 1.5.0 on both stores: everything before `native-8`.

## Known limits

- The first run of a runtime has no baseline for the source comparison (it warns).
- The prep job pushes branches with `GITHUB_TOKEN` (`contents: write`). If GitHub refuses (workflow files), use a
  token with the `workflow` scope.
- Production OTA is still the owner's call: every production publish waits for approval.
