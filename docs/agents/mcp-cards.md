# MCP cards (balances, settle-up plan, confirm expense)

Researched 2026-11-29. Code: `apps/agent-mcp/src/cards.ts`, `cardModel.ts`, `cardView.ts`.

## The standard: MCP Apps

Interactive UI from an MCP server is the official **MCP Apps** extension (id `io.modelcontextprotocol/ui`, SEP-1865).
Stable spec version **2026-01-26** (created 2025-11-21).
Sources: [overview](https://modelcontextprotocol.io/extensions/apps/overview),
[spec](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx),
[client matrix](https://modelcontextprotocol.io/extensions/client-matrix) (all read 2026-11-29).

- UI is a resource with a `ui://` URI and MIME type `text/html;profile=mcp-app`. `resources/read` returns `contents[]` with `text` (or base64 `blob`) and optional `_meta.ui`.
- A tool links to it with `_meta.ui.resourceUri`. The flat `_meta["ui/resourceUri"]` is deprecated. Optional `_meta.ui.visibility`: `["model","app"]` (default both).
- Resource `_meta.ui`: `csp` (`connectDomains`, `resourceDomains`, `frameDomains`, `baseUriDomains`), `permissions`, `domain`, `prefersBorder`.
- Default CSP when `csp` is omitted: `default-src 'none'`; inline script/style allowed; `img-src`/`media-src` `'self' data:`; `connect-src 'none'`; no frames. The iframe is sandboxed (`allow-scripts allow-same-origin`, different origin from the host).
- Bridge: JSON-RPC 2.0 over `postMessage` between the iframe and the host. The View sends `ui/initialize` (protocolVersion, appInfo, appCapabilities) and gets `hostContext`, then sends `ui/notifications/initialized`. The host pushes `ui/notifications/tool-input` and `ui/notifications/tool-result` (a normal `CallToolResult`), and `ui/notifications/host-context-changed`. The View can call `tools/call`, `ui/open-link {url}`, `ui/message`, `ui/update-model-context`, `ui/request-display-mode`, and notify `ui/notifications/size-changed {width,height}`. The host sends `ui/resource-teardown` before removing the View.
- Theming: `hostContext.theme` is `light` or `dark`; `hostContext.styles.variables` carries CSS variables (`--color-background-primary`, `--color-text-primary`, `--font-sans`, `--border-radius-md`, ...). Hosts suggest `light-dark()`.
- Size limits: the spec states none. Keep the page small (ours is under 12 KB). Not verified per host.
- Spec wobbles worth knowing: the prose says `ui/initialize`, one example code block says `initialize`; the prose CSP default says `connect-src 'none'`, the example uses `'self'`. We follow the prose.

## Host support (as of 2026-11-29)

| Host                                                          | Cards                                                                                                                                                                                                             | Notes                                                                                                                                                                                                                                                |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude (web, Desktop)                                         | Yes                                                                                                                                                                                                               | Listed as MCP Apps client. Claude Code is a client but is a terminal: text fallback.                                                                                                                                                                 |
| ChatGPT                                                       | Yes                                                                                                                                                                                                               | [Apps SDK](https://developers.openai.com/apps-sdk/mcp-apps-in-chatgpt) "implements the open MCP Apps standard". `_meta["openai/outputTemplate"]` is a legacy alias of `_meta.ui.resourceUri`; `window.openai.*` is an optional extra, not used here. |
| Gemini Enterprise                                             | Documented by Google ([guide](https://cloud.google.com/blog/topics/developers-practitioners/devs-guide-to-mcp-apps-in-gemini)); tools are imported as actions and need an admin to enable them. Not tested by us. |
| Consumer Gemini app                                           | Not confirmed. Expect text fallback.                                                                                                                                                                              |
| VS Code Copilot, M365 Copilot, Goose, Postman, MCPJam, Cursor | Listed by the MCP site. Not tested by us.                                                                                                                                                                         |

## Common subset we use

Only: `ui://` resource + `text/html;profile=mcp-app`, `_meta.ui.resourceUri` (plus the `openai/outputTemplate` alias),
`ui/initialize`, `ui/notifications/initialized`, `ui/notifications/tool-result`, `ui/notifications/host-context-changed`,
`ui/notifications/size-changed`, `ui/resource-teardown`, `tools/call`, `ui/open-link`, host theme variables.
No CSP domains, no permissions, no `window.openai`, no external scripts. One HTML page serves all three cards; the tool result's
`structuredContent.card` (`balances`, `plan`, `confirm`) picks the view.

## Fallback

Each tool still returns its original text result, so a host with no MCP Apps support behaves as before.
`structuredContent` is an addition, not a replacement. `confirm_expense` is new and its text says "Not added yet" and what to call next.

## Safety

- Cards never move money. Pay builds a link with `payment_link` (read-only) and asks the host to open it; the user confirms in their own app.
- Confirm is the only write path, and it is the existing `add_expense` through the host bridge. The host may ask the user first. The button disables after one tap so it cannot add twice.
- All data reaches the page through `textContent`; the page has no network access and no `innerHTML`.
- `confirm_expense` is registered only when write tools are (not on a read-only server).
