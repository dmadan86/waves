# Edge functions

An internal reference: these are private endpoints of our own apps and may change
at any time. The public API is [documented separately](../../apps/docs/docs/api/overview.md)
and described in `apps/api/openapi.yaml`.

The code is in `supabase/functions/<name>`: `index.ts` is the entry point and
`handler.ts`, where there is one, holds the logic and its request format. The
rules for writing one are in
[`_shared/README.md`](../../supabase/functions/_shared/README.md).

## How a caller is checked

| Word in the tables | Meaning                                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| Person             | A signed-in user's session. Guests count unless the function says otherwise                                               |
| Server             | `CRON_SECRET` when it is set, otherwise the service-role key (`_shared/cronAuth.ts`)                                      |
| Signed             | No session. The function checks a signature or shared secret itself, and `supabase/config.toml` sets `verify_jwt = false` |

`CRON_SECRET` replaces the service-role key only when it has at least 32 characters.
Before setting it, change the two callers that still send the service-role key, or
they get a 401: the image worker (`infra/r2-image-worker`) and the database trigger
that starts `notify-fanout`, which reads `service_role_key` from the Vault.

Limits are per person unless noted, counted in Postgres, and set in
[`_shared/rateLimit.ts`](../../supabase/functions/_shared/rateLimit.ts). If the
counter cannot be reached, `sync` carries on and every other function refuses with
`503 RATE_LIMIT_UNAVAILABLE`.

## Ledger and groups

| Function        | Does                                                              | Caller                                   | Limit                      |
| --------------- | ----------------------------------------------------------------- | ---------------------------------------- | -------------------------- |
| `sync`          | Applies queued changes and returns what changed since the cursors | Person                                   | 120 a minute               |
| `expense-write` | Recomputes the shares and writes one expense                      | Person (web, mobile, developer API, MCP) | 60 a minute                |
| `invite-mint`   | Makes an invite link; only its hash is stored                     | Person                                   | 30 an hour                 |
| `invite-accept` | Shows an invite, joins, or claims a placeholder member            | Anyone for the preview, a person to join | 30 an hour, per IP address |
| `export-data`   | Builds the JSON or CSV export                                     | Person                                   | 10 an hour                 |
| `fx-rate`       | Finds an exchange rate for a day, from the cache first            | Person                                   | 60 a minute                |
| `telegram-bot`  | Turns messages in a Telegram group into expenses                  | Signed: Telegram's secret header         | Its own daily caps         |

## Reading things with AI

These return suggestions for the person to confirm. None of them writes to the
ledger.

| Function             | Does                                                   | Caller                               | Limit       |
| -------------------- | ------------------------------------------------------ | ------------------------------------ | ----------- |
| `receipt-parse`      | Reads a receipt into items                             | Person                               | 10 a minute |
| `import-screenshot`  | Reads expenses from a screenshot of another app        | Person, not a guest                  | 10 a minute |
| `parse-statement`    | Reads redacted bank statement pages into rows          | Person, not a guest                  | 20 a minute |
| `spending-ask`       | Answers a question about the person's own spending     | Person, not a guest                  | 10 a minute |
| `voice-agent`        | Turns a short voice clip into proposed actions         | Person                               | 10 a minute |
| `voice-stream`       | Relays live speech to the transcriber over a WebSocket | Person; it checks the session itself | 12 a minute |
| `voice-stream-token` | Retired. Always answers 410, for old app builds        | Any                                  | None        |

Most also spend a monthly allowance or credits, counted in the database.

## Files

| Function          | Does                                                                   | Caller                                        | Limit                    |
| ----------------- | ---------------------------------------------------------------------- | --------------------------------------------- | ------------------------ |
| `r2-sign`         | Checks access and hands out a short-lived upload or download URL       | Person                                        | None; storage caps apply |
| `storage-sweep`   | Deletes files nothing points at any more                               | Server                                        | None                     |
| `storage-recount` | Records a file's real size after the image worker shrinks it           | Server (`infra/r2-image-worker`)              | None                     |
| `import-report`   | Stores a file that failed to import, when its owner chooses to send it | Person; the admin console with its own secret | 5 a day                  |

## Accounts and sign-in

| Function                 | Does                                                         | Caller                             | Limit                                     |
| ------------------------ | ------------------------------------------------------------ | ---------------------------------- | ----------------------------------------- |
| `account-delete`         | Finishes deleting an account                                 | Person                             | 5 an hour                                 |
| `contact-unlink`         | Removes a phone or email from an account                     | Person                             | 10 an hour                                |
| `phone-verify`           | Turns a number Firebase verified into a session, or links it | A Firebase token; a person to link | Shares the `otp-send` limit               |
| `otp-send`               | Sends a sign-in code by WhatsApp or SMS                      | Signed: Supabase Auth hook         | 3 a day for each number (`otp_daily_cap`) |
| `auth-email-send`        | Sends the sign-in emails                                     | Signed: Supabase Auth hook         | None of its own                           |
| `two-step-trust`         | Trusts a phone for two-step business sign-in                 | Person, from the genuine app       | 10 in 10 minutes                          |
| `two-step-verify`        | Accepts a code on the web                                    | Person                             | 10 in 10 minutes                          |
| `two-step-authenticator` | Adds an authenticator app                                    | Person                             | 10 in 10 minutes                          |

The three `two-step-*` functions share one limit.

## Messages, money and releases

| Function             | Does                                                                                                   | Caller                                  | Limit       |
| -------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------- | ----------- |
| `notify-fanout`      | Sends waiting push notifications and emails                                                            | Server (insert trigger and cron)        | None        |
| `campaign-broadcast` | Emails an announcement to its audience                                                                 | Server (admin console)                  | None        |
| `email-events`       | Records deliveries, bounces and complaints                                                             | Signed: Resend webhook                  | None        |
| `email-unsubscribe`  | One-click unsubscribe                                                                                  | Signed: a signature in the link         | None        |
| `revenuecat-webhook` | Records purchases                                                                                      | Signed: shared secret                   | None        |
| `market`             | Buys materials through cnote for a business owner; off until `MARKET_API_URL` and `MARKET_KEY` are set | Person (the owner)                      | 30 a minute |
| `admob-ssv`          | Rewards a watched ad                                                                                   | Signed: Google's signature              | A daily cap |
| `switcher-bonus`     | Gives free questions once for importing from another app                                               | Person, not a guest                     | 12 an hour  |
| `ota`                | Serves over-the-air app updates ([OTA](../ota.md))                                                     | Anyone; it only reads published updates | None        |

## Waves Business

Waves Business keeps its data in the Postgres schema `business`. Each function
below runs the same handler as the personal function without the prefix, with
the same caller and limit, against that schema. The entry point chooses the
schema (`clientsFor('business')` in `_shared/auth.ts`); nothing in a request can.
The few account tables both apps share are read in `public`, from a fixed list in
[`_shared/business.ts`](../../supabase/functions/_shared/business.ts).

| Function                          | What differs from the personal one                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `business-sync`                   | Refuses personal commands with `PERSONAL_ONLY`; creates companies only                                      |
| `business-export-data`            | Companies only                                                                                              |
| `business-invite-mint`, `-accept` | Company invites only                                                                                        |
| `business-r2-sign`                | Files live under the key prefix `business/`. A profile photo can be shown, but is changed through `r2-sign` |
| `business-receipt-parse`          | Reads a photo or text; never stores a receipt                                                               |
| `business-market`                 | None                                                                                                        |
| `business-notify-fanout`          | Sends from `business.notifications`, only to phones in `business.push_tokens`                               |
| `business-storage-sweep`          | Drains `business.storage_orphans`                                                                           |
| `business-storage-recount`        | Called for keys under `business/`                                                                           |
| `business-two-step-trust`         | Its notices go to `business.notifications`                                                                  |
| `business-two-step-authenticator` | Its notices go to `business.notifications`                                                                  |
| `business-voice-stream`           | Spelling hints are the business's names, not personal groups and friends                                    |
| `business-revenuecat-webhook`     | Applies company storage and company slots only; plans are answered `not_business`                           |

**Not deployed for launch:** `business-receipt-parse` and `business-voice-stream`.
The Business app has no bill scan, and it hears speech on the device, so nothing
calls them. They are left out of `edge:deploy` and of the health probe. To turn
one on, add it to both lists and remove it from `NOT_DEPLOYED` in
`supabase/functions/_shared/deployList.test.ts`.

Shared by both apps, so there is no second copy: `account-delete` (one account,
deleted once, in both schemas), `two-step-verify`, and all sign-in functions.

The company row is read through the view `business.groups_for_me`, not
`business.groups`. It gives the default daily wage to owners, managers and
employees without a rate of their own; a vendor login, or an employee with their
own rate, gets `null`. A login may not read that column on `business.groups`, so
`select *` on the table is refused there. A new column on `business.groups` has
to be added to the grant and to the view; a test fails if it is not.

Dates people see are the person's own calendar day, never the server's (UTC),
which is a day behind until 05:30 in India and a day ahead from the evening in
New York. The app sends it as `YYYY-MM-DD`: `localDay` on `company_doc.convert`
and on `business-export-data`, and `p_local_day` when it calls
`waves_company_advance_writeoff` or `waves_company_employment_set` itself.
`business.waves_company_day` refuses a day more than one away from the server's
with `INVALID_DATE`, and uses the server's when none is sent (an export falls back
instead of refusing). Repeating a command keeps the first day. Jobs and joining
days have no person to ask and use `business.groups.time_zone`, which the owner's
app has to set with `group.update`; the default is `Asia/Kolkata`.

Phone numbers of clients, vendors, staff, documents and the business itself go
through `business.waves_company_phone`: letters and impossible lengths are refused
with `INVALID_PHONE`, and a saved number sent back unchanged is always accepted.

Push devices and mutes are **not** shared. The Business app registers its phone
with `business.waves_register_push_token` and releases it on sign-out by setting
`revoked_at` in `business.push_tokens`; the personal app does the same in
`public`. Neither sender reads the other's list, so an account notice written to
`public.notifications` (a new sign-in, for example) reaches the personal app and
email, not the Business app. Someone with only the Business app gets no push for
those; that is accepted for launch. The admin's device pages count personal phones only.

Known gap, email bounces: Resend has one webhook, `email-events`, and it records
into the personal side. A business mail that bounces still lands in the shared
`email_events` and still blocks further mail to that address, but the
`email_status` of its `business.notifications` row stays `sent`. The database
function to fix it exists (`business.waves_record_email_event`); nothing calls it
yet.

The production health probe skips the `business-*` functions while none of them
is deployed. From the first one that answers, every missing one in the
`edge:deploy` list is a failure, so deploy them all in one run.

Before the first release, on the hosted project:

1. Apply the migrations, and only then add `business` to **Project Settings,
   Data API, Exposed schemas**. In the other order the API stops answering for
   both apps, because it serves nothing while a listed schema does not exist.
   Row level security still decides what a person can read. Locally this is
   `schemas` in `supabase/config.toml`, and `supabase/roles.sql` creates the
   schema on a new stack. For a local database made before this, run
   `pnpm db:migrate` before restarting it.
2. Schedule `waves-business-notify-fanout`
   ([how](../notify-fanout-scheduling.md#waves-business)) and
   `waves-business-storage-sweep` ([how](../r2-storage.md#waves-business)).
3. Point the RevenueCat webhook of the Business app at
   `business-revenuecat-webhook`.
4. Redeploy the image worker, if it runs.

## Running and deploying

```bash
pnpm edge:build     # build _shared/core.js; needed before everything below
pnpm test:edge      # the handlers' tests, no Docker needed
pnpm edge:serve     # serve them locally, with supabase/functions/.env
```

Deploying is the maintainer's job, through the manual **Edge deploy** workflow.
Two traps:

- A stale `_shared/core.js` stops every function that imports it from starting.
  Always run `pnpm edge:build` first.
- A new function has to be added to the `edge:deploy` list in the root
  `package.json` and to the health probe's list
  (`apps/agent-mcp/scripts/health-probe.ts`); a test in `pnpm test:edge` fails
  if either is missing. If its caller has no session, it also needs
  `verify_jwt = false` in `supabase/config.toml`.
