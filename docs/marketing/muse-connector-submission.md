# Meta Muse connector: submission pack for Waves

Status: SUBMITTED 2026-12-05 ~14:30 IST by the owner (submission 02737e70-f710-4ee0-a3b6-4d00c5abe2d9). Fields filled by Claude in a separate Chrome profile; owner entered name, company, work email and accepted the terms. Awaiting Meta review email.

Portal: platform.muse.ai (also reached from muse.ai/platform), "Submit a connector". Meta's own requirements page needs sign-in, so the form fields below come from third-party guides (Alpic, All Clear Digital, Stacktree) and must be checked against the live form. Three steps reported: Overview, Technical specs, Review. Muse was reported as not available in India (US first); a listing still reaches Muse users in the other target markets (US, UK, UAE, Australia).

Pre-flight, checked 2026-12-05 from the command line:

- `POST https://app.wavs.co.in/api/mcp` without a token returns 401 with `WWW-Authenticate: Bearer resource_metadata=".../.well-known/oauth-protected-resource/api/mcp"`.
- Protected-resource metadata returns 200 JSON.
- An unknown path (`/api/mcp-does-not-exist`) returns a real 404, not an HTML 200 (a reported cause of Muse review failures).
- Docs, privacy and terms pages return 200.

## Step 1: Overview

| Field             | Answer                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connector name    | Waves                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Company           | Waves (owner enters the legal entity name as on the Claude submission)                                                                                                                                                                                                                                                                                                                                                              |
| Website           | https://wavs.co.in                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Short description | Split expenses, check balances and settle up with friends, family and small teams, just by asking.                                                                                                                                                                                                                                                                                                                                  |
| Long description  | Waves keeps shared money simple. Connect it to Muse and ask in plain words: add a dinner split between friends, see who owes whom in a trip or flat group, record a settlement, or check a small company's spending. Muse acts as you, in your own Waves account, using the same safe operations as the Waves app. Waves never moves money: it records what was paid and builds a hand-off link to the payment app you already use. |
| Category          | Finance (second choice: Productivity)                                                                                                                                                                                                                                                                                                                                                                                               |
| Icon              | `website/public/brand/waves-mark.png` (512 x 512 PNG)                                                                                                                                                                                                                                                                                                                                                                               |
| Accepts payments? | No. The connector never takes or moves money. (Waves Pro is sold only through the app stores, not through the connector.)                                                                                                                                                                                                                                                                                                           |
| Support contact   | hello@wavs.co.in                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Privacy policy    | https://wavs.co.in/en/privacy                                                                                                                                                                                                                                                                                                                                                                                                       |
| Terms of service  | https://wavs.co.in/en/terms                                                                                                                                                                                                                                                                                                                                                                                                         |

### Example prompts

1. "Which groups am I in, and who owes whom in Goa Trip?"
2. "Add 1,200 rupees for lunch to Flat 4B, paid by me, split with Priya and Rahul."
3. "What is the simplest way to settle up Goa Trip?"
4. "Rahul paid me 3,000 for the villa. Write that down."
5. "Show the last five expenses in Goa Trip and their categories."

## Step 2: Technical specs

| Field               | Answer                                                                                                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection type     | Existing MCP                                                                                                                                                                                       |
| MCP endpoint        | https://app.wavs.co.in/api/mcp                                                                                                                                                                     |
| Transport           | Streamable HTTP (stateless JSON replies over POST)                                                                                                                                                 |
| Documentation URL   | https://wavs.co.in/en/mcp                                                                                                                                                                          |
| Authentication      | OAuth 2.1 with PKCE, dynamic client registration (RFC 7591). No client ID or secret to enter. Protected-resource metadata: https://app.wavs.co.in/.well-known/oauth-protected-resource/api/mcp     |
| Access requirements | A free Waves account. The person signs in and approves on https://app.wavs.co.in/oauth/consent.                                                                                                    |
| Rate limit          | 120 requests a minute per person and client; 429 with Retry-After beyond that.                                                                                                                     |
| Tools               | 30, every one annotated (read-only, additive, destructive). List and data handling: see `claude-directory-submission.md`, sections "Tools" and "Data handling"; paste from there if the form asks. |

## Step 3: Review, test access and questionnaire

- **Test account.** Reuse the reviewer account made for the Claude directory (`wavesapp.hq+claude-review@gmail.com`, seeded Goa Trip and Flat 4B groups). Send its password by email only when Meta asks, never in a form field. Steps for the reviewer are the same as in `claude-directory-submission.md`, "Reviewer test instructions", with "Muse, Settings, Connectors" in place of Claude's connector screen. A separate Muse-only account would make revocation cleaner but needs a production write by the dev session, with the owner's OK.
- **Data processing questionnaire** (reported by one guide, unconfirmed). Answers: data is read and written only in the person's own account; Waves never receives the chat, only tool calls; nothing is sold or used for ads; tokens last one hour; the person disconnects in Waves Settings, Connected apps.
- **Business verification** (reported, unconfirmed): the owner's own details and identity, as for the Claude submission.

## What the owner does

1. Sign in at platform.muse.ai with the Meta or work account that should own the listing.
2. Submit a connector, paste Step 1 and Step 2, upload the icon.
3. If the form asks for anything not covered here, send Claude a screenshot or the field names and Claude drafts the answer.
4. Record the submission in `launch-log-2026-12.md`.
