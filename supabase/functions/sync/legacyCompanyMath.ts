/**
 * The company entry maths of the 1.3.4-1.3.6 apps, kept so a test can ask an OLD client what balance it would
 * show for the rows the sync function sends it. Copied from packages/core/src/company at commit 2f20b47c7
 * (Release 1.3.6): `counts`, `entryDelta` and `outstandingAdvance` are verbatim; the row parser keeps the fields
 * those read and, like the old one, ignores every column it does not know (wage_due_minor, due_paid_minor).
 * Never update this to follow the app: it is the app that already shipped.
 */
export interface OldEntry {
  memberId: string;
  paidByCompany: boolean;
  kind: string;
  amount: bigint;
  occurredOn: string;
  direction: string | null;
  status: string;
  reimbursementId: string | null;
  coversClaims: boolean;
  grossMinor: bigint | null;
  claimsMinor: bigint | null;
  recoveryMinor: bigint | null;
  deleted: boolean;
}

function optBig(v: string | number | null | undefined): bigint | null {
  return v === null || v === undefined ? null : BigInt(String(v));
}

export function oldEntryFromRow(row: Record<string, unknown>): OldEntry {
  return {
    memberId: (row.member_id as string | null) ?? '',
    paidByCompany: row.paid_by_company === true,
    kind: row.entry_kind as string,
    amount: BigInt(String(row.amount)),
    occurredOn: String(row.occurred_on).slice(0, 10),
    direction: (row.direction as string | null | undefined) ?? null,
    status: (row.status as string | null | undefined) ?? 'approved',
    reimbursementId: (row.reimbursement_id as string | null) ?? null,
    coversClaims: row.reimbursement_details !== null && row.reimbursement_details !== undefined,
    grossMinor: optBig(row.gross_minor as string | number | null),
    claimsMinor: optBig(row.claims_minor as string | number | null),
    recoveryMinor: optBig(row.recovery_minor as string | number | null),
    deleted: row.deleted_at !== null && row.deleted_at !== undefined,
  };
}

function counts(entry: OldEntry): boolean {
  return !entry.deleted && (entry.status === 'approved' || entry.status === 'reimbursed');
}

/** The entry's effect on "company owes employee" (wages: none). */
export function oldEntryDelta(entry: OldEntry): bigint {
  if (!counts(entry) || entry.paidByCompany) return 0n;
  switch (entry.kind) {
    case 'expense':
    case 'allowance':
      return entry.amount;
    case 'advance':
      return -entry.amount;
    case 'reimbursement':
      return entry.direction === 'employee_to_company' ? entry.amount : -entry.amount;
    case 'wages':
      return 0n;
    case 'allocation':
    case 'pool_return':
    case 'pool_adjustment':
    case 'pool_request':
      return 0n;
    case 'wage_payment':
      return (entry.recoveryMinor ?? 0n) - (entry.claimsMinor ?? 0n);
  }
  throw new Error(`the old app has no kind ${entry.kind}`);
}

/** Advances still to recover from an employee, as of `through` (inclusive). */
export function oldOutstandingAdvance(
  entries: readonly OldEntry[],
  memberId: string,
  through: string,
): bigint {
  let advanced = 0n;
  let recovered = 0n;
  for (const e of entries) {
    if (e.memberId !== memberId || e.deleted) continue;
    if (
      e.kind === 'advance' &&
      e.status === 'approved' &&
      e.reimbursementId === null &&
      e.occurredOn <= through
    )
      advanced += e.amount;
    else if (e.kind === 'wage_payment' && e.reimbursementId === null && e.occurredOn <= through)
      recovered += e.recoveryMinor ?? 0n;
    else if (
      e.kind === 'reimbursement' &&
      e.direction === 'employee_to_company' &&
      e.status === 'approved' &&
      e.reimbursementId === null &&
      !e.coversClaims &&
      e.occurredOn <= through
    )
      recovered += e.amount;
  }
  return advanced > recovered ? advanced - recovered : 0n;
}

/** What the old statement shows: the sum of entryDelta over the member's rows. */
export function oldBalance(rows: readonly Record<string, unknown>[], memberId: string): bigint {
  return rows
    .map(oldEntryFromRow)
    .filter((e) => e.memberId === memberId)
    .reduce((sum, e) => sum + oldEntryDelta(e), 0n);
}

/** The wage base the old reports use for a payment: gross - claims. */
export function oldWageBase(row: Record<string, unknown>): bigint {
  const e = oldEntryFromRow(row);
  return (e.grossMinor ?? e.amount) - (e.claimsMinor ?? 0n);
}
