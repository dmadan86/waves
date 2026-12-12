/**
 * Family groups (TDR A87): relationship labels on members, kids as dependents,
 * and the "for" tag on an expense. Read local-first from the mirror, written
 * through the offline queue; who may do what is the server's call (definer
 * RPCs), the helpers in `@waves/core` only decide what to offer.
 *
 * None of this touches a split, a balance or a settle-up: a dependent is not a
 * member, and a tag is a label.
 */

import { useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import {
  dependentSpending,
  materialiseDependents,
  materialiseExpenseDependents,
  MutationKind,
  type DependentSpending,
  type MirrorDependent,
} from '@waves/core';

import { useGroup } from '@/data/hooks';
import { isViewer } from '@/data/types';
import { useViewerId } from '@/lib/auth';
import { useSync } from '@/sync';

export type { MirrorDependent } from '@waves/core';

/** Who I am in this group, and whether I am one of its admins. */
export function useFamilyViewer(groupId: string): { meId: string | null; isAdmin: boolean } {
  const { members } = useGroup(groupId);
  const viewerId = useViewerId();
  return useMemo(() => {
    const me = (members.data ?? []).find((m) => isViewer(m, viewerId) && !m.left_at);
    return { meId: me?.id ?? null, isAdmin: me?.role === 'admin' };
  }, [members.data, viewerId]);
}

/** The family's live dependents, oldest first, with anything queued on this phone. */
export function useDependents(groupId: string): MirrorDependent[] {
  const { mirror, queue } = useSync();
  const { meId } = useFamilyViewer(groupId);
  return useMemo(
    () => materialiseDependents(mirror, queue, { groupId, meId }),
    [mirror, queue, groupId, meId],
  );
}

/** expense id → dependent id, for every tagged expense in the group. */
export function useExpenseDependentTags(groupId: string): ReadonlyMap<string, string> {
  const { mirror, queue } = useSync();
  return useMemo(
    () => materialiseExpenseDependents(mirror, queue, { groupId }),
    [mirror, queue, groupId],
  );
}

/**
 * expense id → the dependent's name, only for dependents still in the family: a
 * tag on a kid who was removed stops showing rather than naming nobody.
 */
export function useExpenseForNames(groupId: string): ReadonlyMap<string, string> {
  const tags = useExpenseDependentTags(groupId);
  const dependents = useDependents(groupId);
  return useMemo(() => {
    const names = new Map(dependents.map((d) => [d.id, d.name]));
    const out = new Map<string, string>();
    for (const [expenseId, dependentId] of tags) {
      const name = names.get(dependentId);
      if (name) out.set(expenseId, name);
    }
    return out;
  }, [tags, dependents]);
}

/** What was spent "for" one dependent: this month and all time, per currency. */
export function useDependentSpending(groupId: string, dependentId: string): DependentSpending {
  const { expenses } = useGroup(groupId);
  const tags = useExpenseDependentTags(groupId);
  return useMemo(() => {
    const live = (expenses.data ?? []).flatMap((e) =>
      e.deleted_at || !e.currentVersion
        ? []
        : [
            {
              id: e.id,
              date: e.currentVersion.expense_date,
              currency: e.currentVersion.currency,
              amount: e.currentVersion.amount,
            },
          ],
    );
    return dependentSpending(live, tags, dependentId, localToday());
  }, [expenses.data, tags, dependentId]);
}

/** Today on this phone's calendar, 'YYYY-MM-DD'. */
function localToday(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function useSetRelationship(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: { memberId: string; relationship: string | null }) =>
      mutate(MutationKind.MemberRelationshipSet, groupId, { ...input }),
  });
}

/** Add (no id) or edit (with the dependent's id) a dependent. Resolves to the id. */
export function useSaveDependent(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (input: {
      id?: string;
      name: string;
      relationship: string;
      birthYear: number | null;
    }): Promise<string> => {
      const id = input.id ?? randomUUID();
      await mutate(MutationKind.DependentSet, groupId, {
        id,
        name: input.name,
        relationship: input.relationship,
        birthYear: input.birthYear,
      });
      return id;
    },
  });
}

export function useRemoveDependent(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (id: string) => mutate(MutationKind.DependentRemove, groupId, { id }),
  });
}

export function useTagExpenseFor(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: { expenseId: string; dependentId: string | null }) =>
      mutate(MutationKind.ExpenseDependentSet, groupId, { ...input }),
  });
}
