/** The trip recap's inputs, read off the mirrored ledger: shared by the recap screen and the shared plan card. */

import { recap, resolveCategory, type RecapExpense } from '@waves/core';

import type { ExpenseRow } from '@/data/types';
import { safeBig } from '@/lib/safeBig';
import type { useStrings } from '@/i18n';

export function tripRecap(
  rows: readonly ExpenseRow[],
  group: { start_date?: string | null; end_date?: string | null } | null | undefined,
): ReturnType<typeof recap> {
  const live: RecapExpense[] = rows
    .filter((expense) => expense.currentVersion && !expense.deleted_at)
    .flatMap((expense): RecapExpense[] => {
      const version = expense.currentVersion!;
      const amountMinor = safeBig(version.amount);
      const payers = version.payers.map((payer) => ({
        member: payer.member_id,
        amountMinor: safeBig(payer.amount),
      }));
      // A malformed amount drops the row instead of crashing the recap.
      if (amountMinor === null || payers.some((payer) => payer.amountMinor === null)) return [];
      return [
        {
          id: expense.id,
          date: version.expense_date.slice(0, 10),
          description: version.description,
          category: version.category,
          amountMinor,
          currency: version.currency,
          payers: payers as RecapExpense['payers'],
        },
      ];
    });
  return recap({
    expenses: live,
    startDate: group?.start_date?.slice(0, 10) ?? null,
    endDate: group?.end_date?.slice(0, 10) ?? null,
  });
}

/** A category's name: a custom tag names itself, a built-in comes from the string table. */
export function recapCategoryLabel(
  t: ReturnType<typeof useStrings>['t'],
  rows: readonly ExpenseRow[],
  category: string,
): string {
  const version = rows.find((row) => row.currentVersion?.category === category)?.currentVersion;
  const resolved = resolveCategory(category, version?.category_meta ?? null);
  return resolved.custom ? resolved.label : t.categories[resolved.builtinId ?? 'other'];
}
