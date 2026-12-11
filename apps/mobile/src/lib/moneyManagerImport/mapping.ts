/**
 * The category step of a Money Manager import, without React.
 *
 * Every category in the file gets a starting answer before the person sees the
 * list: one of their own categories with the same name, Money Manager's
 * defaults matched to ours, the keyword guess, or the catch-all. They change
 * what they disagree with; nothing is imported under a category they did not
 * get to see.
 */

import {
  mmCategoryGroups,
  suggestMmCategory,
  type MmCategoryGroup,
  type MmCategoryTarget,
  type MmRow,
  type TxnKind,
} from '@waves/core';

/** A category the person could choose for one kind of entry. */
export interface MmChoice {
  readonly id: string;
  readonly label: string;
}

export interface MmChoices {
  readonly expense: readonly MmChoice[];
  readonly income: readonly MmChoice[];
}

/** A starting answer for every category in the file. */
export function initialTargets(
  groups: readonly MmCategoryGroup[],
  choices: MmChoices,
  country?: string | null,
): Record<string, MmCategoryTarget> {
  return Object.fromEntries(
    groups.map((group) => [
      group.key,
      {
        kind: 'category',
        id: suggestMmCategory(group.name, group.kind, choices[group.kind], country),
      } satisfies MmCategoryTarget,
    ]),
  );
}

/** How many entries the current answers import, and how many they leave out. */
export function mappingCounts(
  groups: readonly MmCategoryGroup[],
  targets: Readonly<Record<string, MmCategoryTarget>>,
): { readonly importing: number; readonly skipping: number } {
  let importing = 0;
  let skipping = 0;
  for (const group of groups) {
    if (targets[group.key]?.kind === 'category') importing += group.count;
    else skipping += group.count;
  }
  return { importing, skipping };
}

/** The file's categories of one kind, as the step lists them. */
export function groupsOfKind(rows: readonly MmRow[], kind: TxnKind): MmCategoryGroup[] {
  return mmCategoryGroups(rows).filter((group) => group.kind === kind);
}

/** What a file holds, for the preview. Totals are per currency, minor units. */
export interface MmSummary {
  readonly expenses: number;
  readonly incomes: number;
  readonly spent: Readonly<Record<string, bigint>>;
  readonly earned: Readonly<Record<string, bigint>>;
}

export function summarise(rows: readonly MmRow[]): MmSummary {
  let expenses = 0;
  let incomes = 0;
  const spent: Record<string, bigint> = {};
  const earned: Record<string, bigint> = {};
  for (const row of rows) {
    const bucket = row.kind === 'income' ? earned : spent;
    if (row.kind === 'income') incomes += 1;
    else expenses += 1;
    bucket[row.currency] = (bucket[row.currency] ?? 0n) + row.amount;
  }
  return { expenses, incomes, spent, earned };
}
