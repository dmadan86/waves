/**
 * Titles and safety annotations for every tool, in one table.
 *
 * Both directories (Claude, ChatGPT) reject a tool without a title and the hints, and read the hints to decide when
 * to ask the person first. Keeping them here, not at 29 call sites, makes "every tool has them" one test.
 * `openWorldHint` is false everywhere: every tool stays inside the signed-in person's own Waves account.
 *
 * Writes are `destructive` when they delete, void, overwrite or record a settlement (OpenAI: being undoable does not
 * make a tool non-destructive). `idempotent` only where calling twice with the same arguments changes nothing more.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

type Kind = 'read' | 'add' | 'change' | 'change-idempotent';

const META: Record<string, readonly [title: string, kind: Kind]> = {
  whoami: ['Who am I acting as', 'read'],
  list_groups: ['List groups', 'read'],
  list_members: ['List group members', 'read'],
  get_balances: ['Get balances', 'read'],
  settlement_plan: ['Plan who pays whom', 'read'],
  list_expenses: ['List expenses', 'read'],
  list_settlements: ['List settlements', 'read'],
  list_agent_writes: ['What assistants did for me', 'read'],
  get_spending_summary: ['Summarize spending', 'read'],
  payment_link: ['Build a payment hand-off link', 'read'],
  company_overview: ['Business overview', 'read'],
  list_company_people: ['List business people', 'read'],
  list_company_entries: ['List business expense entries', 'read'],
  list_attendance: ['List attendance', 'read'],
  list_work_tasks: ['List work tasks', 'read'],
  list_clients: ['List clients', 'read'],
  list_company_agent_writes: ['What assistants did in the business', 'read'],
  // Shows a confirmation card and writes nothing; only registered on write-capable connections.
  confirm_expense: ['Confirm an expense before adding it', 'read'],
  create_group: ['Create a group', 'add'],
  add_expense: ['Add an expense', 'add'],
  add_expense_with_person: ['Add an expense with one person', 'add'],
  add_people: ['Add people to a group', 'add'],
  invite_link: ['Get a group join link', 'add'],
  add_company_entry: ['Add a business expense claim', 'add'],
  edit_expense: ['Edit an expense', 'change'],
  record_settlement: ['Record a settlement', 'change'],
  set_work_task: ['Create or update a work task', 'change'],
  upsert_client: ['Create or update a client', 'change'],
  save_estimate_draft: ['Save a draft estimate', 'change'],
  delete_expense: ['Delete an expense', 'change-idempotent'],
  set_attendance: ['Mark attendance', 'change-idempotent'],
};
// add_people and invite_link find-or-create, so repeating them adds nothing.
const IDEMPOTENT_ADDS = new Set(['add_people', 'invite_link']);

export function annotationsFor(name: string) {
  const entry = META[name];
  if (!entry) throw new Error(`Tool "${name}" has no title or annotations in toolMeta.ts`);
  const [title, kind] = entry;
  return {
    title,
    readOnlyHint: kind === 'read',
    destructiveHint: kind === 'change' || kind === 'change-idempotent',
    idempotentHint: kind === 'read' || kind === 'change-idempotent' || IDEMPOTENT_ADDS.has(name),
    openWorldHint: false,
  };
}

/** Makes every later `registerTool` on this server carry its title and annotations. */
export function annotateTools(server: McpServer): void {
  const original = server.registerTool.bind(server) as (...a: unknown[]) => unknown;
  (server as unknown as { registerTool: unknown }).registerTool = (
    name: string,
    config: Record<string, unknown>,
    handler: unknown,
  ) => {
    const annotations = annotationsFor(name);
    return original(name, { ...config, title: annotations.title, annotations }, handler);
  };
}
