/**
 * `POST /api/clip/summary` — what the iOS App Clip shows after someone joins.
 *
 * The clip is a thin screen: it does no money maths and no currency formatting
 * (TDR: clients do not compute money). This route answers "what do I owe, to
 * whom, and how do I pay them" in one read, from the same settlement plan the
 * app and the agent tools use.
 *
 * Read-only, and it runs as the caller: the Supabase client carries the
 * caller's own token and the anon key, so RLS decides what they can see. There
 * is no service key here and there must never be one. A group the caller is not
 * in answers 404, the same as one that does not exist.
 */

import { createClient } from '@supabase/supabase-js';
import { settlementPlan } from '@waves/agent-mcp/tools';
import { coarseMethod } from '@waves/api-client';
import {
  buildPaymentUri,
  format,
  money,
  toMajorString,
  type CurrencyCode,
  type PaymentLink,
} from '@waves/core';

export const runtime = 'nodejs';
// Every request is authorized on its own; nothing here may be cached.
export const dynamic = 'force-dynamic';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ClipSummary {
  group: { id: string; name: string; coverEmoji: string | null };
  me: { memberId: string };
  net: { currency: string; balance: string }[];
  pay: {
    toMemberId: string;
    toName: string;
    amount: string;
    currency: string;
    display: string;
    rail: string;
    method: string;
    handle: string | null;
    link: PaymentLink | null;
  }[];
  receive: { fromName: string; display: string }[];
  pendingMine: number;
}

const json = (body: unknown, status: number): Response =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

function bearer(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

/** `en-IN` style tag from the clip, or the neutral default when it is missing or odd. */
function localeOf(value: unknown): string {
  if (typeof value !== 'string') return 'en-US';
  try {
    return Intl.getCanonicalLocales(value.replace(/_/g, '-'))[0] ?? 'en-US';
  } catch {
    return 'en-US';
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!SUPABASE_URL || !ANON_KEY) return json({ error: 'NOT_CONFIGURED' }, 500);

  const token = bearer(request.headers.get('authorization'));
  if (!token) return json({ error: 'UNAUTHORIZED' }, 401);

  let body: { groupId?: unknown; locale?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: 'BAD_REQUEST' }, 400);
  }
  if (typeof body.groupId !== 'string' || !UUID.test(body.groupId)) {
    return json({ error: 'BAD_REQUEST' }, 400);
  }
  const groupId = body.groupId;
  const locale = localeOf(body.locale);

  const supabase = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: auth, error: authError } = await supabase.auth.getUser(token);
  if (authError || !auth.user) return json({ error: 'UNAUTHORIZED' }, 401);

  const { data: group } = await supabase
    .from('groups')
    .select('id, name, cover_emoji')
    .eq('id', groupId)
    .is('deleted_at', null)
    .maybeSingle();
  const { data: me } = await supabase
    .from('group_members')
    .select('id')
    .eq('group_id', groupId)
    .eq('profile_id', auth.user.id)
    .is('left_at', null)
    .maybeSingle();
  // Not a member (or no such group): RLS makes both look the same, so say the same.
  if (!group || !me) return json({ error: 'NOT_FOUND' }, 404);
  const meId = String(me.id);

  const balances = await supabase
    .from('group_balances')
    .select('currency, balance')
    .eq('group_id', groupId)
    .eq('member_id', meId);
  if (balances.error) return json({ error: 'UNAVAILABLE' }, 502);

  const plan = await settlementPlan(supabase, auth.user.id, groupId);
  if ('content' in plan) return json({ error: 'UNAVAILABLE' }, 502);

  const show = (amount: string, currency: string): string =>
    format(money(BigInt(amount), currency as CurrencyCode), { locale, trimZeros: true });

  const summary: ClipSummary = {
    group: {
      id: String(group.id),
      name: String(group.name ?? ''),
      coverEmoji: (group.cover_emoji as string | null) ?? null,
    },
    me: { memberId: meId },
    net: (balances.data ?? [])
      .filter((row) => BigInt(row.balance) !== 0n)
      .map((row) => ({ currency: String(row.currency), balance: String(row.balance) })),
    pay: plan.transfers
      .filter((t) => t.from.isYou)
      .map((t) => {
        const rail = t.to.rail ?? null;
        const handle = t.to.handle ?? null;
        const link =
          rail && handle
            ? buildPaymentUri(
                {
                  railId: rail,
                  handle,
                  payeeName: t.to.name,
                  amount: BigInt(t.amount),
                  currency: t.currency as CurrencyCode,
                  note: `Waves ${group.name ?? ''}`.trim(),
                },
                (value, code) => toMajorString({ minor: value, currency: code }),
              )
            : null;
        // With no saved rail the payment is still recordable: it is "other".
        const recorded = rail ?? 'other';
        return {
          toMemberId: t.to.memberId,
          toName: t.to.name,
          amount: t.amount,
          currency: t.currency,
          display: show(t.amount, t.currency),
          rail: recorded,
          method: coarseMethod(recorded),
          handle,
          link,
        };
      }),
    receive: plan.transfers
      .filter((t) => t.to.isYou)
      .map((t) => ({ fromName: t.from.name, display: show(t.amount, t.currency) })),
    pendingMine: plan.pending.filter(
      (p) => (p.from as { isYou?: boolean } | undefined)?.isYou === true,
    ).length,
  };
  return json(summary, 200);
}
