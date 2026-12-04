# Claude connector directory: submission pack for Waves

Portal: claude.ai/directory/manage, "Submit new", "MCP connector" (paid Claude plan; on Team or Enterprise an Owner submits). Requirements re-read 2026-12-04 and recorded in `docs/agents/directory-requirements.md`. Everything below is ready to paste. Do not type any credential into the portal; reviewers ask for test access by email (see "Reviewer test instructions").

## Listing

| Field                                               | Answer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Name (max 100)                                      | Waves                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Tagline (max 200)                                   | Split expenses, check balances and settle up with friends, family and teams, just by asking.                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Description (max 500 here; the portal allows 2,000) | Waves keeps shared money simple. Connect it to Claude and ask in plain words: add a dinner split between friends, see who owes whom in a trip or flat group, record a settlement, or check a company's spending. Claude acts as you, in your own account, using the same safe operations as the Waves app. It never moves money: it writes down that you settled and hands you a payment link to pay in your own app. Nothing is deleted without being flagged as a change, and every action is listed under Connected apps. |
| Categories (1 to 5)                                 | Finance; Productivity                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Logo / icon                                         | `website/public/brand/waves-mark.png` (512 x 512 PNG)                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| URL slug (permanent)                                | `waves`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Documentation URL                                   | https://wavs.co.in/en/mcp                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Privacy policy URL                                  | https://wavs.co.in/en/privacy                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Terms URL                                           | https://wavs.co.in/en/terms                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Support contact                                     | hello@wavs.co.in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Website                                             | https://wavs.co.in                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## Connection

| Field                | Answer                                                                                                                                                                                               |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server URL           | https://app.wavs.co.in/api/mcp                                                                                                                                                                       |
| Transport            | Streamable HTTP (stateless JSON replies over POST)                                                                                                                                                   |
| Auth                 | OAuth 2.1 with PKCE, dynamic client registration (RFC 7591). Authorization server is Supabase Auth. Protected-resource metadata: https://app.wavs.co.in/.well-known/oauth-protected-resource/api/mcp |
| Consent screen       | https://app.wavs.co.in/oauth/consent: the person signs in, optionally picks one company under "Company access", then presses Approve.                                                                |
| Rate limit           | 120 requests a minute per person and client; 429 with `Retry-After` beyond that.                                                                                                                     |
| Request-level safety | No raw SQL tool. Writes run through the app's own database functions and the `expense-write` function, so row-level security and split maths apply. Optional `idempotencyKey` on retry-prone writes. |

## Tools (30), with annotations

Every tool has a `title` and the four hints, set in one table, `apps/agent-mcp/src/toolMeta.ts`, and checked by `apps/agent-mcp/src/directoryReady.test.ts`. Registering a tool without them throws. Result of this audit: none missing, no fix needed. `openWorldHint` is false on all of them (own account only). Reads carry `readOnlyHint: true`, `destructiveHint: false`.

Read-only (17): `whoami`, `list_groups`, `list_members`, `get_balances`, `settlement_plan`, `list_expenses`, `list_settlements`, `list_agent_writes`, `payment_link` (builds a link, no side effect), `confirm_expense` (shows a confirmation card, writes nothing), `company_overview`, `list_company_people`, `list_company_entries`, `list_attendance`, `list_work_tasks`, `list_clients`, `list_company_agent_writes`.

Additive writes (`readOnlyHint: false`, `destructiveHint: false`): `create_group`, `add_expense`, `add_expense_with_person`, `add_people` (idempotent), `invite_link` (idempotent), `add_company_entry`.

Changing writes (`destructiveHint: true`): `edit_expense`, `record_settlement`, `set_work_task`, `upsert_client`, `save_estimate_draft`, `delete_expense` (idempotent), `set_attendance` (idempotent).

A person can make a connection view only (Settings, Connected apps, Make view only): the write tools are then not offered at all, and the database refuses that client's writes too. The company tools only exist for a connection whose person chose a company at consent, and the owner can switch AI access off for the company at any time. The assistant cannot delete company data, approve claims, change settings or pay wages.

## Example prompts that work

All five were exercised against the seeded review account (see below).

1. "Which groups am I in, and who owes whom in Goa Trip?" (`list_groups`, `get_balances`)
2. "Add 1,200 rupees for lunch to Flat 4B, paid by me, split with Priya and Rahul." (`confirm_expense`, `add_expense`; amount sent as 120000 minor units)
3. "What is the simplest way to settle up Goa Trip?" (`settlement_plan`)
4. "Rahul paid me 3,000 for the villa. Write that down." (`record_settlement`; records only, no money moves)
5. "Show the last five expenses in Goa Trip and their categories." (`list_expenses`)

## Data handling

- Read: the person's own groups, members, expenses, balances and settlements; for a connection with a company chosen, that one company's people, entries, attendance, tasks and clients, at the person's own role.
- Written: only what the person asks for: groups, expenses and edits, settlements (status `initiated`), ghost members, join links, and for a company connection, expense claims, attendance, tasks, clients and draft estimates. Each write is recorded in `agent_writes`, readable by the person via `list_agent_writes` and in the app.
- Company access is limited to the single company chosen on the consent screen. A connection with no company chosen reaches personal and shared groups only.
- Money: never moved. `record_settlement` only records; `payment_link` builds a UPI or PayPal hand-off link the person opens in their own app.
- Storage and sharing: Waves keeps the data in its own Supabase project, as for the app. The connector sends tool results to the person's assistant only; no ads, no resale, no use of conversation content (Waves never receives the chat, only tool calls).
- Tokens: ordinary Supabase JWTs, one hour; the person disconnects an assistant in Settings, Connected apps (the app and web), and its sign-in is cancelled.

## Reviewer test instructions

Send these by email when the portal asks for test access (never in the portal fields). The password is in the owner's scratchpad file `claude-review-pass.txt` (path: `/private/tmp/claude-502/-Users-in45889244-madan-baaki/5bf426c2-a8ec-4991-b85b-e579ca99c8bf/scratchpad/claude-review-pass.txt`, mode 600); copy it into the email by hand.

1. In Claude, Settings, Connectors, Add custom connector. Name: Waves. URL: `https://app.wavs.co.in/api/mcp`. Save, then Connect.
2. A Waves page opens. Choose "Sign in with email and password" (not the email code), use `wavesapp.hq+claude-review@gmail.com` and the password from the email. No code, no second factor.
3. On the approval screen leave Company access on personal groups only, then Approve.
4. Ask the five example prompts above. The account has a "Goa Trip" group (Priya, Rahul and the reviewer, 6 expenses, one recorded settlement) and a "Flat 4B" group (rent and electricity).
5. To check revocation: Waves web, Settings, Connected apps, Disconnect.

Account state: created 2026-12-04 on production through the Supabase admin API (email already confirmed); data seeded through the agent server's own tools signed in as that account. Re-seed with new idempotency keys if the reviewers add too much.

## What the owner types in the portal

- Slug `waves`; categories Finance and Productivity; paste name, tagline, description and URLs above.
- Upload the 512 px mark.
- Authentication step: OAuth, URL above; no client ID or secret (dynamic registration).
- Tick the seven acknowledgements; choose to request test access by email and send the reviewer steps above.
- Company step: the owner's own details (legal name, contact) and identity.
