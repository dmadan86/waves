# Getting started

From a clone to running tests and every app. Commands run from the repository
root, in Git Bash on Windows.

- [What you need](#what-you-need)
- [Install and test](#install-and-test)
- [Run an app](#run-an-app)
- [Environment files](#environment-files)
- [The full stack](#running-the-full-stack)
- [Build for a phone](#build-for-a-phone)
- [Windows](#windows)
- [Before you open a pull request](#before-you-open-a-pull-request)
- [Common traps](#common-traps)
- [Background: screens and scheduled jobs](#screens)

New here? Read [Layout](./layout.md) for where things live and
[Architecture](./architecture.md) for how they fit together.

## What you need

| Tool             | Version                                                        | Needed for                     |
| ---------------- | -------------------------------------------------------------- | ------------------------------ |
| Node             | 24 or newer (`.nvmrc`)                                         | Everything                     |
| pnpm             | 11, pinned in `package.json`; `corepack enable`                | Everything                     |
| Docker           | Any recent version                                             | Database tests, local Supabase |
| Supabase CLI     | Version 2                                                      | Local Supabase                 |
| JDK              | 17 exactly                                                     | Android builds                 |
| Android SDK      | See [Building it natively](./features.md#building-it-natively) | Android builds                 |
| macOS with Xcode | Current                                                        | iOS builds only                |

You need no account and no secret for the tests, or to work on `packages/core`.

## Install and test

```bash
pnpm install
pnpm edge:build        # generates the core bundle the edge functions import
pnpm test:core         # splits, balances, sync rules
```

| Command                           | Covers                                     | Needs                                                       |
| --------------------------------- | ------------------------------------------ | ----------------------------------------------------------- |
| `pnpm test:core`                  | `packages/core`                            | Nothing                                                     |
| `pnpm test:app`                   | The mobile app's logic                     | Nothing                                                     |
| `pnpm test:web`                   | The web app                                | Nothing                                                     |
| `pnpm --filter @waves/admin test` | The admin console                          | Nothing                                                     |
| `pnpm test:api`                   | `packages/api-client`                      | Nothing                                                     |
| `pnpm test:api-server`            | `apps/api`, the developer API              | Nothing                                                     |
| `pnpm test:mcp`                   | The MCP server                             | Nothing                                                     |
| `pnpm test:edge`                  | Edge functions                             | `pnpm edge:build`                                           |
| `pnpm test:db`                    | Migrations, row-level security, invariants | The Postgres container below                                |
| `pnpm --filter @waves/web e2e`    | The web app in a browser                   | `pnpm --filter @waves/web exec playwright install chromium` |
| `pnpm typecheck`, `pnpm lint`     | Everything                                 | `packages/db/.env` for the type check                       |

The database tests use a throwaway Postgres on port 54330:

```bash
pnpm db:pg:up
cp .env.example packages/db/.env      # the defaults point at the container
pnpm db:migrate
pnpm test:db
pnpm db:pg:down                       # when you are finished
```

To run one test file, add its path:
`pnpm --filter @waves/core exec vitest run test/money.test.ts`.

## Run an app

| App               | Command        | Address                        | Before the first run                                               |
| ----------------- | -------------- | ------------------------------ | ------------------------------------------------------------------ |
| Mobile            | `pnpm mobile`  | Metro on port 8081             | `apps/mobile/.env`, and a build of the app on the phone (below)    |
| Web               | `pnpm web`     | `http://localhost:3000`        | `apps/web/.env.local`; without it every page is an error           |
| Admin             | `pnpm admin`   | `http://localhost:3100`        | `apps/admin/.env.local` to sign in                                 |
| Developer API     | `pnpm api`     | `http://localhost:3200/health` | `apps/api/.env.local`; `/health` names what is missing             |
| Website           | `pnpm website` | `http://localhost:3000/en`     | Nothing                                                            |
| Help and API docs | `pnpm docs`    | `http://localhost:3000`        | Nothing                                                            |
| MCP server        | `pnpm mcp`     | stdio, no port                 | `pnpm mcp:login`; see its [README](../../apps/agent-mcp/README.md) |

Web, website and docs all want port 3000. Next.js moves to the next free port and
prints it; read the terminal.

The mobile app uses native modules, so **Expo Go cannot run it**. Install a
development build once, then use Metro for JavaScript changes.

## Environment files

Copy an example and fill it in. None of these files is committed. This page
gives names only; each example file explains its own values.

| File                      | Example                                     | Main names                                                                                                                     |
| ------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `packages/db/.env`        | `.env.example` (root)                       | `DATABASE_URL`, `DIRECT_URL`                                                                                                   |
| `apps/mobile/.env`        | The `EXPO_PUBLIC_` part of the root example | `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`; the rest are optional features                                    |
| `apps/web/.env.local`     | `apps/web/.env.example`                     | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`                                                                    |
| `apps/admin/.env.local`   | `apps/admin/.env.example`                   | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`                                          |
| `apps/api/.env.local`     | `apps/api/.env.example`                     | `WAVES_API_SUPABASE_URL`, `WAVES_API_SUPABASE_ANON_KEY`, `WAVES_API_JWT_SECRET`, `WAVES_API_TOKEN_SECRET`, `WAVES_API_WEB_URL` |
| `supabase/.env`           | `supabase/.env.example`                     | Provider secrets named in `supabase/config.toml`                                                                               |
| `supabase/functions/.env` | None                                        | Per function; the names are at the top of each `index.ts`                                                                      |

Anything that starts with `EXPO_PUBLIC_` or `NEXT_PUBLIC_` is built into the app
and visible to everybody. **Never put a service-role key or any other secret in
one.** Use your local Supabase, not somebody else's hosted project.

## Running the full stack

The apps need Supabase (sign-in, API, Realtime and functions), not just the
Postgres container:

```bash
cp supabase/.env.example supabase/.env
pnpm supabase:start          # downloads several images the first time
pnpm db:migrate              # after pointing DIRECT_URL at port 54322
pnpm edge:serve              # builds the core bundle and serves the functions
```

`supabase start` prints the local URL and keys. Put the URL and the anon key in
`apps/mobile/.env` and `apps/web/.env.local`. On a phone, `127.0.0.1` is the phone
itself: use your computer's address on the network.

Guest sign-in needs nothing more. **Email codes do**: in `supabase/config.toml` the
Auth hooks point at the maintainer's hosted functions, which refuse your local
server. In your own copy, set `enabled = false`
under `[auth.hook.send_email]` and `[auth.email.smtp]`, so that codes arrive in the
local mail inbox whose address `supabase start` prints. Do not commit that change.

Phone sign-in is more work, so use email or a guest unless you are changing it. It
needs `[auth.hook.send_sms]` pointed at your own `otp-send`, the same signing secret
in `SEND_SMS_HOOK_SECRETS` (`supabase/.env`) and `SEND_SMS_HOOK_SECRET`
(`supabase/functions/.env`), your own Twilio settings, and `FIREBASE_PROJECT_ID` for
`phone-verify`, which relies on that same hook. The comments above the hook list the
Twilio settings.

What each function does is in [Edge functions](./edge-functions.md).

## Build for a phone

For your own debug build, generate the native project and build it:

```bash
cd apps/mobile
npx expo prebuild --platform android
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

- `apps/mobile/ios` and `apps/mobile/android` are generated and not in git. Run
  `expo prebuild` again after a change to `app.config.ts`, a config plugin or a
  native dependency.
- Without `google-services.json` the Android app builds, but push does not
  register. iOS will not build without `GoogleService-Info.plist`. Both come from
  your own Firebase project: see
  [Ops](./ops-crash-push-email.md).
- Google sign-in works only for a package name and signing key registered with
  Google, so expect a debug build to fall back to the browser or fail.

For a build the maintainer will check, follow [`AGENTS.md`](../../AGENTS.md)
exactly. In short: build `assemblePreview` on your own machine, install it over
adb, open and scroll the app, and check the crash log. That file also lists what
to copy into a git worktree. **Over-the-air updates through GitHub Actions are
only for publishing to the public**, after approval ([OTA](../ota.md)).

## Windows

- Use Git Bash. Some scripts are Bash scripts, and the examples use its syntax.
- Clone to a short path such as `C:\dev\waves`. The C++ build fails on long
  paths, with errors that do not mention a path. The repository moves the CMake
  folder for you ([why](./features.md#building-it-natively)). If ninja still
  cannot make a directory, use ninja 1.12 or newer in the Android SDK's CMake
  folder.
- `pnpm test:app` has **25 known failures** on Windows, in seven files of rules
  that compare source paths written with `/`: `authedRpc`, `companyStandardGuard`,
  `eventsCore`, `openPlanning`, `personAvatarGuard`, `stakePillGuard` and
  `uiStandardGuard`. They pass on Linux and in CI. Any other failure is real.
- iOS cannot be built on Windows.
- An unquoted `>` or `=>` in a command creates an empty file with an odd name. Look
  at `git status`, stage files by name, and do not use `git add -A`.
- If `git push` hangs without a message, look for a hidden Git Credential Manager
  window.

## Before you open a pull request

```bash
pnpm format
pnpm lint
pnpm typecheck
pnpm test:core         # and the suites for what you changed
```

1. Work on a branch. Nothing is committed straight to `main`, not even one line of
   documentation.
2. Keep to one change. Fill in the template: what changed, why, how you tested it,
   and screenshots for a visible change.
3. Read the [invariants and money rules](./rules.md) before you touch money, and
   the [ADRs](../../waves-adr.md) before you touch money, sync or encryption.
4. If your branch conflicts with `main`, CI does not start and the page can still
   look green. Fix the conflict first.
5. CI must pass. [`CONTRIBUTING.md`](../../CONTRIBUTING.md) has the rest,
   including the licence.

## Common traps

| You see                                                                         | Cause and fix                                                                                                     |
| ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Edge tests or functions cannot find `_shared/core.js`, or use old rules         | It is generated. Run `pnpm edge:build` after a clone and after changing `packages/core`                           |
| `Cannot resolve environment variable: DIRECT_URL` in `pnpm typecheck`           | `packages/db` needs its file: `cp .env.example packages/db/.env`                                                  |
| `pnpm typecheck` fails in `apps/mobile` on route strings, but passes in CI      | Metro wrote route types that CI does not have. Delete `apps/mobile/.expo/types` and run it again                  |
| Web pages answer 500, naming `NEXT_PUBLIC_SUPABASE_URL`                         | `apps/web/.env.local` is missing                                                                                  |
| The phone app stops at launch, `EXPO_PUBLIC_SUPABASE_URL … not set`             | `apps/mobile/.env` was missing when it was built. Gradle does not notice a change to it; see `AGENTS.md`          |
| `AGENTS.md` files change, or a new one appears in `apps/api`                    | `next dev` writes them. Leave them out of your commit                                                             |
| Metro exits with code 134                                                       | Out of memory. Start it with `NODE_OPTIONS=--max-old-space-size=8192 pnpm mobile`                                 |
| The app dies at launch after you add a native module                            | The installed build does not have it. Rebuild, and load the module only when it is present ([how](./features.md)) |
| `the limiter runs before the daily cache is read` times out in `pnpm test:edge` | The first error loads a large module, slowly on some machines. Run it with `--testTimeout 60000`                  |
| A migration works on Supabase and fails in CI                                   | CI uses plain Postgres, with no `auth` schema or `pg_cron`. Guard anything that needs them                        |

## Screens

The front door, split (TDR A55): welcome · sign in · sign up · phone code ·
verify email · language · guest welcome. Then the five destinations — Home ·
Activity · Friends · **Me** (the private personal ledger, biometrically gated,
A56) · Account — with a raised mic between them that opens voice quick-add
(A41).

Group (expenses / balances / activity) · Expense detail with its version
history, comment thread and image audit · Add or edit expense · Split by item ·
Spending and the month drill · Settle up · Who pays whom · Pending settlements ·
Members · Member detail · Person profile across every shared group · Group
settings · Invite and its QR · Join from a link · Scan a code · Capture
(an expense with no group yet) and the captures inbox · Trip plan, places and
recap · twenty-five settings screens, of which export, import, notifications,
lock, tags, packs, archived groups, devices, image storage, backup, discovery
and blocked people are the ones most often looked for.

[TDR §9](../../waves-tdr.md) is the authoritative list and says which amendment each
screen arrived under. The notification **Inbox** was removed (#565) — the
`notifications` table stayed, because it is the delivery queue and not a screen.

## Scheduled jobs

They run under `pg_cron`, take their clock as an argument so they can be tested
without waiting a week, and are idempotent — `notifications.dedupe_key` is what
makes a retried run a no-op rather than a second buzz.

| Job                                 | What it resolves                                                                                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `waves_auto_confirm_settlements()`  | A settlement nobody answered for 7 days (ADR-007). A dispute still reopens it.                                                                                                                               |
| `waves_claim_push_notifications()`  | Hands unsent inbox rows to the fanout. An UPDATE, not a SELECT — two overlapping runs cannot both send the same reminder.                                                                                    |
| `waves_trip_nudges()`               | Twice a day during a group's dates: at breakfast about yesterday, at the end of the day about today. Skips anybody who already recorded that day, and asks in the group's timezone rather than the server's. |
| `waves_enqueue_weekly_digest()`     | Monday 03:30 UTC (09:00 Asia/Kolkata). One row per account **with activity in the last seven days**, and none for the rest (TDR A63).                                                                        |
| `waves_auto_archive_stale_groups()` | Archives a group nothing has touched in eighteen months. A tombstone it is not — archiving is reversible from Settings (TDR A35).                                                                            |
| `waves_storage_expire_pending()`    | Releases a storage reservation an upload never committed, so the free-tier cap frees itself with no R2 credential involved (TDR A44).                                                                        |

**Not every job schedules itself.** Newer migrations register their own job when
`pg_cron` is installed, and skip it on a plain Postgres. The older ones, and the
five-minute `notify-fanout` call that delivers everything above, are set up by
hand on each project, because they need a URL or a secret that belongs to that
project. [notify-fanout scheduling](../notify-fanout-scheduling.md) has the steps.
Without that job, notifications that miss the first attempt are never sent.

## Acceptance runs

These talk to a real Supabase project and are the reason M1 is called done:

```bash
ANON_KEY=... SERVICE_KEY=... node e2e/m1-acceptance.mjs   # 26 checks
ANON_KEY=... SERVICE_KEY=... node e2e/m3-invites.mjs      # 20 checks
```
