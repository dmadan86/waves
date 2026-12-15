# Getting started

```bash
pnpm install

# money engine: 927 tests across 59 files, the money ones property-based
pnpm test:core

# database: throwaway Postgres, migrations, RLS + invariant tests
pnpm db:pg:up
cp .env.example packages/db/.env      # defaults already point at the container
pnpm db:migrate
pnpm test:db
```

Requires Node 24+, pnpm 11+, and Docker.

### Screens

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

### Scheduled jobs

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

**Only one of these schedules itself.** `20260907090000_device_alert_and_weekly_digest`
registers `waves-weekly-digest` from inside the migration, and guards it on
`pg_cron` being installed so a bare CI Postgres still applies. Every other
schedule — including the five-minute `notify-fanout` call that is the delivery
path for all of the above — is a `cron.schedule` run against the project by hand,
because it needs a URL and a Vault secret that are properties of a deployment and
not of the schema. `docs/notify-fanout-scheduling.md` is the recipe, and it exists
because the fanout was once deployed with no cron behind it: a pipeline that
passes every test and delivers nothing.

### Edge functions

| Function             | What it owns                                                                   |
| -------------------- | ------------------------------------------------------------------------------ |
| `sync`               | Batch mutation replay and the change feed (TDR §4)                             |
| `expense-write`      | Recomputes every share with `@waves/core` and writes the expense atomically    |
| `invite-mint`        | Signed, expiring, revocable invite links (only a hash is stored)               |
| `invite-accept`      | Preview without an account, join, and asking to claim a ghost                  |
| `receipt-parse`      | Vision-model itemization, metered against the monthly quota                    |
| `fx-rate`            | One upstream rate, cached, never an open proxy                                 |
| `export-data`        | Lossless JSON and CSV export                                                   |
| `notify-fanout`      | Claims unsent inbox rows, pushes them via Expo and mails the few that merit it |
| `email-events`       | Resend's delivery reports, signature-checked; bounces and complaints suppress  |
| `email-unsubscribe`  | One click, no account, signed address (RFC 8058)                               |
| `otp-send`           | GoTrue's Send SMS Hook: the sign-in code, carried over WhatsApp (TDR A61)      |
| `r2-sign`            | The client's only door to object storage — presigned PUT/GET, never a key      |
| `storage-sweep`      | Reclaims R2 bytes nothing points at, and expires abandoned reservations        |
| `storage-recount`    | Re-reads an object's true size after the image worker transcoded it            |
| `account-delete`     | The half of erasure a database role cannot do — removes the `auth.users` row   |
| `contact-unlink`     | Takes a phone or email off an account — not within 7 days, never the last one  |
| `switcher-bonus`     | Once-ever free Ask questions for importing another app's history               |
| `campaign-broadcast` | Mails a campaign to its cohort, holdout excluded (TDR A21)                     |

Eighteen in all; `supabase/functions/` is the list, and the table names the ones a
reader needs to place.

`email-events`, `email-unsubscribe` and `otp-send` are the three functions that do
not verify a Supabase JWT, because none of their callers can hold one — Resend has
no account, a mail client pressing "unsubscribe" has no session, and `otp-send` is
called by GoTrue itself before anybody has signed in. All three are named in
`supabase/config.toml`; what stands in for the JWT is a signature — Svix over the
webhook body, an HMAC over the address, and standardwebhooks over the hook's exact
body bytes.

Four of them answer only to the service role rather than to any signed-in caller:
`notify-fanout`, `campaign-broadcast`, `storage-sweep` and `storage-recount`. The
rest take a rate limit before doing the expensive or revealing part of
their work. The allowances live in `supabase/functions/_shared/rateLimit.ts` and
are counted in Postgres, because Supabase discards edge isolates between
requests and a counter held in one limits nothing. `invite-accept` is the reason
the file exists: its preview answers before anybody signs in, which makes it an
oracle for guessing invite tokens, and it is the one bucket keyed on the client
address rather than on a profile.

### Running the full stack

The app talks to Supabase, so it needs the local stack rather than the bare
Postgres container above:

```bash
pnpm supabase:start                  # Postgres + Auth + PostgREST + Realtime + Edge runtime
pnpm db:migrate                      # point DIRECT_URL at the stack's db port first (54322)
pnpm edge:build                      # bundles @waves/core for the Deno runtime
pnpm edge:serve                      # serves supabase/functions locally

# apps/mobile/.env — take the values printed by `supabase start`
#   EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
#   EXPO_PUBLIC_SUPABASE_ANON_KEY=<anon key>
pnpm mobile
```

`supabase start` pulls ~10 container images the first time; on a slow or
proxied network that can take a while. To work against a hosted project
instead, point `packages/db/.env` at it and deploy the functions with
`pnpm edge:deploy`.

### Acceptance runs

These talk to a real Supabase project and are the reason M1 is called done:

```bash
ANON_KEY=... SERVICE_KEY=... node e2e/m1-acceptance.mjs   # 26 checks
ANON_KEY=... SERVICE_KEY=... node e2e/m3-invites.mjs      # 20 checks
```

