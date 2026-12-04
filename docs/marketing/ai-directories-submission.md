# Waves in the other assistants: ChatGPT, Codex, Grok

Researched 2026-12-04 from the vendors' own docs. Nothing here has been submitted; each portal needs the owner's identity. Same server everywhere: `https://app.wavs.co.in/api/mcp`, OAuth 2.1 with dynamic registration. Copy (name, description, URLs, tools, data handling) is in `claude-directory-submission.md`; the reviewer account is the same one.

## ChatGPT apps / plugins directory (platform.openai.com/plugins)

Source: developers.openai.com/plugins/deploy/app-review.md.

Steps:

1. OWNER: in the OpenAI Platform dashboard, complete individual or business verification for the name to publish under. An unverified name is rejected. The account needs the `api.apps.write` permission (organisation owners have it) and a global data-residency project (EU residency cannot submit MCP plugins).
2. Open platform.openai.com/plugins, start a submission, enter the MCP server URL, choose OAuth and enter the OAuth details, press Scan Tools. The scan imports tool names, schemas, annotations and server instructions. The origin (scheme, host, port) cannot change between versions.
3. Fill the form, tick every confirmation, Submit for review. One version in review at a time; Cancel Review to edit. Approval is followed by a Publish click; a plugin only appears after it is published.

Form fields and our answers:

| Field                             | Answer                                                                                                                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plugin name                       | Waves (must not end in "MCP" or "Plugin")                                                                                                                                                                                                             |
| Logo                              | `website/public/brand/waves-mark.png`                                                                                                                                                                                                                 |
| Description                       | Same 500-character text as the Claude pack. No pricing, no upgrade prompts.                                                                                                                                                                           |
| Company URL / privacy policy      | https://wavs.co.in / https://wavs.co.in/en/privacy                                                                                                                                                                                                    |
| MCP details                       | URL above; OAuth; credentials come from dynamic registration, nothing to paste (if the form insists on a client ID, ask the owner to check the form, or register one in Supabase Auth OAuth apps)                                                     |
| Test prompts and expected replies | The five prompts in the Claude pack, with the expected tool and the seeded data: Goa Trip balances (Priya, Rahul, you); a Flat 4B expense added; settlement plan; settlement recorded with status initiated and "no money moved"; last five expenses. |
| Demo account                      | `wavesapp.hq+claude-review@gmail.com`, password in the owner's `claude-review-pass.txt`. Password sign-in on the consent page, no MFA, no email code, works from any network.                                                                         |
| Localisation                      | The app and docs are in English, Hindi, Tamil and Arabic.                                                                                                                                                                                             |

Server rules we already meet (re-checked in `directory-requirements.md`): explicit `readOnlyHint`, `destructiveHint`, `openWorldHint` booleans on every tool; no money transfer (5.2); no ads; privacy policy covers data; permissions limited to the person's own account.

Video and UI: the portal page does not ask for a walkthrough video, and a UI component is optional (a CSP is only needed if the server returns UI). Waves returns no UI component, so neither is required. If the portal does ask for a video, the script is: sign in on the consent page with the demo account (10 s), approve (5 s), ask the five prompts one by one and show each answer (60 s), disconnect in Settings, Connected apps (10 s). Under two minutes, no voice-over needed.

Owner must do: identity or business verification, permissions, press Submit and later Publish, answer reviewer email.

## Codex

No public directory or registry exists for Codex-only MCP servers; Codex reads servers from its own config. The ChatGPT plugin directory above is the one listing (the plugin submission page names Codex as a surface, so an approved plugin is also available there). So the "submission" is a docs snippet, now a Codex tab on https://wavs.co.in/en/mcp (website PR #2300):

```toml
# ~/.codex/config.toml (or .codex/config.toml in a trusted project)
[mcp_servers.waves]
url = "https://app.wavs.co.in/api/mcp"
```

then `codex mcp login waves` (add `--no-browser` on a machine without one) and `codex mcp list`. OAuth is the default `auth` mode. Owner must do: nothing.

## xAI Grok

- Grok app (grok.com): users add a custom connector themselves at grok.com/connectors, New connector, Custom, paste the public server URL, then sign in. Already documented on /en/mcp (Grok tab). No submission process for the connectors catalog was found; xAI maintains it. Some third-party writing mentions an xAI "Grok Bot" marketplace form, which is unconfirmed and not for grok.com connectors: not pursued. Owner can ask xAI by email if a catalog slot is wanted.
- xAI API: remote MCP is supported in the Responses API (`tools: [{ "type": "mcp", "server_url": ..., "server_label": ... }]`) and the xAI SDK. The docs describe a static `authorization` header and `headers`, not an OAuth flow, so Waves (OAuth only) cannot be called from the API without the developer supplying a token. Document only; no snippet added to the page since it would not work end to end.

Owner must do: nothing for the app. Possible optional step: write to xAI to ask about listing.
