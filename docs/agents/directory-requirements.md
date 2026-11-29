# Assistant directory requirements (checked 2026-11-29)

Official pages only. Re-check each portal before submitting: both directories change their wording.

## Anthropic: Claude Connectors Directory (remote MCP)

Sources: https://claude.com/docs/connectors/directory and https://claude.com/docs/connectors/building/submission.md (read 2026-11-29).

- Submit at claude.ai/directory/manage, "Submit new", "MCP connector". Any paid Claude plan; on Team and Enterprise an Owner submits.
- Every tool needs a `title` and the applicable `readOnlyHint` or `destructiveHint`. The portal flags tools missing them.
- OAuth 2.0 for authenticated servers. No domain-ownership proof is needed for the directory.
- Listing fields: name (100 chars), one-liner (200), description (2,000), 1 to 5 categories, documentation URL, privacy policy URL, support contact, icon, URL slug (permanent once published).
- Portal steps: Connection, Tools, Listing, Use cases, Company, Authentication, Data handling, Test and launch, Compliance, Review. Seven policy acknowledgements, all required (directory guidelines, first-party API, financial transactions, AI media, prompt injection, conversation data, public docs).
- Do not enter credentials in the portal. A Verified review asks for test access by email.
- After submit: automated scan, listed as Community by default; some get human review. Escalation: mcp-review@anthropic.com.
- Policy: Software Directory Policy and Terms (support.claude.com articles 13145358 and 13145338). From the earlier research note: no money transfer, no ads, no conversation data collection.

## OpenAI: ChatGPT Plugin Directory (MCP)

Sources: https://developers.openai.com/plugins/deploy/app-review.md and https://developers.openai.com/plugins/plugin-guidelines.md (read 2026-11-29). A search result summary said the older Apps SDK submission pages were replaced by these; the two sources disagree on whether annotation justifications are still needed (the guidelines say no, the errors page still lists `justification_required`). Check the live portal.

- Identity verification (individual or business) in the OpenAI Platform dashboard for the publishing name. Unverified names are rejected. Needs permission `api.apps.write`.
- EU data-residency projects cannot submit MCP plugins; use a global project.
- Public production HTTPS server. Domain verification challenge and a successful, current "Scan Tools".
- `readOnlyHint`, `destructiveHint` and `openWorldHint` must be explicit booleans on every tool (guidelines 6.3). Being undoable does not justify `destructiveHint: false`. Reviewers use the server's annotations; fix on the server and rescan.
- OAuth: credentials go in the portal. A demo account with sample data is required: no sign-up, no MFA, works outside company networks.
- Listing: name, logo, description, company and privacy policy URLs, test prompts with expected responses, localisation, confirmations. No support field on the page; support goes through OpenAI support with the submission ID.
- Guidelines: no money transfers or trades (5.2); no ads (5.4); no subscription promotion or upgrade prompts, no pricing in descriptions (5.1, 1.3); privacy policy covering data categories, purposes, recipients, retention and controls (4.1); permissions limited to what is needed (4.4); names must not end in "MCP" or "Plugin" and should not be a single generic word (1.3).

## MCP specification: tool annotations

Source: https://modelcontextprotocol.io/specification/2025-06-18/schema (ToolAnnotations, read 2026-11-29).

| Field             | Meaning                                                                                        | Default |
| ----------------- | ---------------------------------------------------------------------------------------------- | ------- |
| `title`           | Human-readable title                                                                           | none    |
| `readOnlyHint`    | Tool does not modify its environment                                                           | false   |
| `destructiveHint` | May perform destructive updates; false means additive only. Meaningful only when not read-only | true    |
| `idempotentHint`  | Repeating with the same arguments has no further effect. Meaningful only when not read-only    | false   |
| `openWorldHint`   | Interacts with an open world of external entities                                              | true    |

All fields are optional in the spec and are hints only; the directories above make them effectively required. The spec's `Tool.title` is also a top-level optional field; we set both it and `annotations.title`.

## What Waves does about it

- `apps/agent-mcp/src/toolMeta.ts` holds the title and annotations for all 30 tools; registering a tool not in the table throws, and `directoryReady.test.ts` checks every tool has them.
- Reads: readOnly true. Delete, edit and record-settlement: destructive true. All tools: openWorld false (a person's own Waves account).
