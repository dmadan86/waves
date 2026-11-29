# ChatGPT Plugin Directory: submission package (draft)

Requirements and sources: `directory-requirements.md`. Submit through the OpenAI Platform dashboard (plugins). Nothing here has been submitted. Covers ChatGPT, Codex and dots.

## Server

- MCP server URL: `https://app.wavs.co.in/api/mcp` (permanent: OpenAI cannot change it without support).
- Auth: OAuth (authorization code with PKCE). Metadata: `https://app.wavs.co.in/.well-known/oauth-protected-resource/api/mcp`. Dynamic registration is on; enter pre-registered client credentials in the portal only if the portal asks.
- Domain verification: OpenAI serves a challenge that must be answered at `/.well-known/openai-apps-challenge` (plain text) on the verified host. This route does not exist yet. Owner step below.

## Listing

| Field              | Value                                                                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plugin name        | Waves: split expenses (no "MCP" or "Plugin" suffix; 30 characters is the limit reported in the earlier research; confirm in the portal)                                                                                              |
| Description        | Check who owes what, add expenses and record settle-ups in your Waves groups and small-company records. Waves records what happened and hands you off to pay in your own payment app. It never moves money. Works with any currency. |
| Logo               | Waves app icon, owner to supply                                                                                                                                                                                                      |
| Company URL        | https://wavs.co.in                                                                                                                                                                                                                   |
| Privacy policy URL | https://wavs.co.in/en/privacy                                                                                                                                                                                                        |
| Support            | hello@wavs.co.in (the portal has no support field; use OpenAI support with the submission ID if needed)                                                                                                                              |
| Localisation       | en, hi, ta, ar are available on the website; the plugin text itself is English only for now                                                                                                                                          |

Do not mention pricing, plans, trials or discounts in any description, and the assistant never shows upgrade prompts (OpenAI guidelines 1.3 and 5.1).

## Tools and annotations (portal "Scan Tools" imports these)

Same 29 tools and annotations as `claude-directory-submission.md`, with explicit booleans on every tool:

- Reads: readOnlyHint true, destructiveHint false, openWorldHint false.
- Add tools (create_group, add_expense, add_expense_with_person, add_people, invite_link, add_company_entry): readOnlyHint false, destructiveHint false, openWorldHint false.
- delete_expense, edit_expense, record_settlement, set_attendance, set_work_task, upsert_client, save_estimate_draft: readOnlyHint false, destructiveHint true, openWorldHint false. A soft delete is still marked destructive because OpenAI says being undoable does not make it non-destructive.

## Test prompts and expected responses

1. "Which Waves groups am I in?" Lists groups with currencies.
2. "Who owes what in the Goa trip?" Shows balances and a settle-up plan; no changes.
3. "Add 1,250 for dinner in Goa trip, split with Raj and Priya." Asks to confirm, then adds an expense and returns its id.
4. "Matt paid me back 500." Records a settlement (status initiated) and states that no money moved.
5. "Show a link so I can pay Priya." Returns a hand-off link; nothing is paid.

## Test account

Placeholder: a demo account with sample data (groups in INR and USD, one company) that needs no sign-up and no MFA, and works from outside company networks. Owner creates it; no account was created for this draft. Enter credentials in the portal only.

## Statements for the review

- Waves never moves money. It records, and hands off to the user's own payment app.
- No ads, sponsored content, or upgrade prompts in assistants.
- Permissions are the signed-in person's own; a connection can be set to view-only and disconnected under Settings, Connected apps.
- Tools take structured arguments only; no conversation data is collected.

## Owner steps

1. Complete identity verification (individual or business) in the OpenAI Platform dashboard for the name you publish under; get `api.apps.write`.
2. Use a global-residency project (EU residency cannot submit MCP plugins).
3. Add the domain challenge file/route and verify the domain.
4. Create the demo account with sample data and test it outside the office network.
5. Apply migration `20270118090000_mcp_directory_ready` first, then deploy the edge function and web app, so the connection limit and per-currency caps are live before review.
6. Add the server, press Scan Tools, fix any annotation flags on the server (not in the portal), fill the listing, submit.
