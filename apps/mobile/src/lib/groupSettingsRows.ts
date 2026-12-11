/**
 * Which optional rows a group's settings screen shows, by group type. One place,
 * so a row that means nothing for a type (Families inside a household, a tag on a
 * couple) is hidden by the same rule everywhere. Hiding a row never touches the
 * stored setting: a group already on a shared pot or simplified debts keeps them.
 */
import { hasHouseholdHome, ledgerModeOf } from '@waves/core';

export interface GroupSettingsRows {
  /** Organise several households inside a trip or event (`groups.units`). */
  families: boolean;
  /** The short label a group wears on lists instead of its type. */
  tag: boolean;
  /** Switch between splitting and one household pot. */
  sharedPot: boolean;
  /** "Fewer repayments": presentation-only debt simplification. */
  simplify: boolean;
  duplicate: boolean;
}

export function groupSettingsRows(
  group: { type?: string | null; ledger_mode?: string | null } | null | undefined,
): GroupSettingsRows {
  const company = group?.type === 'company';
  // Family and Couple (and any pooled group) are one household: no families inside.
  const household = hasHouseholdHome(group);
  const homeOrCouple = group?.type === 'home' || group?.type === 'couple';
  return {
    families: !company && !household,
    tag: !company && !homeOrCouple,
    // Family/Couple keep the row only while already pooled, so they can see the mode and switch back.
    sharedPot: !company && (!homeOrCouple || ledgerModeOf(group) === 'pool'),
    simplify: !company && !homeOrCouple,
    duplicate: !company && !homeOrCouple,
  };
}
