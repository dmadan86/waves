# Waves admin

A private console for one operator. Aggregates only — how the app is being
used, not what anybody spent money on.

English only, and deliberately: the product ships in four languages because its
users read four languages (TDR §11), and this has one reader. Numbers are
grouped `en-IN` because that is the market the business is in. Amounts still go
through `@waves/core`'s formatter rather than a local one, so the console can
never disagree with the ledger about what a number means.

**Desktop only, and stated rather than implied.** `body { min-width: 1024px }`
and no breakpoints under it: a narrow screen gets the real layout and pans,
which is honest, instead of a reflowed one that pretends. The login page opts
back out of that floor, because signing in from a phone to check the console is
up is a real thing to do. Desktop-only is about viewport width and nothing
else — keyboard reachability, visible focus, semantic tables and contrast all
still apply, and `src/app/globals.css` opens with why.

## The design system

The visual language is lifted from the [d-board](https://d-board-omega.vercel.app/)
reference dashboard, with its tokens read out of the compiled stylesheet rather
than eyeballed. The whole vocabulary lives in `src/app/globals.css` and the
components that use it in `src/components/ui.tsx`; a screen should be
assembling those, not inventing a `<section>` with a new class.

| Token     | Value                                                 |
| --------- | ----------------------------------------------------- |
| Neutrals  | Tailwind `gray` — 50 page, white card, 100 hairline   |
| Accent    | Tailwind `blue` — 500 fills, **600 for text**         |
| Radius    | `rounded-lg` cards, `rounded-md` inputs               |
| Rail      | 16rem, collapsing to 4rem, 4px accent bar on active   |
| Bars      | 4rem — logo block, section head and topbar agree      |
| Table row | `px-3 py-2`, uppercase `text-xs` head                 |
| Charts    | blue / violet / emerald / amber / red at the 500 step |

Three deliberate departures from the reference, all the same direction. It
ships `*, :focus { outline: none !important }` — replaced here with a visible
focus ring, written as the first rule in the file so nothing can quietly beat
it. It uses `blue-500` as link text at 3.7:1 — anything blue that has to be
_read_ uses `blue-600` here. And it hides scrollbars, which a console full of
wide tables cannot afford.

## What it can see

The `waves_admin_*` functions, plus a short list of tables that hold
configuration this console owns. Not one of the functions returns a
description, a note, a display name or a payment handle.

| Function                                              | Answers                                              |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `waves_admin_overview`                                | People, groups, expenses, settlements, active counts |
| `waves_admin_daily`                                   | A row per day for 30 days, including empty ones      |
| `waves_admin_geo`                                     | Counts per country                                   |
| `waves_admin_money`                                   | Volume per currency, never converted                 |
| `waves_admin_ai_cost`                                 | The receipt pipeline's bill (ADR-008/011)            |
| `waves_admin_logins`                                  | People who started a session, per day                |
| `waves_admin_users`                                   | The signup directory, one page at a time             |
| `waves_admin_flag_results`                            | People and behaviour per experiment arm              |
| `waves_admin_campaign_*`                              | Funnel, revenue and email status per campaign        |
| `waves_admin_feedback`                                | What people wrote in, with no author                 |
| `waves_admin_voice_attempts`                          | Dictations the parser could not use                  |
| `waves_admin_promo_codes` / `waves_admin_grant_promo` | Codes and comps                                      |

They are revoked from `PUBLIC`, `anon` and `authenticated`, and granted to
`service_role` alone. That REVOKE is load-bearing: Postgres grants EXECUTE to
PUBLIC on every new function and Supabase's roles inherit PUBLIC, so without it
any anonymous guest could read the whole business through the anon key that
ships inside the mobile binary. `packages/db/test/adminAnalytics.test.ts` fails
if that ever regresses.

> **`waves_admin_voice_attempts` is the exception, and it is a live bug.** The
> baseline grants it to `anon` and `authenticated`, and
> `20260904200000_authenticated_surface_on_hosted` re-grants it to
> `authenticated` after its blanket revoke. It is `SECURITY DEFINER` over a
> table no client can select, and it returns verbatim speech transcripts and
> profile ids — so any signed-in account can read them today. That is a
> migration to write, not a console change, and it is not fixed here.

### The tables it reads directly

Configuration the console owns, rather than an aggregate over somebody's data:
`app_config`, `service_config`, `app_releases`, `country_settings`,
`feature_flags`, `rate_limit_settings`, `rate_limit_rules`, `campaigns`,
`promo_codes`, `packs`, `pack_requests` and `agent_writes`. A row that only
ever held a setting the operator typed has nothing to hide from the operator.
Anything that _aggregates over people_ still goes through a `waves_admin_*`
function, so what this console can see about users stays one reviewable list in
one migration.

`app_config` and `service_config` are read **generically** — the whole table,
no key list — and rendered a row each, with the row's own `description` column
as the help text. A knob a migration adds appears here with no change to the
console; `person_lookup_daily_cap` will. What the console cannot do is _create_
one: both saves are an `UPDATE`, because a key no code reads is a number with
no effect.

Two things it will not pretend to know:

- **Geo is the device locale**, read at signup — not IP geolocation. A phone set
  to `en-GB` in Bengaluru counts as GB.
- **Sign-ins are people who started a session that day** (`auth.sessions`).
  This project never writes `auth.audit_log_entries`. Sessions removed by a
  sign-out drop out, so the count is a floor.
  `last_sign_in_at` is deliberately unused: it is one snapshot per user, and
  grouping it by day draws a convincing chart of nothing.

## What it still has no screen for

Every one of these needs a `waves_admin_*` function in a migration first,
because each is an aggregate over real people's data and the rule above says
those do not get a direct table read. Listed so the next person does not have
to rediscover them:

- **Storage accounting** — who is over `free_storage_cap_bytes`, and the
  `storage_orphans` sweep backlog. The cap is editable on Limits with no way to
  see its effect.
- **Billing** — `subscriptions` and `group_passes`. Revenue exists here only as
  a per-campaign cohort figure; there is no list and no way to fix a status.
- **Delivery health** — `notifications` retries and exhaustion, `email_events`,
  and `email_suppressions` with no unsuppress path. A bounce storm is invisible.
- **Moderation** — `expense_comments.flagged_at` and `expense_disputes` are
  recorded and shown to nobody but the group's own admin.
- **Groups** — no browse, no inspect, no support surface at all.
- **Rate-limit hits** — the rules are tunable, the resulting 429s are not
  observable.
- **Job health** — six scheduled functions and **no run-history table anywhere**,
  so "when did auto-archive last run" is a question the database cannot answer.
  A screen for it would have to invent the data; it does not exist instead.

## Running it locally

```bash
cp apps/admin/.env.example apps/admin/.env.local   # then fill it in
pnpm admin                                         # http://localhost:3100
```

## Deploying to Vercel

Already deployed, as the `waves-admin` project. What follows is what it took,
because most of it is not obvious from the app's own config.

1. **Root Directory must be `apps/admin`** — Settings → General on the
   dashboard, or a `PATCH` to `/v9/projects/:id`. It is a project setting and
   cannot be expressed in `vercel.json`. Deploying from inside `apps/admin`
   instead fails at install: only that folder is uploaded, so
   `@waves/core: workspace:*` has nothing to resolve against.
2. **Link the CLI at the repository root**, not at `apps/admin`. The whole
   workspace has to be uploaded for pnpm to resolve it; Root Directory then
   tells Vercel which part of it to build. With the root linked but no Root
   Directory set, the build fails the other way — "No Next.js version
   detected", because it looked for `next` in the root manifest.
3. **`.vercelignore` at the repo root is load-bearing.** Without it the upload
   includes `node_modules`, the Android build tree and a 165MB APK, and aborts
   partway through 2.9GB.
4. Add the environment variables from `.env.example` for **Production**, plus
   the two this hardening added:
   - `ADMIN_ORIGIN_SECRET` — a long random string. It is the shared secret
     Cloudflare Access injects as a header and `src/proxy.ts` requires; see
     "The custom domain took that door away" below. **In production, if this is
     unset the proxy refuses every request** (fail-closed), so set it and the
     Cloudflare Transform Rule together.
   - `ADMIN_ALLOWED_ORIGIN` — optional, e.g. `https://admin.wavs.co.in`. Pins
     the origin the CSRF check compares against; leave it unset to derive the
     expected origin from the request `Host`, which is correct for a normal
     single-domain deployment.

   Generate a fresh `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` and
   `ADMIN_ORIGIN_SECRET`; do not reuse the local ones. See "Rotate after
   hardening" below — anything that was live before this change should be
   rotated once, because it lived on a publicly reachable hostname.

5. Confirm **Deployment Protection → Vercel Authentication** covers Preview and
   Production. It was already on by default here — check rather than assume,
   with `vercel project protection`.

`apps/admin/vercel.json` pins the functions to `bom1`. The database moved to
`ap-south-1` (Mumbai) on 2026-09-04 — a Supabase project's region cannot be
changed after creation, so the move was a new project rather than a setting — and
every page here is server-rendered from it, so hosting the functions anywhere else
adds a round trip to each of six queries. `apps/web` and `apps/api` are pinned to
the same region for the same reason. The pin was `sin1` while the database was in
Singapore; if this file and `vercel.json` ever disagree again, `vercel.json` is
the one that runs.

### Step 5 is not optional

Everything else here is one password in front of the entire business. Vercel
Authentication requires a login on your Vercel account before a request reaches
the app at all — including requests to the proxy — so an attacker never gets to
try the password. It also closes preview deployments, which otherwise publish a
working console at a fresh URL on every push.

The password is a single shared secret with no second factor and no revocation
short of changing it. That is an accepted trade for a one-person console _behind
another door_, and a bad one on its own.

### The custom domain took that door away

**Current state, and it is not the state above.** The console answers on
`admin.wavs.co.in`, and pointing a custom domain at a Vercel project removes it
from Vercel Authentication's scope. Verified rather than assumed:

```
waves-admin-dmadan.vercel.app            302 → vercel.com/sso-api   (protected)
waves-admin-git-main-dmadan.vercel.app   302 → vercel.com/sso-api   (protected)
waves-admin.vercel.app                   307 → admin.wavs.co.in     (open)
admin.wavs.co.in                         307 → /login               (open)
```

The project is on the **Hobby** plan with
`ssoProtection: all_except_custom_domains`, and that is not a misconfiguration
to correct — it is the only setting Hobby has. Vercel's own words: "On the Hobby
plan … your production domain remains publicly accessible. To protect production
domains, you need a Pro or Enterprise plan." On Pro that scope is inside the
Advanced Deployment Protection add-on at $150/month with a 30-day minimum, and
Trusted IPs is Enterprise-only.

So the second door has to come from somewhere other than Vercel. `dmadan.com`
runs on Cloudflare and `admin.wavs.co.in` is currently DNS-only, which makes
**Cloudflare Access** the cheap answer: free to 50 seats, and a real second
factor by one-time PIN.

Two things that must be true together, or neither is worth doing:

1. `admin.wavs.co.in` proxied (orange cloud), SSL/TLS **Full (strict)**, with a
   Zero Trust Access application in front of it.
2. **The `.vercel.app` back door closed.** `waves-admin.vercel.app` still serves
   this console, and a request sent straight to Vercel's IP with
   `Host: admin.wavs.co.in` walks around Cloudflare entirely. Closing it means a
   secret header injected by a Cloudflare Transform Rule that `src/proxy.ts`
   requires — a host check alone does not do it, because the host is exactly
   what an attacker sets.

**This is now enforced in the app.** `src/proxy.ts` refuses any request —
the login form included — that does not carry the header
`x-admin-origin-secret: <ADMIN_ORIGIN_SECRET>`. A valid session cookie is not
enough on its own: that is the whole point, because the cookie is the thing an
attacker on the open origin could obtain or replay. The compare is constant-time.

Ops steps to make it hold, in Cloudflare's dashboard:

1. **Zero Trust → Access → Applications**: add a self-hosted application for
   `admin.wavs.co.in` with a one-time-PIN (or stricter) policy for your email.
2. **Rules → Transform Rules → Modify Request Header**: on requests to
   `admin.wavs.co.in`, _set_ `x-admin-origin-secret` to the same value you put
   in the `ADMIN_ORIGIN_SECRET` env var. Set (not add), so a value a client
   tried to send cannot survive.
3. Set `ADMIN_ORIGIN_SECRET` in Vercel Production to that value and redeploy.

Fail-safe: if `ADMIN_ORIGIN_SECRET` is unset **in production** the proxy denies
everything rather than silently falling back to cookie-only — so a deploy that
forgets it is visibly broken, not quietly open. Off production (localhost dev)
an unset secret skips the check so the console still opens.

Until Access + the Transform Rule are live, treat `ADMIN_PASSWORD` as the only
control on a public hostname, and size it accordingly.

**Current state (14 Nov 2026): the gate is switched off** with `ADMIN_ORIGIN_GATE=off` in
Vercel Production, at the owner's choice, so the login page opens on `admin.wavs.co.in`
with only the password and the login throttle in front of it. Delete that variable and
redeploy to close it again (fail-closed until `ADMIN_ORIGIN_SECRET` and Cloudflare are set).

### Login throttling

`src/lib/loginThrottle.ts` caps failed password attempts per client address
(ten per fifteen minutes) using the same Postgres limiter the edge functions use
(`waves_rate_limit`), so it works across Vercel's many short-lived isolates
where an in-memory counter would not. A lockout logs a line prefixed
`[ALERT] admin-login lockout` for log-based alerting to key on. It fails open: a
database blip lets the one operator in rather than locking them out. No
migration is needed — the bucket carries its own limit.

### CSRF / Origin on mutations

Every mutating server action calls `guardMutation` (`src/lib/csrf.ts`) first,
which requires two independent things: an `Origin` header matching this host
(or `ADMIN_ALLOWED_ORIGIN`), and a per-session CSRF token — derived from the
session cookie under `ADMIN_SESSION_SECRET`, carried by `<CsrfField />` in each
form. `SameSite=Lax` on the session cookie stays as one more layer, not the only
one. The login form has no session yet, so it enforces the Origin check alone.

### Rotate after hardening

`ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` and `ADMIN_ORIGIN_SECRET` must be
rotated **after** this is deployed, because until now the console answered on a
public hostname with only the password in front of it:

- **`ADMIN_PASSWORD`** — generate a new one; the old one may have been exposed to
  brute force on the open origin.
- **`ADMIN_SESSION_SECRET`** — rotating it invalidates every existing session
  cookie _and_ every CSRF token derived from one, forcing a fresh sign-in.
- **`ADMIN_ORIGIN_SECRET`** — set it for the first time here; rotate it (env +
  Cloudflare Transform Rule together) on any suspicion it leaked.

## Notes for whoever changes this next

- `src/lib/data.ts` begins with `import 'server-only'`. Keep it. It makes the
  build fail if this module is ever reached from a client component, which is
  the single mistake that would put an RLS-bypassing key into a browser bundle.
- The env vars are **not** `NEXT_PUBLIC_`. That prefix is exactly what would
  inline the service key into the client bundle.
- The gate is checked twice on purpose — in `src/proxy.ts` and again in
  `requireSession()`. This is not belt-and-braces for its own sake: during
  development the proxy sat at the project root, where Next silently does not
  load it, and only the second check stopped unauthenticated requests.
- Reads go through the `waves_admin_*` functions rather than selecting from
  tables, so what this console is able to see stays one reviewable list in one
  migration instead of a habit spread across pages.
