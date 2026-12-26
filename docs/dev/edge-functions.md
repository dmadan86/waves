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
