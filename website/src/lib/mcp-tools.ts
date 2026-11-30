/**
 * The tools the Waves MCP server offers, in the order the app registers them.
 *
 * Source of truth: `apps/agent-mcp/src/tools.ts`, `cards.ts` and `companyTools.ts`
 * (every `registerTool` call). `payment_link` builds a link rather than reading
 * data, and `confirm_expense` only shows a card; neither writes, so both are
 * listed as reads. `company` tools work only in the one company a connection is
 * linked to at consent, while its owner allows assistants. If a tool is
 * added, removed or renamed there, change this list in the same commit — the
 * dictionary's `mcpPage.toolDoes` is keyed by these names and the type checker
 * will point at any translation that falls behind.
 */
export const mcpTools = [
  { name: 'whoami', kind: 'read' },
  { name: 'list_groups', kind: 'read' },
  { name: 'list_members', kind: 'read' },
  { name: 'get_balances', kind: 'read' },
  { name: 'settlement_plan', kind: 'read' },
  { name: 'list_settlements', kind: 'read' },
  { name: 'list_expenses', kind: 'read' },
  { name: 'list_agent_writes', kind: 'read' },
  { name: 'payment_link', kind: 'read' },
  { name: 'confirm_expense', kind: 'read' },
  { name: 'create_group', kind: 'write' },
  { name: 'add_expense', kind: 'write' },
  { name: 'add_expense_with_person', kind: 'write' },
  { name: 'edit_expense', kind: 'write' },
  { name: 'delete_expense', kind: 'write' },
  { name: 'record_settlement', kind: 'write' },
  { name: 'add_people', kind: 'write' },
  { name: 'invite_link', kind: 'write' },
  { name: 'company_overview', kind: 'read', company: true },
  { name: 'list_company_people', kind: 'read', company: true },
  { name: 'list_company_entries', kind: 'read', company: true },
  { name: 'list_attendance', kind: 'read', company: true },
  { name: 'list_work_tasks', kind: 'read', company: true },
  { name: 'list_clients', kind: 'read', company: true },
  { name: 'list_company_agent_writes', kind: 'read', company: true },
  { name: 'add_company_entry', kind: 'write', company: true },
  { name: 'set_attendance', kind: 'write', company: true },
  { name: 'set_work_task', kind: 'write', company: true },
  { name: 'upsert_client', kind: 'write', company: true },
  { name: 'save_estimate_draft', kind: 'write', company: true },
] as const;

export type McpToolName = (typeof mcpTools)[number]['name'];

/** Where the server answers, and the document clients use to find sign-in. */
export const mcpEndpoint = (appUrl: string) => `${appUrl}/api/mcp`;
export const mcpMetadataUrl = (appUrl: string) =>
  `${appUrl}/.well-known/oauth-protected-resource/api/mcp`;
