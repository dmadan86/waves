# @waves/agent-mcp

An MCP server that lets an AI agent act **inside Waves as a specific signed-in
user** — list groups, add expenses, and record settlements — through the app's
own authorized RPCs and edge functions. It never runs raw SQL and never moves
money.

## Why this instead of a database MCP

A generic Supabase/Postgres MCP talks raw SQL with a management or service
token. That bypasses Row-Level Security **and** the app's RPC boundary
(ADR-013, #274), so it can write malformed ledger rows that skip split maths and
integrity checks. This server does the opposite: it authenticates as a real user
(their Supabase session) and calls the exact operations the mobile app calls, so
RLS and the business rules apply to the agent identically to the human.

## Safety model

- **Acts as one user.** Built with the public anon key + the user's JWT — same
  as `apps/mobile/src/lib/supabase.ts`. No service-role key is read. The agent
  can do what that person can do, nothing more.
- **No raw SQL.** There is no query tool. Every write is one named, validated
  operation.
- **No money movement.** `record_settlement` writes a settlement row (status
  `initiated`); the actual transfer is a UPI/PayPal handoff link (`payment_link`)
  a human opens and confirms in their own bank app.
- **Read-only switch.** `WAVES_MCP_READONLY=1` registers only the read tools.

## Tools

| Tool                      | Kind  | Path                                                                                                                                                                  |
| ------------------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `whoami`                  | read  | `auth.getUser`                                                                                                                                                        |
| `list_groups`             | read  | `groups` (RLS)                                                                                                                                                        |
| `list_members`            | read  | `group_members` (RLS)                                                                                                                                                 |
| `get_balances`            | read  | `group_balances` (RLS), each row named and marked `isYou`                                                                                                             |
| `settlement_plan`         | read  | `group_balances` simplified, or `pairwise_balances` as they stand — plus pending settlements                                                                          |
| `list_settlements`        | read  | `settlements` (RLS), both sides named, filterable by status                                                                                                           |
| `list_expenses`           | read  | `expenses` + the version in force (RLS)                                                                                                                               |
| `list_agent_writes`       | read  | `rpc('waves_my_agent_writes')` — what assistants did in this person's name                                                                                            |
| `get_spending_summary`    | read  | `expenses` + version in force, shared groups only (no business, never the private Me ledger): totals, your share, by category/group/month, optional period comparison |
| `create_group`            | write | `rpc('waves_create_group')`                                                                                                                                           |
| `add_expense`             | write | `functions.invoke('expense-write')` → recomputes split, then `waves_apply_expense`                                                                                    |
| `add_expense_with_person` | write | an individual expense: finds your one-to-one group with them by name, or makes it (`waves_create_group` + `waves_add_ghost_member`), then `expense-write`             |
| `edit_expense`            | write | the same, with `baseVersionNo` — appends a version, never overwrites                                                                                                  |
| `delete_expense`          | write | `rpc('waves_delete_expense')` — soft delete                                                                                                                           |
| `record_settlement`       | write | `rpc('waves_record_settlement')` — records only; the two sides by name or member id                                                                                   |
| `add_people`              | write | `rpc('waves_add_ghost_member')` — names in, member ids out                                                                                                            |
| `invite_link`             | write | `rpc('waves_ensure_group_join_token')` — the group's reusable join link                                                                                               |
| `payment_link`            | pure  | builds a `upi://` or `paypal.me` link — a read, so read-only mode keeps it                                                                                            |

All amounts are **integer minor units** (paise/cents) as strings — money is
never a float.

## Signing in

The server acts as one signed-in person, so it needs that person's session.
There are two ways to give it one.

**From this machine, with a code to your inbox** — the way to try it:

```bash
pnpm mcp:login --url=https://<ref>.supabase.co --key=<publishable key>
```

It sends a six-digit code (the same one the app's login door sends), takes it
back on the terminal, and stores the session in `~/.waves-mcp/session.json`,
owner-only. After that the server needs no environment at all, and refreshed
sessions are written back so a machine that signed in once stays signed in.

Sign-in is a command and not a tool on purpose. A stdio server has no channel
on which to ask a human for a code, and an agent that could _start_ a login
could be talked into starting one for somebody else's address.

**From the environment** — the way a deployment does it. Set below; the
environment wins wherever it is set, so a stored session never overrides it.

## Configuration

| Env var                        | Required | Notes                                         |
| ------------------------------ | -------- | --------------------------------------------- |
| `WAVES_SUPABASE_URL`           | yes      | falls back to `EXPO_PUBLIC_SUPABASE_URL`      |
| `WAVES_SUPABASE_ANON_KEY`      | yes      | falls back to `EXPO_PUBLIC_SUPABASE_ANON_KEY` |
| `WAVES_SUPABASE_ACCESS_TOKEN`  | yes      | the user's JWT                                |
| `WAVES_SUPABASE_REFRESH_TOKEN` | no       | supply it so long sessions auto-refresh       |
| `WAVES_MCP_READONLY`           | no       | `1` to expose read tools only                 |

## Run

```bash
pnpm mcp
```

There is no build step: `tsx` runs the TypeScript directly. An MCP host should start
`tsx` itself rather than go through pnpm, because stdout is the protocol channel
and pnpm can print to it. Run it from the repository root, or make the two paths
absolute.

MCP host config (stdio):

```json
{
  "mcpServers": {
    "waves-agent": {
      "command": "node",
      "args": ["apps/agent-mcp/node_modules/tsx/dist/cli.mjs", "apps/agent-mcp/src/index.ts"],
      "env": {
        "WAVES_SUPABASE_URL": "https://<ref>.supabase.co",
        "WAVES_SUPABASE_ANON_KEY": "<anon key>",
        "WAVES_SUPABASE_ACCESS_TOKEN": "<user jwt>",
        "WAVES_SUPABASE_REFRESH_TOKEN": "<user refresh token>"
      }
    }
  }
}
```

Inspect it locally:

```bash
npx @modelcontextprotocol/inspector node apps/agent-mcp/node_modules/tsx/dist/cli.mjs apps/agent-mcp/src/index.ts
```

## Self-hosting

There are two things you might mean by running this yourself.

**The stdio server, on your own machine.** This is the supported way. Clone
the repository, install with `pnpm install`, then follow "Signing in" and "Run"
above: `pnpm mcp:login` stores a session for your own account, and your MCP
client starts the server with the host config above, **without its `env` block**:
a token set there, even a placeholder, is used instead of the stored session. Set `WAVES_MCP_READONLY=1` to register only the read
tools. It needs Node 24 or newer and the Supabase URL and publishable key of
the Waves backend you have an account on. It acts as you, through the same RLS
and RPCs as the app, so it can do nothing that you cannot.

**The remote endpoint (`/api/mcp`).** This is a route of the Waves web app that
reuses the same tool registrations (`src/http.ts`, `src/oauth.ts`) and
authenticates each request with a Supabase Auth OAuth 2.1 token. Running your
own copy means running the web app against a Supabase project that has the
OAuth server enabled (`[auth.oauth_server]` in `supabase/config.toml`) and the
Waves schema, including the agent migrations. That is a full deployment of the
product, not a standalone service, and there is no separate package for it.

Either way the safety model is unchanged: no raw SQL, no money movement, every
write recorded in `agent_writes`.

## Status

The pure parts are unit-tested and now run in CI (`agent MCP tests`), and the
server has been probed over real stdio — but nothing here has been run
end-to-end against a live account. Verify against a throwaway group before
pointing it at anything real.

## Connecting somebody else's agent (remote)

The stdio server above is one machine and one account. For anybody else there
is `POST /api/mcp` on the web app, where each request carries its own bearer
token and the server keeps nothing between them.

The URL to give a connector is `https://app.wavs.co.in/api/mcp`. Nobody
exchanges an API key: a client with no token is refused with a
`WWW-Authenticate` header naming
`/.well-known/oauth-protected-resource/api/mcp` (RFC 9728), fetches that,
learns Supabase Auth is the authorization server, registers itself and runs an
authorization-code flow with PKCE. The person approves it once, in a browser,
as themselves.

The token that comes back is an ordinary Supabase JWT, so **every RLS policy in
this repo applies to the agent unchanged** — which is the reason this is a
small amount of code rather than a second permission system. It also carries a
`client_id` claim the app's own tokens do not, and that claim is what
`waves_assert_agent_cap` and `agent_writes` key off: a ceiling on how much an
assistant may write, and a record of what it did that the person can read and
act on.

Supabase's OAuth 2.1 server is switched on for the project, so
`/.well-known/oauth-authorization-server` answers and a client that discovers
this endpoint can get a token. `20260907140000_agent_writes_and_caps` was
applied to prod on 2026-09-08, so `agent_writes`, the four functions and both
`app_config` rows are live. That mattered because the ceiling and the audit
trail are inert without it — and inert here means _absent_, not permissive:
with no `waves_assert_agent_cap` to call, a write is not refused, it is simply
unmeasured.

Every write tool leaves a row. Expense adds and edits are recorded by
`expense-write`, settlements inside `waves_record_settlement`, and — since
`20260926120000_agent_writes_cover_every_tool` — deletes and restores, new
groups, new ghost members and newly minted join links by triggers on the rows
themselves, so a client calling PostgREST directly is on the record too. Only
the money writes carry an amount, so tidying up never eats into the daily
ceiling. `list_agent_writes` reads the trail back.

`WAVES_MCP_READONLY=1` on the web deployment offers reads only; the write tools
are not registered at all, so they never appear in `tools/list`.

## Safe for strangers

- **Titles and annotations.** `src/toolMeta.ts` gives every tool a title and the MCP hints (read-only, destructive, idempotent, open-world); a tool missing from it fails to register. Requirements: `docs/agents/directory-requirements.md`.
- **Retry-safe writes.** `create_group`, `add_expense`, `add_expense_with_person`, `edit_expense` and `record_settlement` take an optional `idempotencyKey`; ids are derived from it, so the existing replay handling in the database returns the first result. Business writes already take their own ids.
- **Request limit.** The web route calls `waves_agent_session()` first: 120 requests a minute per person and client (rule `mcp-agent` in `rate_limit_rules`), a 429 with `Retry-After` beyond that.
- **Caps per currency.** `waves_assert_agent_cap(amount, currency)`; override with `app_config` keys `agent_expense_cap_minor_<CUR>` and `agent_daily_cap_minor_<CUR>`.
- **View-only connections.** Settings, Connected apps, "Make view only" (`agent_client_modes`). The route then registers read tools only, and the database refuses that client's writes too (`READ_ONLY_CONNECTION`, checked 2026-11-29 against prod).

## Where this is going

This is Stage 0 of the agent story: stdio, one machine, one account. It is not a
thing to hand to somebody else — the session on disk is yours, and giving away
the server gives away your ledger.

Stage 1 is built and switched on — see the section above. What is left before
handing it to strangers is a run end to end against a throwaway account. A
person can already disconnect an assistant: Settings, then Connected apps, in
the app and on the web (Supabase Auth's OAuth grants, `auth.oauth.listGrants`
and `revokeGrant`). Seeing what an assistant did is `list_agent_writes`.

After that, `login.ts` and `store.ts` can go: nothing should keep a refresh
token on disk once there is a flow that does not need one. They stay for now
because the stdio server is still how this gets tested.
