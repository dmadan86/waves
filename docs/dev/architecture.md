# Architecture

Six small diagrams, each checked against the code. The decisions behind them are
in [`waves-adr.md`](../../waves-adr.md) and [`waves-tdr.md`](../../waves-tdr.md),
and those win if this page disagrees. Change a diagram in the same pull request
as the code it describes.

- [The system](#the-system)
- [Packages](#packages)
- [Offline write and sync](#offline-write-and-sync)
- [From an expense to a balance](#from-an-expense-to-a-balance)
- [Who a request acts as](#who-a-request-acts-as)
- [Notifications](#notifications)

## The system

```mermaid
flowchart LR
  subgraph clients[Clients]
    mobile[Mobile app<br/>apps/mobile]
    web[Web app<br/>apps/web]
    admin[Admin console<br/>apps/admin]
    site[Website<br/>website]
    third[Third-party apps]
    agents[AI agents]
  end

  api[Developer API<br/>apps/api]
  mcp[MCP endpoint<br/>/api/mcp in apps/web]

  subgraph supabase[Supabase]
    auth[Auth]
    db[(Postgres<br/>row-level security)]
    edge[Edge functions]
  end

  r2[(Cloudflare R2<br/>images and files)]
  ext[External services]

  mobile --> auth & db & edge
  web --> auth & db & edge
  third --> api --> db & edge
  agents --> mcp --> db & edge
  admin -->|service role| db & edge
  site -->|counters and links only| db
  edge --> db
  edge --> r2
  edge --> ext
  mobile & web -->|presigned URL| r2
```

- **Every user-facing client works as the signed-in person.** Row-level security
  and the database functions decide what they can reach (ADR-013). Only the
  admin console and the edge functions hold the service-role key.
- **Files never pass through the database.** `r2-sign` checks the caller and hands
  out a presigned URL. See [R2 storage](../r2-storage.md).
- The help site, `apps/docs`, is static and talks to nothing.
- The MCP server has two forms: the hosted endpoint inside the web app, and a
  stdio server on your own machine. See its
  [README](../../apps/agent-mcp/README.md).

External services that the edge functions talk to:

| For                          | Service                                                       |
| ---------------------------- | ------------------------------------------------------------- |
| Push                         | Expo Push, which hands over to FCM and APNs                   |
| Email                        | Resend                                                        |
| Sign-in codes by phone       | Twilio (WhatsApp); Firebase proves a number in the mobile app |
| Reading receipts, voice, Ask | AI models through OpenRouter or directly; Deepgram for speech |
| Exchange rates               | ECB via Frankfurter, then two fallbacks                       |
| Purchases, rewarded ads      | RevenueCat and AdMob call our webhooks                        |
| Telegram bot                 | Telegram calls our webhook                                    |

The mobile app also talks to a few directly through their SDKs: Firebase, the stores
and RevenueCat, AdMob, crash reporting, maps, and the person's own Google Drive or
iCloud for backups.

The [edge function list](./edge-functions.md) says which function uses what.

## Packages

Workspace dependencies, read from each `package.json`. Arrows point at what is
imported.

```mermaid
flowchart TD
  mobile[apps/mobile] --> ui[packages/ui] --> core[packages/core]
  mobile --> core
  web[apps/web] --> mcp[apps/agent-mcp]
  web --> client[packages/api-client] --> core
  web --> core
  api[apps/api] --> client
  api --> core
  admin[apps/admin] --> core
  db[packages/db] --> core
  edge[supabase/functions] -.->|bundled core.js| core
```

- `packages/core` depends on no other package here, nor on React or Supabase. The
  splitting, balance and sync rules live there once, so the phone, the browser
  and the server cannot disagree.
- Edge functions run on Deno and import `core` as one generated file,
  `supabase/functions/_shared/core.js`. It is not in git: run `pnpm edge:build`
  after a clone and after every change to `core`.
- `apps/docs`, `website` and `apps/agent-mcp` import no workspace package.
  `apps/docs` reads `apps/api/openapi.yaml` when it builds.

## Offline write and sync

The phone shows a change at once, keeps it in a queue on disk and sends it later
(ADR-005, [TDR §4](../../waves-tdr.md)).

```mermaid
sequenceDiagram
  actor P as Person
  participant S as Screen
  participant E as Sync engine
  participant D as SQLite (encrypted)
  participant F as sync function
  participant DB as Postgres

  P->>S: Save an expense
  S->>E: enqueue(mutation with its own id)
  E->>D: store in pending_mutations
  E-->>S: show it now
  Note over E: Online, and allowed on this network?
  E->>F: queued mutations + a cursor per scope
  loop each mutation, in order
    F->>DB: seen this id before?
    F->>DB: if new, recompute shares and apply
  end
  F->>DB: read rows changed after the cursors
  F-->>E: outcomes + changes + new cursors
  E->>D: save mirror and queue
  E-->>S: redraw
```

- The engine runs after a change, when the app comes to the front, when the
  network returns, when a Realtime event says a group changed, and on a timer.
- **Each mutation has a client-made id.** Sending it twice gives the first answer
  again, never a second expense.
- **One refusal does not stop the rest.** A rate limit or a lost race is retried
  quietly. Any other refusal stays in the queue and is shown to the person,
  because dropping it would delete their work.
- When two people edit the same expense, both versions are kept and the later one
  counts (ADR-004). The activity says what was replaced.
- Some writes are online only: comments, payment proofs and other actions whose
  permission depends on a role. TDR §4 has the rule.
- The web app calls the same `sync` function but has no offline queue
  (`apps/web/src/lib/sync.tsx`).

Code: `apps/mobile/src/sync/` (engine, store, encryption), `packages/core/src/sync`
(queue and merge rules), `supabase/functions/sync`.

## From an expense to a balance

```mermaid
flowchart TD
  queued[Queued write] --> sync[sync function]
  online[Online write<br/>web, API, MCP] --> write[expense-write function]
  sync --> compute[Recompute the shares<br/>packages/core]
  write --> compute
  compute -->|client figures differ| refuse[SHARE_MISMATCH]
  compute --> apply[waves_apply_expense]
  apply --> version[New expense version<br/>with payers and shares]
  apply --> activity[Activity entry<br/>and notifications]
  version --> check{Payers = shares<br/>= amount?}
  check -->|no| rollback[Nothing is saved]
  check -->|yes| refresh[Recount the group from its ledger]
  refresh --> balances[(group_balances<br/>pairwise_balances)]
```

- The client sends how to split, not who owes what. The server works it out again
  and refuses a client whose numbers differ (ADR-009, TDR §4).
- `waves_apply_expense` is one transaction. The total check is a database trigger
  that runs at the end of it.
- Versions, payers and shares are append-only. An edit adds a version; a delete
  is a mark that can be undone for 30 days.
- The balance tables are a **cache**. Triggers rebuild them from the ledger after
  every change to an expense or a settlement, and tests prove they match
  (ADR-004). The phone also computes the balance itself and says so if the two
  differ.

Code: `packages/core/src/split`, `packages/core/src/balances`, and
`waves_refresh_group_balances` in `packages/db/prisma/migrations`.

## Who a request acts as

Four ways in. The first three end at the same place: a short-lived session for
one person, checked by row-level security.

```mermaid
flowchart LR
  subgraph app[Mobile and web]
    signin[Guest, Google, Apple,<br/>email or phone]
  end
  subgraph dev[Developer API]
    token[wavs_ token] --> verify[Check signature,<br/>then token row and scope] --> mint[Sign a one-minute<br/>session]
  end
  subgraph ai[MCP]
    oauth[OAuth approval<br/>in Supabase Auth]
  end
  subgraph console[Admin console]
    password[Operator password] --> cookie[Signed cookie]
  end

  signin --> gotrue[Supabase Auth] --> person[Session for one person]
  oauth --> gotrue
  mint --> person
  person --> rls[(Row-level security<br/>and database functions)]
  cookie --> service[Service role] --> all[(Everything)]
```

- A **guest** is an anonymous account with limits. Signing up later links the same
  account, so nothing is lost (ADR-006).
- Google and Apple use the phone's own sign-in sheet first and the browser as a
  fallback. See [Sign-in](./sign-in.md).
- The developer API holds **no** service-role key. A scope can only remove access.
  See [the API design](../developer-api.md).
- An MCP session is an ordinary Supabase session with a client id in it. The
  database uses that id to cap what an agent can write and to record it.
- Business spaces can also require a second step at sign-in (the `two-step-*`
  functions).

## Notifications

```mermaid
flowchart TD
  event[A database function<br/>does something] --> notify[waves_notify]
  notify --> row[(notifications row<br/>one per person and event)]
  row -->|insert trigger, seconds| fanout[notify-fanout function]
  cron[pg_cron, every 5 minutes] --> fanout
  fanout --> claim[Claim rows<br/>skip muted and switched off]
  claim --> render[Write the text in the<br/>person's language]
  render --> push[Expo Push] --> phone[Phone]
  render --> mail[Resend, few kinds only] --> inbox[Inbox]
  push -->|failed| retry[Retry later,<br/>3 tries]
  mail -.->|bounce or complaint| events[email-events function] --> stop[(Address suppressed)]
```

- The trigger makes delivery fast; the cron job makes it certain. It also picks
  up retries. Set-up is in
  [notify-fanout scheduling](../notify-fanout-scheduling.md).
- A `dedupe_key` stops the same event from telling a person twice.
- **Few kinds are emailed**: a settlement to confirm, the digest, a changed split
  after someone leaves, a sign-in from a new device, and a nudge or "added to a
  group" that push could not deliver. The list is in
  `packages/core/src/notifications/email.ts`.
- Sign-in emails and codes do not use this path. Supabase Auth calls the
  `auth-email-send` and `otp-send` functions.
