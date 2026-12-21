/**
 * Spending analytics over the shared ledger: `get_spending_summary`.
 *
 * Read-only, and only over shared groups (trip, home, couple, event, friends,
 * other). Two things it deliberately does not read:
 *   - Business groups. A company is reached through the company_* tools alone,
 *     behind the owner's switch and the connection's binding.
 *   - The private "Me" ledger (`personal_records`). Personal finance stays off
 *     the connector by the owner's decision (2026-12-19); this file never names
 *     that table, and a test holds it to that.
 *
 * Money stays exact: integer minor units as BigInt, returned as decimal
 * strings, and never summed across currencies. A group in INR and one in EUR
 * give two totals, not one meaningless number.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

type ToolResult = {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
};

const ok = (data: unknown): ToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
});
const fail = (message: string): ToolResult => ({
  content: [{ type: 'text', text: message }],
  isError: true,
});

/** Rows read per page, and the most an answer is built from. */
const PAGE = 1000;
export const MAX_EXPENSES = 10_000;

/** One expense as the summary needs it: its current version, flattened. */
export type SpendRow = {
  groupId: string;
  date: string;
  currency: string;
  amount: bigint;
  category: string;
  /** The signed-in person's share across all of their member ids in the group. */
  yourShare: bigint;
};

type Bucket = { count: number; groupTotal: bigint; yourShare: bigint };
const emptyBucket = (): Bucket => ({ count: 0, groupTotal: 0n, yourShare: 0n });
const add = (b: Bucket, r: SpendRow) => {
  b.count += 1;
  b.groupTotal += r.amount;
  b.yourShare += r.yourShare;
};
const out = (b: Bucket) => ({
  count: b.count,
  groupTotal: b.groupTotal.toString(),
  yourShare: b.yourShare.toString(),
});

export type CurrencySummary = {
  currency: string;
  count: number;
  groupTotal: string;
  yourShare: string;
  byCategory: ({ category: string } & ReturnType<typeof out>)[];
  byGroup: ({ groupId: string; groupName: string | null } & ReturnType<typeof out>)[];
  byMonth: ({ month: string } & ReturnType<typeof out>)[];
};

/**
 * Totals per currency, broken down by category, group and month. Pure.
 * Categories and groups are ordered by your share, largest first; months
 * oldest first so a trend reads left to right.
 */
export function summarize(
  rows: readonly SpendRow[],
  groupNames: ReadonlyMap<string, string | null>,
): CurrencySummary[] {
  const byCurrency = new Map<
    string,
    { all: Bucket; cat: Map<string, Bucket>; grp: Map<string, Bucket>; mon: Map<string, Bucket> }
  >();
  for (const r of rows) {
    let c = byCurrency.get(r.currency);
    if (!c) {
      c = { all: emptyBucket(), cat: new Map(), grp: new Map(), mon: new Map() };
      byCurrency.set(r.currency, c);
    }
    add(c.all, r);
    for (const [map, key] of [
      [c.cat, r.category],
      [c.grp, r.groupId],
      [c.mon, r.date.slice(0, 7)],
    ] as const) {
      let b = map.get(key);
      if (!b) map.set(key, (b = emptyBucket()));
      add(b, r);
    }
  }

  const bigDesc = (a: Bucket, b: Bucket) =>
    b.yourShare === a.yourShare
      ? b.groupTotal > a.groupTotal
        ? 1
        : b.groupTotal < a.groupTotal
          ? -1
          : 0
      : b.yourShare > a.yourShare
        ? 1
        : -1;

  return [...byCurrency.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, c]) => ({
      currency,
      ...out(c.all),
      byCategory: [...c.cat.entries()]
        .sort(([, a], [, b]) => bigDesc(a, b))
        .map(([category, b]) => ({ category, ...out(b) })),
      byGroup: [...c.grp.entries()]
        .sort(([, a], [, b]) => bigDesc(a, b))
        .map(([groupId, b]) => ({
          groupId,
          groupName: groupNames.get(groupId) ?? null,
          ...out(b),
        })),
      byMonth: [...c.mon.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, b]) => ({ month, ...out(b) })),
    }));
}

/**
 * (to - from) / from as a percentage to one decimal, rounded half away from zero in BigInt:
 * BigInt division truncates, so rounding the quotient afterwards would turn 0.67 into 0.6.
 */
export function percentChange(from: bigint, to: bigint): number {
  let num = (to - from) * 1000n;
  let den = from;
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const mag = (2n * (num < 0n ? -num : num) + den) / (2n * den);
  return Number(num < 0n ? -mag : mag) / 10;
}

/** Change from `before` to `after`, per currency, on your share and the group total. */
export function compare(before: readonly CurrencySummary[], after: readonly CurrencySummary[]) {
  const currencies = [...new Set([...before, ...after].map((s) => s.currency))].sort((x, y) =>
    x.localeCompare(y),
  );
  return currencies.map((currency) => {
    const b = before.find((s) => s.currency === currency);
    const a = after.find((s) => s.currency === currency);
    const bYours = BigInt(b?.yourShare ?? '0');
    const aYours = BigInt(a?.yourShare ?? '0');
    const bTotal = BigInt(b?.groupTotal ?? '0');
    const aTotal = BigInt(a?.groupTotal ?? '0');
    // A percentage of zero is not a number worth inventing.
    const pct = (from: bigint, to: bigint) => (from === 0n ? null : percentChange(from, to));

    const cats = new Set([
      ...(b?.byCategory ?? []).map((c) => c.category),
      ...(a?.byCategory ?? []).map((c) => c.category),
    ]);
    const byCategory = [...cats]
      .map((category) => {
        const from = BigInt(b?.byCategory.find((c) => c.category === category)?.yourShare ?? '0');
        const to = BigInt(a?.byCategory.find((c) => c.category === category)?.yourShare ?? '0');
        return { category, before: from, after: to, change: to - from };
      })
      .sort((x, y) => {
        const ax = x.change < 0n ? -x.change : x.change;
        const ay = y.change < 0n ? -y.change : y.change;
        return ay > ax ? 1 : ay < ax ? -1 : x.category.localeCompare(y.category);
      })
      .map((c) => ({
        category: c.category,
        yourShareBefore: c.before.toString(),
        yourShareAfter: c.after.toString(),
        change: c.change.toString(),
      }));

    return {
      currency,
      yourShareBefore: bYours.toString(),
      yourShareAfter: aYours.toString(),
      yourShareChange: (aYours - bYours).toString(),
      yourShareChangePercent: pct(bYours, aYours),
      groupTotalBefore: bTotal.toString(),
      groupTotalAfter: aTotal.toString(),
      groupTotalChange: (aTotal - bTotal).toString(),
      byCategory,
    };
  });
}

const toBig = (v: unknown): bigint => {
  if (typeof v === 'bigint') return v;
  if (typeof v === 'number' && Number.isInteger(v)) return BigInt(v);
  if (typeof v === 'string' && /^-?\d+$/.test(v)) return BigInt(v);
  return 0n;
};

type Page = { data: unknown[] | null; error: { message: string } | null };

/**
 * Every row of a query, a page at a time. The API caps one response at 1000 rows (`max_rows`) and says nothing
 * when it does, so a single read would silently drop groups, and with them their expenses.
 */
async function readAll<T>(
  page: (from: number, to: number) => PromiseLike<Page>,
): Promise<T[] | ToolResult> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await page(offset, offset + PAGE - 1);
    if (error) return fail(error.message);
    rows.push(...((data ?? []) as T[]));
    if ((data ?? []).length < PAGE) return rows;
  }
}

/** The shared groups the person can see: never a business, never deleted. */
async function loadGroups(
  supabase: SupabaseClient,
  groupId: string | undefined,
): Promise<Map<string, string | null> | ToolResult> {
  const groups = await readAll<{ id: string; name: string | null }>((from, to) => {
    let query = supabase
      .from('groups')
      .select('id, name')
      .is('deleted_at', null)
      .neq('type', 'company');
    if (groupId) query = query.eq('id', groupId);
    return query.order('id', { ascending: true }).range(from, to);
  });
  if (!Array.isArray(groups)) return groups;
  return new Map(groups.map((g) => [g.id, g.name ?? null]));
}

/**
 * Every member id that is the person, in those groups — including ones they
 * have left, because a share they took on before leaving is still theirs.
 */
async function loadMyMemberIds(
  supabase: SupabaseClient,
  meId: string,
  groupIds: readonly string[],
): Promise<Set<string> | ToolResult> {
  const members = await readAll<{ id: string }>((from, to) =>
    supabase
      .from('group_members')
      .select('id')
      .eq('profile_id', meId)
      .in('group_id', groupIds as string[])
      .order('id', { ascending: true })
      .range(from, to),
  );
  if (!Array.isArray(members)) return members;
  return new Set(members.map((m) => m.id));
}

/** The live expenses dated within [from, to], current version only (ADR-004). */
async function loadRows(
  supabase: SupabaseClient,
  groupIds: readonly string[],
  mine: ReadonlySet<string>,
  from: string,
  to: string,
): Promise<{ rows: SpendRow[]; truncated: boolean } | ToolResult> {
  // Amounts come back as text: a bigint as a JSON number is rounded past 2^53 by JSON.parse, silently.
  const query = (columns: string) =>
    supabase
      .from('expenses')
      .select(columns)
      .in('group_id', groupIds as string[])
      .is('deleted_at', null)
      .gte('current.expense_date', from)
      .lte('current.expense_date', to)
      .order('id', { ascending: true });
  const rows: SpendRow[] = [];
  for (let offset = 0; offset < MAX_EXPENSES; offset += PAGE) {
    const { data, error } = await query(
      `id, group_id,
       current:expense_versions!expenses_current_version_id_fkey!inner (
         expense_date, currency, amount:amount::text, category,
         shares:expense_shares ( member_id, amount:amount::text )
       )`,
    ).range(offset, offset + PAGE - 1);
    if (error) return fail(error.message);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    for (const row of page) {
      // PostgREST types a to-one embed as an array and returns an object; accept either.
      const embedded = row.current as unknown;
      const v = (Array.isArray(embedded) ? embedded[0] : embedded) as
        Record<string, unknown> | null | undefined;
      if (!v) continue;
      const date = String(v.expense_date ?? '');
      // Belt and braces: the embed filter is what bounds the read, this is what bounds the answer.
      if (date < from || date > to) continue;
      const shares = (v.shares ?? []) as { member_id: string; amount: unknown }[];
      rows.push({
        groupId: row.group_id as string,
        date,
        currency: String(v.currency ?? ''),
        amount: toBig(v.amount),
        category: (v.category as string | null) || 'uncategorized',
        yourShare: shares
          .filter((s) => mine.has(s.member_id))
          .reduce((sum, s) => sum + toBig(s.amount), 0n),
      });
    }
    if (page.length < PAGE) return { rows, truncated: false };
  }
  // Every page was full: truncated only if there is an expense past the cap.
  const { data, error } = await query(
    'id, current:expense_versions!expenses_current_version_id_fkey!inner ( expense_date )',
  ).range(MAX_EXPENSES, MAX_EXPENSES);
  if (error) return fail(error.message);
  return { rows, truncated: (data ?? []).length > 0 };
}

const IsoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'A date as YYYY-MM-DD.')
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), 'Not a real date.');

const todayIso = (): string => new Date().toISOString().slice(0, 10);

export function registerSpendingTools(
  server: McpServer,
  supabase: SupabaseClient,
  meId: string,
): void {
  server.registerTool(
    'get_spending_summary',
    {
      description:
        'How much was spent across the person\'s shared groups between two dates: per currency, the group total and the person\'s own share, broken down by category, by group and by month. Pass compareFrom and compareTo to compare with another period ("December against November"): the answer then also gives the change, overall and per category. Covers shared groups only (trips, homes, couples, friends, events). It does not read the private Me ledger or businesses. Settle-ups are not spending and are not counted. Amounts are integer minor units as strings; currencies are never added together.',
      inputSchema: {
        from: IsoDate.describe('First day, inclusive, YYYY-MM-DD.'),
        to: IsoDate.optional().describe('Last day, inclusive, YYYY-MM-DD. Default: today.'),
        groupId: z
          .string()
          .uuid()
          .optional()
          .describe('Only this group, from list_groups. Default: every shared group.'),
        compareFrom: IsoDate.optional().describe(
          'First day of the period to compare against, YYYY-MM-DD.',
        ),
        compareTo: IsoDate.optional().describe(
          'Last day of the period to compare against, YYYY-MM-DD.',
        ),
      },
    },
    async ({ from, to, groupId, compareFrom, compareTo }): Promise<ToolResult> => {
      const end = to ?? todayIso();
      if (from > end) return fail('"from" is after "to".');
      if (Boolean(compareFrom) !== Boolean(compareTo))
        return fail('Give both compareFrom and compareTo, or neither.');
      if (compareFrom && compareTo && compareFrom > compareTo)
        return fail('"compareFrom" is after "compareTo".');

      const groups = await loadGroups(supabase, groupId);
      if (!(groups instanceof Map)) return groups;
      if (groupId && !groups.has(groupId))
        return fail(
          'That group is not available to this assistant. Check the id with list_groups.',
        );
      const period = { from, to: end };
      if (groups.size === 0) return ok({ period, currencies: [], note: 'No shared groups yet.' });

      const ids = [...groups.keys()];
      const mine = await loadMyMemberIds(supabase, meId, ids);
      if (!(mine instanceof Set)) return mine;

      const current = await loadRows(supabase, ids, mine, from, end);
      if (!('rows' in current)) return current;
      const summary = summarize(current.rows, groups);

      if (!compareFrom || !compareTo) {
        return ok({ period, currencies: summary, truncated: current.truncated });
      }

      const earlier = await loadRows(supabase, ids, mine, compareFrom, compareTo);
      if (!('rows' in earlier)) return earlier;
      const earlierSummary = summarize(earlier.rows, groups);
      return ok({
        period,
        comparedWith: { from: compareFrom, to: compareTo },
        currencies: summary,
        comparedCurrencies: earlierSummary,
        change: compare(earlierSummary, summary),
        truncated: current.truncated || earlier.truncated,
      });
    },
  );
}
