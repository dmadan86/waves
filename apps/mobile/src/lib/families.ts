/** The family lens helpers live in @waves/core so the web shares them. */
export {
  createFamily,
  familyBalanceItems,
  familyEmoji,
  familyLabel,
  familyOf,
  familyRows,
  familyTransfers,
  hasFamilies,
  placeMember,
  warningTransfers,
  withFamily,
  type FamilyBalanceItem,
  type FamilyGroup,
} from '@waves/core';

/** The group header's verdict line. In a family, the settler's balance is the
 *  family's and everyone else is only told who settles for them (owner rule). */
export function balanceVerdict(
  balance: bigint,
  family: { settlerName: string | null; forFamily: boolean },
  t: {
    allSettled: string;
    youAreOwed: string;
    youOwe: string;
    families: { settlesForYou: string; familyOwes: string; familyIsOwed: string };
  },
): string {
  if (family.settlerName) return t.families.settlesForYou.replace('{name}', family.settlerName);
  if (balance === 0n) return t.allSettled;
  if (family.forFamily) return balance > 0n ? t.families.familyIsOwed : t.families.familyOwes;
  return balance > 0n ? t.youAreOwed : t.youOwe;
}

/** Payments waiting on the viewer's confirmation: to them, or to their family's
 *  settler with no account — never one the viewer made, which the server
 *  refuses to let a payer confirm. */
export function awaitingMyConfirm<
  S extends { status: string; from_member_id: string; to_member_id: string },
>(
  settlements: readonly S[],
  ledger: { myMemberId: string | null; confirmsFor: ReadonlySet<string> },
): S[] {
  return settlements.filter(
    (settlement) =>
      settlement.status === 'initiated' &&
      settlement.from_member_id !== ledger.myMemberId &&
      ledger.confirmsFor.has(settlement.to_member_id),
  );
}
