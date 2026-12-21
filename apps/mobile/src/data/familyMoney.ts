/**
 * Family money in the end-to-end encrypted store (slice F4), behind the remote flag
 * `shared_e2ee_money`. Expenses, settlements and ghost claims are records merged by the CRDT;
 * balances and settle-up are computed here from the merged store with the shared core money engine.
 * Flag off, or not a Family ('home') group: `useFamilyMoneyOn` is false and nothing here is used.
 */

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { randomUUID } from 'expo-crypto';

import { e2ee, type ExpenseSnapshot, type SettlementSnapshot } from '@waves/core';

import { clockId, e2eeSpace } from '@/e2ee/runtime';
import { useGroup } from '@/data/hooks';
import { useMyMemberId } from '@/data/personalWealth';
import { useViewerId } from '@/lib/auth';
import { useFlagEnabled } from '@/lib/flags';

/** On for one Family group: the flag is on for this account and the group is a Family. */
export function useFamilyMoneyOn(groupId: string): boolean {
  const flag = useFlagEnabled('shared_e2ee_money');
  const { group } = useGroup(groupId);
  return flag && group.data?.type === 'home';
}

function useStore(groupId: string): e2ee.Store {
  const version = useSyncExternalStore(
    e2eeSpace.subscribe,
    () => e2eeSpace.version,
    () => 0,
  );
  return useMemo(
    () => Object.fromEntries(e2eeSpace.snapshot(groupId).map((r) => [r.id, r])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groupId, version],
  );
}

/** Expenses, settlements, net balances and settle-up suggestions, all computed on this phone. */
export function useFamilyMoney(groupId: string): {
  expenses: ExpenseSnapshot[];
  settlements: SettlementSnapshot[];
  balances: ReturnType<typeof e2ee.familyBalances>;
  settleUp: ReturnType<typeof e2ee.familySettleUp>;
} {
  const store = useStore(groupId);
  return useMemo(
    () => ({
      ...e2ee.storeToSnapshots(store),
      balances: e2ee.familyBalances(store),
      settleUp: e2ee.familySettleUp(store),
    }),
    [store],
  );
}

export function useFamilyMoneyWrites(groupId: string) {
  const memberId = useMyMemberId(groupId);
  const viewerId = useViewerId();
  const { members } = useGroup(groupId);
  const me = useCallback(async () => {
    if (!memberId || !viewerId) throw new Error('This space is not ready yet');
    return { memberId, clockId: await clockId(viewerId) };
  }, [memberId, viewerId]);

  /** Add (no id) or edit (existing id) one expense; fields that did not change are not re-sent. */
  const saveExpense = useCallback(
    async (input: Omit<e2ee.ExpenseInput, 'id'> & { id?: string }): Promise<string> => {
      const id = input.id ?? randomUUID();
      await e2eeSpace.upsert(
        groupId,
        await me(),
        id,
        'expense',
        e2ee.expenseRecordData({ ...input, id }),
      );
      return id;
    },
    [groupId, me],
  );

  const deleteExpense = useCallback(
    async (id: string): Promise<void> => e2eeSpace.del(groupId, await me(), id),
    [groupId, me],
  );

  /** A new settlement, or the next status of an existing one (status flags only grow). */
  const saveSettlement = useCallback(
    async (input: e2ee.SettlementInput): Promise<string> => {
      // Only the person paid can mark it received; everyone else starts it as "initiated".
      const who = await me();
      if (input.status && input.status !== 'initiated' && input.to_member_id !== who.memberId)
        throw new Error('Only the person paid can confirm a payment');
      const id = randomUUID();
      await e2eeSpace.upsert(
        groupId,
        await me(),
        id,
        'settlement',
        e2ee.settlementRecordData(input),
      );
      return id;
    },
    [groupId, me],
  );

  const setSettlementStatus = useCallback(
    async (id: string, status: string): Promise<void> => {
      const rec = e2eeSpace.snapshot(groupId).find((r) => r.id === id);
      // A deleted payment stays deleted: re-stamping its fields would bring it back.
      if (!rec || rec.deleted) throw new Error('Settlement not found');
      const who = await me();
      const to = rec.fields.to_member_id?.[0] ?? rec.fields.to?.[0];
      if (status !== 'initiated' && status !== 'disputed' && to !== who.memberId)
        throw new Error('Only the person paid can confirm a payment');
      const data = Object.fromEntries(
        Object.entries(rec.fields)
          .filter(([, f]) => f[0] !== null)
          .map(([k, f]) => [k, f[0]]),
      );
      await e2eeSpace.upsert(groupId, who, id, 'settlement', {
        ...data,
        ...e2ee.statusFlagData(status),
      });
    },
    [groupId, me],
  );

  /** This account takes over a ghost's bills and payments. */
  const claimGhost = useCallback(
    async (ghostId: string, displayName: string): Promise<void> => {
      // Only a placeholder (no account) can be claimed; never an active member.
      if (members.data?.some((m) => m.id === ghostId && m.profile_id))
        throw new Error('That member already has an account');
      const who = await me();
      await e2eeSpace.upsert(
        groupId,
        who,
        `claim:${ghostId}:${who.memberId}`,
        'member_claim',
        e2ee.memberClaimRecordData({ ghostId, account: who.memberId, displayName }),
      );
    },
    [groupId, me, members.data],
  );

  return {
    ready: !!memberId,
    saveExpense,
    deleteExpense,
    saveSettlement,
    setSettlementStatus,
    claimGhost,
  };
}
