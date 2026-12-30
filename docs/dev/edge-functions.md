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
| `business-export-data`            | Companies only. Adds how a vendor was paid (`method`, CSV `payment_method`) and each line's site            |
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
| `business-ota`                    | Own bucket, runtimes `business-…` only, no check-ins recorded ([OTA](../ota.md#waves-business))             |
| `business-revenuecat-webhook`     | Applies company storage and company slots only; plans are answered `not_business`                           |

**Not deployed for launch:** `business-receipt-parse` and `business-voice-stream`.
The Business app has no bill scan, and it hears speech on the device, so nothing
calls them. They are left out of `edge:deploy` and of the health probe. To turn
one on, add it to both lists and remove it from `NOT_DEPLOYED` in
`supabase/functions/_shared/deployList.test.ts`.

`business-ota` reads files only. It has no database client, so it does not use
`clientsFor`.

Shared by both apps, so there is no second copy: `account-delete` (one account,
deleted once, in both schemas), `two-step-verify`, and all sign-in functions.

`business-invite-accept` has its own limit, because a crew joins from one address.
Per address and hour it allows 600 openings of links that were really issued
(also revoked or expired ones) and 30 codes nobody issued. After those 30 every
code from that address is refused until the hour is over. The database counts and
looks the code up in one step, in `business.waves_invite_attempt`. Apply the
migration before deploying the function: without it every invite answers 503.

Deleting an account also ends the person's part in every business (trigger
`business.waves_company_storage_profile_cleanup`). Employees and managers stop
being employed on that day in the business's time zone, vendors and co-owners are
marked as left, a manager's team is released and their open invites are
cancelled, pending leave is declined. The records stay, under "Former member".
No state of a business may refuse it; the only refusal is `LAST_OWNER_COMPANY`.
It is one transaction. If ending the work in one business hits a fault, that part
alone is undone, the person is still erased there, and the database log gets a
warning `account deletion: business <id> member <id>`. The place then still
counts as employed until an owner ends it by hand.

A business has no guests. Creating one or joining one with an anonymous login is refused
with `ACCOUNT_REQUIRED`, by the trigger `a_no_guests` on `business.groups` and
`business.group_members`, whichever function or table the request goes through.
`business-sync` answers the same code for every change a guest sends. People recorded
without a login (workers, clients, vendors) are not guests. Personal Waves keeps its
guests.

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
`business.waves_company_day` accepts up to 92 days back, because a change made
offline keeps the day it was made, and one day ahead. Anything else is
`INVALID_DATE`; without a day it uses the company's
(`waves_company_day_at`). An export is made now, so it
takes only a day next to the server's and falls back instead of refusing.
Repeating a command keeps the first day. Jobs, joining days and the start of a
leave type have no person to ask and use `business.groups.time_zone`, which the owner's
app has to set with `group.update`; the default is `Asia/Kolkata`.
Checks on a range of days ("not in the future", "at most 92 days back") compare
with the server's day and allow one day more, so no one's own today is refused.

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

#### Business mail

`business-notify-fanout` uses the wording, sender address and secrets of `notify-fanout`,
with three differences:

- The text and the sender's name say Waves Business. "Waves account" stays, since the
  login is shared. The address is the one in `EMAIL_FROM`.
- The button goes to `BUSINESS_EMAIL_WEB_URL`. It has no default and never falls back to
  `EMAIL_WEB_URL` or `waves://`, which both lead to personal Waves. Unset, a mail has no
  button and says to open the Waves Business app.
- With that setting the "Stop emails like this" link opens `<web address>/unsubscribe`,
  because a hosted project serves a function's HTML as plain text unless it has a custom
  domain. The page has to POST the `address` and `sig` from its own address, as a form, to
  `email-unsubscribe`. The mail client's own unsubscribe button posts to the function
  directly and needs neither the page nor the setting.

Unsubscribing puts the address on `public.email_suppressions`, which stops the mail of
**both** apps, sign-in alerts included. The app's own email switch
(`profiles.notification_prefs`) is shared too, but leaves the sign-in alerts on. Of the
kinds that may be mailed, only `group_added` is written in the business schema today:
leave, bill, task and other company notices are push only.

Later: a change that needs a database function missing from the API's schema cache
is refused, not retried, and holds back later changes of that business until the
person taps retry. `TEMPORARY` in `supabase/functions/sync/handler.ts` would have to
count `PGRST106`, `PGRST202`, `PGRST204` and `PGRST205` as temporary. Personal `sync`
runs the same code, so decide it for both. Until then the release order below avoids
it.

The production health probe skips the `business-*` functions while none of them
is deployed. From the first one that answers, every missing one in the
`edge:deploy` list is a failure, so deploy them all in one run.

### Releasing Waves Business for the first time

Do the steps in this order, on the hosted project. Do not start a step until the
check of the one before it passes. Personal Waves keeps running throughout: check
that it still syncs after every step.

The REST check used below, with the project's publishable key:

```bash
curl -s "https://<project-ref>.supabase.co/rest/v1/groups_for_me?select=id&limit=1" \
  -H "apikey: <publishable key>" -H "Accept-Profile: business"
```

| Answer                                              | Meaning                                                       |
| --------------------------------------------------- | ------------------------------------------------------------- |
| `42501`, permission denied for view `groups_for_me` | Good: the API found the view, and refuses a signed-out caller |
| `PGRST106`, invalid schema                          | `business` is not exposed yet (step 3)                        |
| `PGRST205`, could not find the table, or `PGRST002` | The API has not reloaded: repeat the `NOTIFY` and wait        |

1. **Migrate.** Take a backup first (run the `db-backup` workflow and see it finish).
   Then `pnpm db:push --dry-run`, which must list only
   `20270501090000_business_schema`, `20270502090000_business_jobs` and
   `20270503090000_business_no_guests`, then `pnpm db:push`. The first file is 0.9 MB,
   twice the largest so far, and has only been applied to local databases: apply it to a
   throwaway hosted project before production.
   - Check: `pnpm db:push --dry-run` says `Up to date.`, and
     `select count(*) from pg_tables where schemaname = 'business'` gives 54.
   - Back out: each file is one transaction, so a failure leaves nothing. After
     success, use [Removing the schema](#removing-the-schema).
2. **Reload the API's schema cache.** Run `NOTIFY pgrst, 'reload schema';` in the
   SQL editor.
   - Check: personal Waves syncs. The REST check still says `PGRST106`.
   - Back out: nothing to undo.
3. **Expose the schema.** Add `business` to **Project Settings, Data API, Exposed
   schemas**. Never before step 1: the API serves nothing, for both apps, while a
   listed schema does not exist. Row level security still decides what a person can
   read.
   - Check: personal Waves syncs.
   - Back out: remove `business` from the list.
4. **Reload again, and wait for the view.** Run the same `NOTIFY`, then the REST
   check until it answers `42501` several times in a row. Deploying earlier makes
   `business-sync` answer 500, `Could not find the table 'business.groups_for_me' in
the schema cache`.
   - Back out: as step 3.
5. **Deploy the functions.** Run the **Edge deploy** workflow from `main` with the
   thirteen `business-*` names from the `edge:deploy` list, all in one run, and no
   personal function. `business-ota` may stay without its four settings
   ([list](../ota.md#setup-once)): it then answers "no update". Do not deploy it ahead
   of the others, or the health job fails for the twelve that are missing. The personal
   ones changed only in structure and can go out with their next normal release. The
   other business functions use the secrets the project already has (`R2_*`, `CLAIM_TOKEN_SECRET`, `REVENUECAT_WEBHOOK_SECRET`). `business-market`
   stays off without `MARKET_API_URL` and `MARKET_KEY`.
   - Check: the workflow's health job passes; it calls every business function once one
     of them answers. Then sign in with a test account, create a business and sync it.
   - Back out: `supabase functions delete <name>` for all thirteen, so that the health
     probe skips them again. Once people use the app, revert on `main` and deploy
     again instead.
6. **Connect the jobs and hooks.**
   - Vault secret `functions_base_url`, and the job `waves-business-notify-fanout`
     ([how](../notify-fanout-scheduling.md#waves-business)).
   - The job `waves-business-storage-sweep` ([how](../r2-storage.md#waves-business)).
   - The RevenueCat webhook of the Business app, to `business-revenuecat-webhook`.
   - The image worker, redeployed, if it runs.
   - Check: `select jobname, active from cron.job where jobname like 'waves-business-%'`
     lists five active jobs, `cron.job_run_details` shows them succeeding, and
     RevenueCat's test event gets a 2xx answer.
   - Back out: `select cron.unschedule('<job>')`, remove the webhook, and deploy the
     previous worker.
7. **Sign-in.** In the dashboard, **Authentication, URL Configuration, Redirect URLs**,
   add `wavesbusiness://auth` and `https://business.openwaves.ai/auth/callback`, letter
   for letter. Leave the Site URL and every address already there. Then set up Google and
   Apple as in [Sign-in: Waves Business](sign-in.md#waves-business).
   - Do not use `supabase config push` for this. It sends the whole of
     `supabase/config.toml` to the live project, for both apps: every other setting that
     differs from the file is overwritten too.
   - Check: the requests in that section, then sign in with Google and Apple in a test
     build. Personal Waves still signs in with both. The website's turn is step 8.
   - Back out: remove the two addresses.
8. **Web.** Deploy `apps/business-web` (Waves Business repo) to production.
   - First look whether the `ALLOWED_ORIGINS` secret is set (`supabase secrets list` shows
     names, not values). Unset: nothing to do. Set: add the web address, such as
     `https://<web address>`, to the comma-separated list, and **keep every address already
     in it**, because setting it replaces the whole list and personal Waves uses it too.
     Without the address the functions still run, but the browser hides every answer:
     `/unsubscribe` stops the mails and then tells the person it failed.
   - Check: on the live address, sign in, create a business, add an entry, and open a
     join link signed in as a second person.
   - Then the links in mails: open `<web address>/unsubscribe` with the `address` and `sig`
     of a real mail, press the button, and see the address in `public.email_suppressions`
     (delete that row afterwards). Only when that works, run
     `supabase secrets set BUSINESS_EMAIL_WEB_URL=https://<web address>`. Setting it earlier
     puts dead links in mails; leaving it unset is safe (see [Business mail](#business-mail)).
   - Back out: promote the previous deployment in Vercel. The first release has none:
     take the domain off the project. Unset `BUSINESS_EMAIL_WEB_URL` first.
9. **Apps, last.** A phone keeps its version for months, so everything it calls has to
   be live and checked first. Send the build to internal testing and TestFlight, then
   to the stores.
   - Check: on the store-signed build, sign in, work offline, reconnect, and see the
     change on the web. Check a push, a photo and an invite link.
   - Back out: a phone cannot be moved back. Stop the release in Play Console and App
     Store Connect (a first release cannot be staged, so that means taking it off sale)
     and ship a fixed build. From here on, do not undo steps 1 to 7: fix forward.

**If `business-sync` answers 500**, no queued change is lost. The app treats it like
being offline: every change stays in the queue and is sent again after 2 seconds, then
4, up to 5 minutes. The 500 comes from the read after the writes, so some changes may
be saved already; the server knows their ids and answers `duplicate`, and nothing is
saved twice. One case needs a person: if the view is found but a database _function_ is
missing from the cache, the change is refused. It stays in the queue, marked, and holds
back later changes of that business until the person taps retry. That is why step 4
comes before step 5, and why a later migration that adds a function needs a reload and
a check before the function that calls it is deployed.

#### Removing the schema

Only before real customers use it: **this deletes every business and all its data.**
First delete the functions and remove `business` from the exposed schemas; dropping a
schema that is still exposed stops the API for personal Waves too. Tested locally: the
schema of the database is then identical to one that never had the two migrations.
Files under `business/` in R2 stay and have to be deleted there.

```sql
BEGIN;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobname) FROM cron.job WHERE jobname LIKE 'waves-business-%';
  END IF;
END $$;
DROP SCHEMA business CASCADE;
DELETE FROM public._prisma_migrations
 WHERE migration_name IN ('20270501090000_business_schema', '20270502090000_business_jobs');
COMMIT;
NOTIFY pgrst, 'reload schema';
```

Locally the exposed list is `schemas` in `supabase/config.toml`, and
`supabase/roles.sql` creates the schema on a new stack. For a local database made
before this, run `pnpm db:migrate` before restarting it.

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
