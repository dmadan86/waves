/**
 * Three small cards (balances, settle-up plan, confirm expense) for hosts that
 * render MCP Apps (https://modelcontextprotocol.io/extensions/apps/overview).
 * Every tool keeps its text result; the card rides along as `structuredContent`
 * plus `_meta.ui.resourceUri`, so a host with no UI support shows exactly what
 * it showed before. Nothing here moves money or writes: Confirm calls the
 * existing add_expense tool through the host, and Pay only opens a link.
 *
 * Wired in with one call at the end of buildWavesServer.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';

import { CARDS_HTML, CARDS_MIME, CARDS_URI } from './cardView';
import {
  balancesModel,
  confirmModel,
  confirmText,
  planModel,
  type ExpenseInput,
} from './cardModel';

type Result = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
  structuredContent?: Record<string, unknown>;
};
type Handler = (input: Record<string, unknown>, extra: unknown) => Promise<Result> | Result;
type Registered = { handler: Handler; _meta?: Record<string, unknown>; inputSchema?: unknown };

/** `_meta` linking a tool to the card: the standard key, plus ChatGPT's older alias. */
const cardMeta = () => ({ ui: { resourceUri: CARDS_URI }, 'openai/outputTemplate': CARDS_URI });

const parse = (r: Result): unknown => {
  try {
    return JSON.parse(r.content[0]?.text ?? '');
  } catch {
    return undefined;
  }
};

/** Group name, currency and member names for the confirm card; never throws. */
async function groupContext(supabase: SupabaseClient, groupId: string) {
  const ctx = {
    found: false,
    group: 'Group',
    currency: 'INR',
    names: {} as Record<string, string>,
  };
  try {
    const { data: g } = await supabase
      .from('groups')
      .select('name, default_currency')
      .eq('id', groupId)
      .maybeSingle();
    if (g) {
      ctx.found = true;
      ctx.group = String((g as { name?: string }).name ?? ctx.group);
      ctx.currency = String((g as { default_currency?: string }).default_currency ?? ctx.currency);
    }
    const { data: rows } = await supabase
      .from('group_members')
      .select('id, ghost_name, profile:profiles!profile_id ( display_name )')
      .eq('group_id', groupId)
      .is('left_at', null);
    for (const m of (rows ?? []) as Record<string, unknown>[]) {
      const profile = m.profile as { display_name?: string } | null;
      ctx.names[String(m.id)] = (
        profile?.display_name ??
        (m.ghost_name as string) ??
        'Member'
      ).trim();
    }
  } catch {
    /* names are decoration; the card still shows the ids' amounts */
  }
  return ctx;
}

export function registerCards(server: McpServer, supabase: SupabaseClient): void {
  const tools = (server as unknown as { _registeredTools: Record<string, Registered> })
    ._registeredTools;

  server.registerResource(
    'waves-cards',
    CARDS_URI,
    { mimeType: CARDS_MIME, description: 'Balances, settle-up plan and confirm-expense cards.' },
    async () => ({
      contents: [
        {
          uri: CARDS_URI,
          mimeType: CARDS_MIME,
          text: CARDS_HTML,
          _meta: { ui: { prefersBorder: true } },
        },
      ],
    }),
  );

  /** Keep the tool's text, add the card beside it. */
  const decorate = (
    name: string,
    build: (
      input: Record<string, unknown>,
      data: unknown,
      result: Result,
    ) => Promise<Result['structuredContent']> | Result['structuredContent'],
  ) => {
    const tool = tools[name];
    if (!tool) return;
    const inner = tool.handler;
    tool._meta = { ...tool._meta, ...cardMeta() };
    tool.handler = async (input, extra) => {
      const result = await inner(input, extra);
      if (result.isError) return result;
      const card = await build(input, parse(result), result);
      return card ? { ...result, structuredContent: card } : result;
    };
  };

  decorate('get_balances', (_i, data) => ({ ...balancesModel(data) }));
  decorate('settlement_plan', (i, data) => ({ ...planModel(data, String(i.groupId)) }));

  const add = tools.add_expense;
  if (!add) return; // read-only server: no write tool to confirm

  decorate('add_expense', async (i) => ({
    ...confirmModel(
      i as unknown as ExpenseInput,
      await groupContext(supabase, String(i.groupId)),
      'added',
    ),
  }));

  // Same inputs as add_expense, writes nothing: shows the card, Confirm calls add_expense.
  server.registerTool(
    'confirm_expense',
    {
      description:
        'Show the user an expense to confirm BEFORE adding it. Takes the same arguments as add_expense and writes nothing; the user taps Confirm on the card (or says yes) and then add_expense runs with these arguments.',
      inputSchema: add.inputSchema as never,
      _meta: cardMeta(),
    },
    (async (input: Record<string, unknown>): Promise<Result> => {
      const ctx = await groupContext(supabase, String(input.groupId));
      // A group the token cannot see (e.g. a company this assistant is not linked to) gets no card.
      if (!ctx.found) {
        return {
          isError: true,
          content: [
            {
              type: 'text',
              text: 'That group is not available to this assistant. Check the id with list_groups.',
            },
          ],
        };
      }
      const card = confirmModel(input as unknown as ExpenseInput, ctx, 'pending');
      return {
        content: [{ type: 'text', text: confirmText(card) }],
        structuredContent: { ...card },
      };
    }) as never,
  );
}
