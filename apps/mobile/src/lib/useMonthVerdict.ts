/**
 * The Personal Home verdict, bound to the phone's data: the ledger, my share of every group
 * expense, the recurring rules, and which fill-the-gap steps this phone can offer. All maths is
 * `monthVerdict` in core; this only gathers its inputs.
 *
 * A shared space (family, couple) passes its own `space` figures instead: its entries are already
 * the group's expenses, so no group shares are added on top.
 */

import { useMemo } from 'react';

import {
  ledgerIncomeAndBills,
  materialiseExpenses,
  materialiseMembers,
  monthVerdict,
  myGroupShares,
  syncedExpenseIds,
  type HouseholdUpcoming,
  type MonthVerdict,
  type PersonalBudget,
  type PersonalTxn,
  type ShareGroup,
} from '@waves/core';

import { useGroups } from '@/data/hooks';
import { usePersonalLedger } from '@/data/personal';
import { isViewer, type ExpenseRow, type MemberRow } from '@/data/types';
import { useViewerId } from '@/lib/auth';
import { useSmsAutoRead } from '@/lib/smsAutoRead';
import { useSmsInboxReader } from '@/lib/smsFeature';
import { useSync } from '@/sync';

export interface VerdictSpace {
  readonly txns: readonly PersonalTxn[];
  readonly budgets: readonly PersonalBudget[];
  readonly upcoming: readonly HouseholdUpcoming[];
  readonly monthlyIncome: bigint;
}

export function useMonthVerdict(
  today: string,
  currency: string,
  space?: VerdictSpace,
): MonthVerdict {
  const { mirror, queue } = useSync();
  const ledger = usePersonalLedger();
  const groups = useGroups();
  const viewerId = useViewerId();
  const smsReader = useSmsInboxReader();
  const smsOn = useSmsAutoRead().enabled;

  const shares = useMemo(() => {
    if (space) return [];
    const input: ShareGroup[] = groups.data.map((group) => {
      const members = materialiseMembers(mirror, queue, {
        groupId: group.id,
      }) as unknown as MemberRow[];
      return {
        id: group.id,
        name: group.name?.trim() || '',
        type: group.type ?? null,
        myMemberIds: members.filter((m) => isViewer(m, viewerId)).map((m) => m.id),
        expenses: materialiseExpenses(mirror, queue, { groupId: group.id }).flatMap((raw) => {
          const expense = raw as unknown as ExpenseRow;
          const v = expense.currentVersion;
          if (!v) return [];
          return [
            {
              id: expense.id,
              deleted: expense.deleted_at !== null,
              date: v.expense_date,
              currency: v.currency,
              category: v.category,
              shares: v.shares.map((s) => ({ memberId: s.member_id, amount: s.amount })),
            },
          ];
        }),
      };
    });
    return myGroupShares(input, syncedExpenseIds(ledger.loans));
  }, [space, groups.data, mirror, queue, viewerId, ledger.loans]);

  return useMemo(() => {
    const month = today.slice(0, 7);
    const figures = space
      ? {
          income: space.monthlyIncome,
          billsDue: space.upcoming
            .filter((b) => b.currency === currency && b.date.slice(0, 7) === month)
            .reduce((sum, b) => sum + b.amount, 0n),
        }
      : ledgerIncomeAndBills(ledger.txns, ledger.recurrings, today, currency);
    return monthVerdict({
      today,
      currency,
      txns: space ? space.txns : ledger.txns,
      shares,
      budgets: space ? space.budgets : ledger.budgets,
      ...figures,
      smsOffer: !space && smsReader && !smsOn,
    });
  }, [space, today, currency, ledger, shares, smsReader, smsOn]);
}
