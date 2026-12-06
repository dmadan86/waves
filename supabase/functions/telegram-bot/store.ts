/**
 * The real `Store`: service-role reads and writes, every one scoped by the
 * chat's mapped group id. The service role bypasses RLS, so the guard is the
 * code path itself -- a group id only ever comes from `telegram_chats`, never
 * from message text.
 */

import {
  buildApplyExpenseArgs,
  payableFor,
  type NetBalances,
  type PairwiseEdge,
} from '../_shared/core.js';
import type { SupabaseClient } from '../_shared/auth.ts';
import type { ApplyExpenseInput, MemberRow, Store } from './handler.ts';

const UNIQUE_VIOLATION = '23505';

function check<T>(result: { data: T; error: { message: string; code?: string } | null }): T {
  if (result.error) {
    // Codes only: PostgREST messages can echo row values (names).
    throw Object.assign(new Error('db'), { code: result.error.code ?? 'DB' });
  }
  return result.data;
}

export function realStore(db: SupabaseClient): Store {
  const chat: Store['chat'] = async (chatId) => {
    const row = check(
      await db
        .from('telegram_chats')
        .select('group_id, source, group:groups ( default_currency )')
        .eq('chat_id', chatId)
        .maybeSingle(),
    ) as {
      group_id: string;
      source: string | null;
      group: { default_currency: string } | null;
    } | null;
    return row
      ? {
          groupId: row.group_id,
          currency: (row.group?.default_currency ?? 'USD').trim(),
          source: row.source,
        }
      : null;
  };

  const linkedMember: Store['linkedMember'] = async (chatId, tgUserId) => {
    const row = check(
      await db
        .from('telegram_links')
        .select('member_id')
        .eq('chat_id', chatId)
        .eq('tg_user_id', tgUserId)
        .maybeSingle(),
    ) as { member_id: string } | null;
    return row?.member_id ?? null;
  };

  return {
    chat,
    linkedMember,

    async createChat(chatId, title, currency, source) {
      const created = await db
        .from('groups')
        .insert({ name: title, type: 'friends', default_currency: currency })
        .select('id')
        .single();
      const groupId = (check(created) as { id: string }).id;
      const mapped = await db
        .from('telegram_chats')
        .insert({ chat_id: chatId, group_id: groupId, title, source });
      if (mapped.error?.code === UNIQUE_VIOLATION) {
        // Two first messages raced: keep the winner, drop our empty group.
        await db.from('groups').delete().eq('id', groupId);
        const winner = await chat(chatId);
        if (winner) return winner.groupId;
      }
      check(mapped);
      return groupId;
    },

    async recordEvent(name, props) {
      // install_id is NOT NULL and only meaningful to the app's rate limit: a fresh id per event.
      check(await db.from('app_events').insert({ install_id: crypto.randomUUID(), name, props }));
    },

    async members(groupId) {
      const rows = check(
        await db
          .from('group_members')
          .select(
            'id, ghost_name, profile_id, vpa, payment_rail, payment_handle, profile:profiles!profile_id ( display_name, default_vpa, payment_rail, payment_handle )',
          )
          .eq('group_id', groupId)
          .is('left_at', null)
          .order('created_at', { ascending: true }),
      ) as {
        id: string;
        ghost_name: string | null;
        profile_id: string | null;
        vpa: string | null;
        payment_rail: string | null;
        payment_handle: string | null;
        profile: {
          display_name: string;
          default_vpa: string | null;
          payment_rail: string | null;
          payment_handle: string | null;
        } | null;
      }[];
      return rows.map((r): MemberRow => {
        const pay = payableFor({
          vpa: r.vpa,
          payment_rail: r.payment_rail,
          payment_handle: r.payment_handle,
          // Never the Waves profile's own payment details: a claimed member's /settle line is posted in a group.
          profile: null,
        });
        return {
          id: r.id,
          name: r.ghost_name ?? r.profile?.display_name ?? 'Member',
          isGhost: r.profile_id === null,
          rail: pay?.rail ?? null,
          handle: pay?.handle ?? null,
        };
      });
    },

    async addGhost(chatId, groupId, tgUserId, name) {
      const created = await db
        .from('group_members')
        .insert({ group_id: groupId, ghost_name: name, role: 'member', joined_via: 'ghost' })
        .select('id')
        .single();
      const memberId = (check(created) as { id: string }).id;
      const linked = await db
        .from('telegram_links')
        .insert({ chat_id: chatId, tg_user_id: tgUserId, member_id: memberId });
      if (linked.error?.code === UNIQUE_VIOLATION) {
        await db.from('group_members').delete().eq('id', memberId);
        const winner = await linkedMember(chatId, tgUserId);
        if (winner) return winner;
      }
      check(linked);
      return memberId;
    },

    async expensesSince(groupId, sinceIso) {
      const { count, error } = await db
        .from('expenses')
        .select('id', { count: 'exact', head: true })
        .eq('group_id', groupId)
        .gte('created_at', sinceIso);
      if (error) throw Object.assign(new Error('db'), { code: error.code ?? 'DB' });
      return count ?? 0;
    },

    async chatsCreatedSince(sinceIso) {
      const { count, error } = await db
        .from('telegram_chats')
        .select('chat_id', { count: 'exact', head: true })
        .gte('created_at', sinceIso);
      if (error) throw Object.assign(new Error('db'), { code: error.code ?? 'DB' });
      return count ?? 0;
    },

    async joinToken(groupId) {
      const row = check(
        await db.from('groups').select('join_token').eq('id', groupId).maybeSingle(),
      ) as { join_token: string | null } | null;
      if (row?.join_token) return row.join_token;
      // The member-only `waves_ensure_group_join_token` needs auth.uid(); this service-role helper is what it calls.
      const minted = await db.rpc('waves_new_group_join_token', {
        p_group_id: groupId,
        p_revoke_existing: false,
      });
      return check(minted) as string | null;
    },

    async applyExpense(input: ApplyExpenseInput) {
      // The same builder and RPC `expense-write` and `/sync` use: one definition of a write.
      const { data, error } = await db.rpc(
        'waves_apply_expense',
        buildApplyExpenseArgs({
          groupId: input.groupId,
          expenseId: input.expenseId,
          authorMemberId: input.authorMemberId,
          description: input.description,
          expenseDate: input.expenseDate,
          currency: input.currency,
          amount: input.amount,
          splitParams: { kind: 'equal' },
          payers: [[input.payerId, input.amount]],
          shares: input.shares,
          clientMutationId: input.clientMutationId,
        }),
      );
      if (error) {
        throw Object.assign(new Error('db'), {
          code: /^([A-Z_]+):/.exec(error.message)?.[1] ?? 'RPC',
        });
      }
      return (data as { replayed?: boolean } | null)?.replayed !== true;
    },

    async balances(groupId) {
      const net: NetBalances = new Map();
      const rows = check(
        await db
          .from('group_balances')
          .select('member_id, currency, balance')
          .eq('group_id', groupId),
      ) as { member_id: string; currency: string; balance: string | number }[];
      for (const r of rows) {
        const per = net.get(r.currency) ?? new Map<string, bigint>();
        per.set(r.member_id, BigInt(r.balance));
        net.set(r.currency, per);
      }
      const pairs = check(
        await db
          .from('pairwise_balances')
          .select('from_member_id, to_member_id, currency, amount')
          .eq('group_id', groupId),
      ) as {
        from_member_id: string;
        to_member_id: string;
        currency: string;
        amount: string | number;
      }[];
      const edges: PairwiseEdge[] = pairs
        .map((p) => ({
          from: p.from_member_id,
          to: p.to_member_id,
          currency: p.currency,
          amount: BigInt(p.amount),
        }))
        .filter((e) => e.amount > 0n);
      return { net, edges };
    },

    async lastExpense(groupId, memberId) {
      const row = check(
        await db
          .from('expenses')
          .select(
            'id, current:expense_versions!expenses_current_version_id_fkey ( description, amount, currency )',
          )
          .eq('group_id', groupId)
          .eq('created_by', memberId)
          .is('deleted_at', null)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ) as {
        id: string;
        current: { description: string; amount: string | number; currency: string } | null;
      } | null;
      if (!row?.current) return null;
      return {
        id: row.id,
        description: row.current.description,
        amount: BigInt(row.current.amount),
        currency: row.current.currency.trim(),
      };
    },

    async deleteExpense(groupId, expenseId, memberId) {
      // What `waves_delete_expense` does, minus the auth.uid() check the bot cannot satisfy.
      check(
        await db
          .from('expenses')
          .update({ deleted_at: new Date().toISOString(), deleted_by: memberId })
          .eq('id', expenseId)
          .eq('group_id', groupId)
          .is('deleted_at', null),
      );
      check(
        await db.from('activity_log').insert({
          group_id: groupId,
          actor_member_id: memberId,
          verb: 'deleted',
          object_type: 'expense',
          object_id: expenseId,
          payload: {},
        }),
      );
    },

    async setPayHandle(memberId, rail, handle) {
      check(
        await db
          .from('group_members')
          .update({ payment_rail: rail, payment_handle: handle })
          .eq('id', memberId),
      );
    },
  };
}
