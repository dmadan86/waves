import { addDays } from '../trip/timeline';
import { vendorPaidFromPool, type VendorLine } from './vendors';
import {
  allowanceAmount,
  entryDelta as entryDeltaOf,
  type CompanyEntry,
  type CompanyCalcMode,
} from './index';

/**
 * Company expenses Phase 4: roles, manager pools (floats) and the wage run.
 * Money is bigint minor units; the server recomputes every figure and these
 * functions only preview and overlay it offline, so the two must agree.
 */

export type CompanyRole = 'owner' | 'manager' | 'employee';

/** group_members.role -> company role. */
export function companyRole(memberRole: string | null | undefined): CompanyRole {
  return memberRole === 'admin' ? 'owner' : memberRole === 'manager' ? 'manager' : 'employee';
}

export interface CompanyPerson {
  readonly memberId: string;
  readonly name: string;
  readonly role: CompanyRole;
  readonly managerId: string | null;
  /** False: names only (an owner or manager shown for context). */
  readonly detail: boolean;
}

/** What the viewer may do; the UI hides everything else so a sync never meets a server rule. */
export interface CompanyCapabilities {
  readonly review: boolean;
  readonly recordAdvance: boolean;
  readonly payWages: boolean;
  readonly manageTeam: boolean;
  readonly promote: boolean;
  readonly allocate: boolean;
  readonly projects: boolean;
}

export function companyCapabilities(role: CompanyRole): CompanyCapabilities {
  const owner = role === 'owner';
  const manager = role === 'manager';
  return {
    review: owner || manager,
    recordAdvance: owner || manager,
    payWages: owner || manager,
    manageTeam: owner || manager,
    promote: owner,
    allocate: owner,
    projects: owner,
  };
}

/** Whom the viewer may record a money entry for: owners any person, managers only their own team. */
export function manageableMemberIds(
  people: readonly CompanyPerson[],
  viewer: { readonly memberId: string; readonly role: CompanyRole },
): string[] {
  if (viewer.role === 'owner')
    return people.filter((p) => p.role !== 'owner').map((p) => p.memberId);
  if (viewer.role === 'manager')
    return people
      .filter((p) => p.role === 'employee' && p.managerId === viewer.memberId)
      .map((p) => p.memberId);
  return [];
}

// ───────────────────────────────────────────────────────────── pools ──

const live = (e: CompanyEntry): boolean => !e.deleted && e.status !== 'rejected';
const counted = (e: CompanyEntry): boolean =>
  !e.deleted && (e.status === 'approved' || e.status === 'reimbursed');

export interface PoolBalance {
  readonly allocated: bigint;
  readonly returned: bigint;
  readonly adjusted: bigint;
  readonly advances: bigint;
  readonly reimbursed: bigint;
  readonly wages: bigint;
  readonly ownSpend: bigint;
  /** Company-paid expenses this manager recorded (paid from the pool). */
  readonly companySpend: bigint;
  readonly cashReturned: bigint;
  /** Confirmed vendor advances/payments this manager recorded. */
  readonly vendorPaid: bigint;
  /** allocated + adjusted - returned - advances - reimbursed - wages - ownSpend - companySpend - vendorPaid + cashReturned. */
  readonly balance: bigint;
}

/**
 * A manager's float from the entries the viewer can read. The server's
 * `waves_company_pool_balance` is authoritative (it also sees employees who have
 * since moved to another team); this is the offline overlay and the test oracle.
 */
export function poolBalance(
  entries: readonly CompanyEntry[],
  managerId: string,
  vendorLines: readonly VendorLine[] = [],
): PoolBalance {
  const vendorPaid = vendorPaidFromPool(vendorLines, managerId);
  let allocated = 0n;
  let returned = 0n;
  let adjusted = 0n;
  let advances = 0n;
  let reimbursed = 0n;
  let wages = 0n;
  let ownSpend = 0n;
  let companySpend = 0n;
  let cashReturned = 0n;
  for (const e of entries) {
    if (e.deleted) continue;
    if (e.paidByCompany) {
      if (e.fundingManagerId === managerId && e.kind === 'expense' && counted(e))
        companySpend += e.amount;
      continue;
    }
    if (e.memberId === managerId) {
      // The manager's own pool movements and own approved spend.
      if (e.kind === 'allocation') allocated += e.amount;
      else if (e.kind === 'pool_return') returned += e.amount;
      else if (e.kind === 'pool_adjustment') adjusted += e.amount;
      else if ((e.kind === 'expense' || e.kind === 'allowance') && counted(e)) ownSpend += e.amount;
      continue;
    }
    if (e.fundingManagerId !== managerId) continue;
    if (e.kind === 'advance' && counted(e)) advances += e.amount;
    else if (e.kind === 'reimbursement' && counted(e)) {
      if (e.direction === 'employee_to_company') cashReturned += e.amount;
      else reimbursed += e.amount;
    } else if ((e.kind === 'wage_payment' || e.kind === 'wages') && live(e)) wages += e.amount;
  }
  return {
    allocated,
    returned,
    adjusted,
    advances,
    reimbursed,
    wages,
    ownSpend,
    companySpend,
    cashReturned,
    vendorPaid,
    balance:
      allocated +
      adjusted -
      returned -
      advances -
      reimbursed -
      wages -
      ownSpend -
      companySpend -
      vendorPaid +
      cashReturned,
  };
}

/** A return or manual adjustment needs a written reason (1-500 characters after trimming). */
export function validPoolReason(reason: string): boolean {
  const t = reason.trim();
  return t.length >= 1 && t.length <= 500;
}

// ─────────────────────────────────────────────────────────── wage run ──

/** Advances still to recover from an employee, as of `through` (inclusive). */
export function outstandingAdvance(
  entries: readonly CompanyEntry[],
  memberId: string,
  through: string,
): bigint {
  let advanced = 0n;
  let recovered = 0n;
  for (const e of entries) {
    if (e.memberId !== memberId || e.deleted) continue;
    // Advances netted into a Phase 3 payment are already settled, and so are the recoveries
    // that payment counted (it links them too).
    if (
      e.kind === 'advance' &&
      e.status === 'approved' &&
      e.reimbursementId === null &&
      e.occurredOn <= through
    )
      advanced += e.amount;
    else if (e.kind === 'wage_payment' && e.reimbursementId === null && e.occurredOn <= through)
      recovered += e.recoveryMinor ?? 0n;
    // An owner's write-off clears part of the advance without cash.
    else if (e.kind === 'advance_writeoff' && e.status === 'approved' && e.reimbursementId === null)
      // any date: a forgiven advance is never recovered by a backdated run
      recovered += e.amount;
    // Cash the employee handed back reduces what they still owe.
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

/**
 * A decimal typed to at most `places` places ("1200.5") times a rate in minor units, rounded once,
 * halves up. Null when the text is not a positive number of that precision. The server applies the same rule.
 */
export function decimalTimesRate(text: string, places: number, rateMinor: bigint): bigint | null {
  const m = new RegExp(`^(\\d{1,9})(?:\\.(\\d{1,${places}}))?$`).exec(text.trim());
  if (!m || rateMinor < 0n) return null;
  const scale = 10n ** BigInt(places);
  const units = BigInt(m[1] ?? '0') * scale + BigInt((m[2] ?? '').padEnd(places, '0') || '0');
  if (units === 0n) return null;
  return (units * rateMinor + scale / 2n) / scale;
}

/** Wages kept back by part payments and not yet paid, for one person. */
export function wageDueOutstanding(entries: readonly CompanyEntry[], memberId: string): bigint {
  let due = 0n;
  for (const e of entries)
    if (e.memberId === memberId && !e.deleted && e.kind === 'wage_payment')
      due += (e.wageDueMinor ?? 0n) - (e.duePaidMinor ?? 0n);
  return due > 0n ? due : 0n;
}

export interface LeavingSettlement {
  /** What the company owes them now (approved claims and bata not yet paid, net of advances). */
  readonly companyOwes: bigint;
  /** What they owe the company now (advances beyond their claims). */
  readonly theyOwe: bigint;
  /** The most an owner can write off: what they owe, never more than the advances still outstanding. */
  readonly writeOffMax: bigint;
}

/** The "End employment" summary: one side or the other, never both. */
export function leavingSettlement(
  entries: readonly CompanyEntry[],
  memberId: string,
): LeavingSettlement {
  const net = owedNet(entries, memberId);
  const theyOwe = net < 0n ? -net : 0n;
  const outstanding = outstandingAdvance(entries, memberId, '9999-12-31');
  return {
    companyOwes: net > 0n ? net : 0n,
    theyOwe,
    writeOffMax: theyOwe < outstanding ? theyOwe : outstanding,
  };
}

function owedNet(entries: readonly CompanyEntry[], memberId: string): bigint {
  let net = 0n;
  for (const e of entries) {
    if (e.memberId === memberId && !e.deleted && counted(e)) net += entryDeltaOf(e);
  }
  return net;
}

export interface WageLineInput {
  readonly calcMode: CompanyCalcMode;
  /** days_rate: "2.5" days at `rateMinor`; fixed_*: `fixedMinor`; typed: `fixedMinor` as typed. */
  readonly days?: string | null;
  /** hours_rate: "7.5" hours at `rateMinor`. qty_rate: "1200" pieces at `rateMinor`. */
  readonly hours?: string | null;
  readonly qty?: string | null;
  readonly rateMinor?: bigint | null;
  readonly fixedMinor?: bigint | null;
  /** Overtime on any line: round_half_up(otHours x otRateMinor) joins the base. */
  readonly otHours?: string | null;
  readonly otRateMinor?: bigint | null;
  /** Approved, unpaid bata / mileage folded into this payment. */
  readonly claimsMinor: bigint;
  readonly outstandingAdvanceMinor: bigint;
  /** Advance taken back, 0..the maximum; null = the maximum. */
  readonly recoveryMinor?: bigint | null;
  readonly deductions?: readonly { readonly label: string; readonly amountMinor: bigint }[];
  /** Signed rounding; at most `maxRoundingMinor` (one major unit) either way. */
  readonly roundingMinor?: bigint;
  readonly maxRoundingMinor?: bigint;
  /** Earlier wages due paid with this line (at most `dueOutstandingMinor`). */
  readonly dueMinor?: bigint;
  readonly dueOutstandingMinor?: bigint;
  /** Cash paid now; null = everything payable. The rest stays as wages due. */
  readonly paidMinor?: bigint | null;
}

export interface WageLine {
  /** Wage base: days / hours / pieces / fixed amount, plus overtime. Folded bata is not in it. */
  readonly base: bigint;
  readonly overtime: bigint;
  readonly claims: bigint;
  readonly gross: bigint;
  /** Advance taken back, never above the maximum (min(outstanding, gross)). */
  readonly recovery: bigint;
  readonly deductions: bigint;
  readonly rounding: bigint;
  /** gross - recovery - deductions + rounding, never negative. */
  readonly net: bigint;
  /** Advance still to recover in a later period. */
  readonly carry: bigint;
  /** net + earlier due paid now. */
  readonly payable: bigint;
  /** Cash paid now. */
  readonly paid: bigint;
  /** Part payment: what stays owed (payable - paid). */
  readonly due: bigint;
}

/** Null when the inputs are not a valid wage (bad days, negative amount, recovery above the maximum, net below zero). */
export function wageLine(input: WageLineInput): WageLine | null {
  let base: bigint | null;
  if (input.calcMode === 'days_rate')
    base = allowanceAmount(input.days ?? '', input.rateMinor ?? -1n);
  else if (input.calcMode === 'hours_rate')
    base = decimalTimesRate(input.hours ?? '', 2, input.rateMinor ?? -1n);
  else if (input.calcMode === 'qty_rate')
    base = decimalTimesRate(input.qty ?? '', 3, input.rateMinor ?? -1n);
  else base = input.fixedMinor ?? -1n;
  if (base === null) return null;
  let overtime = 0n;
  if (input.otHours || input.otRateMinor != null) {
    const ot = decimalTimesRate(input.otHours ?? '', 2, input.otRateMinor ?? -1n);
    if (ot === null) return null;
    overtime = ot;
  }
  base += overtime;
  if (base < 0n || input.claimsMinor < 0n || input.outstandingAdvanceMinor < 0n) return null;
  const gross = base + input.claimsMinor;
  const max = input.outstandingAdvanceMinor < gross ? input.outstandingAdvanceMinor : gross;
  const recovery = input.recoveryMinor ?? max;
  if (recovery < 0n || recovery > max) return null;
  const list = input.deductions ?? [];
  if (list.length > 5 || list.some((d) => d.amountMinor <= 0n || !d.label.trim())) return null;
  const deductions = list.reduce((sum, d) => sum + d.amountMinor, 0n);
  const rounding = input.roundingMinor ?? 0n;
  const cap = input.maxRoundingMinor ?? 0n;
  if (rounding !== 0n && (rounding > cap || rounding < -cap)) return null;
  const net = gross - recovery - deductions + rounding;
  if (net < 0n) return null;
  const due = input.dueMinor ?? 0n;
  if (due < 0n || due > (input.dueOutstandingMinor ?? 0n)) return null;
  const payable = net + due;
  const paid = input.paidMinor ?? payable;
  if (paid < 0n || paid > payable) return null;
  return {
    base,
    overtime,
    claims: input.claimsMinor,
    gross,
    recovery,
    deductions,
    rounding,
    net,
    carry: input.outstandingAdvanceMinor - recovery,
    payable,
    paid,
    due: payable - paid,
  };
}

export const isWageClaim = (e: CompanyEntry): boolean =>
  !e.deleted &&
  e.status === 'approved' &&
  e.reimbursementId === null &&
  (e.kind === 'allowance' || (e.kind === 'expense' && e.calcMode === 'distance_rate'));

/** Unpaid approved bata / mileage up to `through`: what a wage run folds in as "owed". */
export function wageClaims(
  entries: readonly CompanyEntry[],
  memberId: string,
  through: string,
): CompanyEntry[] {
  return entries.filter(
    (e) => e.memberId === memberId && isWageClaim(e) && e.occurredOn <= through,
  );
}

export interface WageRunDraftLine extends WageLine {
  readonly memberId: string;
  readonly calcMode: CompanyCalcMode;
  readonly days: string | null;
  readonly hours: string | null;
  readonly qty: string | null;
  readonly unitLabel: string | null;
  readonly otHours: string | null;
  readonly otRateMinor: bigint | null;
  readonly rateMinor: bigint | null;
  readonly fixedMinor: bigint | null;
  readonly deductionList: readonly { readonly label: string; readonly amountMinor: bigint }[];
  /** True when the owner set the recovery (so it goes on the wire). */
  readonly recoverySet: boolean;
  readonly claimIds: readonly { readonly entryId: string; readonly expectedVersion: number }[];
  readonly outstanding: bigint;
}

export interface WageTerms {
  readonly calcMode: CompanyCalcMode;
  readonly days?: string | null;
  readonly hours?: string | null;
  readonly qty?: string | null;
  readonly unitLabel?: string | null;
  readonly otHours?: string | null;
  readonly otRateMinor?: bigint | null;
  readonly rateMinor?: bigint | null;
  readonly fixedMinor?: bigint | null;
  readonly recoveryMinor?: bigint | null;
  readonly deductions?: readonly { readonly label: string; readonly amountMinor: bigint }[];
  readonly roundingMinor?: bigint;
  readonly dueMinor?: bigint;
  readonly paidMinor?: bigint | null;
}

/**
 * The reviewable list for one period: a line per employee with terms, advance
 * recovery and the net to pay. Employees without terms yet are skipped.
 */
export function buildWageRun(
  entries: readonly CompanyEntry[],
  terms: ReadonlyMap<string, WageTerms>,
  periodEnd: string | ((memberId: string) => string),
  maxRoundingMinor = 0n,
): WageRunDraftLine[] {
  const out: WageRunDraftLine[] = [];
  for (const [memberId, t] of terms) {
    // A person who left is paid only up to their last working day, so the end can differ per person.
    const end = typeof periodEnd === 'function' ? periodEnd(memberId) : periodEnd;
    const claims = wageClaims(entries, memberId, end);
    const outstanding = outstandingAdvance(entries, memberId, end);
    const line = wageLine({
      ...t,
      claimsMinor: claims.reduce((s, c) => s + c.amount, 0n),
      outstandingAdvanceMinor: outstanding,
      maxRoundingMinor,
      dueOutstandingMinor: wageDueOutstanding(entries, memberId),
    });
    if (!line) continue;
    out.push({
      ...line,
      memberId,
      calcMode: t.calcMode,
      days: t.days ?? null,
      hours: t.hours ?? null,
      qty: t.qty ?? null,
      unitLabel: t.unitLabel ?? null,
      otHours: t.otHours ?? null,
      otRateMinor: t.otRateMinor ?? null,
      rateMinor: t.rateMinor ?? null,
      fixedMinor: t.fixedMinor ?? null,
      deductionList: t.deductions ?? [],
      recoverySet: t.recoveryMinor != null,
      claimIds: claims.map((c) => ({ entryId: c.id, expectedVersion: c.version })),
      outstanding,
    });
  }
  return out;
}

export function wageRunTotals(lines: readonly WageRunDraftLine[]): {
  gross: bigint;
  recovery: bigint;
  net: bigint;
  /** Cash going out now (net + earlier due, less what is kept back). */
  paid: bigint;
} {
  return lines.reduce(
    (t, l) => ({
      gross: t.gross + l.gross,
      recovery: t.recovery + l.recovery,
      net: t.net + l.net,
      paid: t.paid + l.paid,
    }),
    { gross: 0n, recovery: 0n, net: 0n, paid: 0n },
  );
}

/** The wire form of one draft line's contractor fields: only what was used, so plain lines keep their old shape. */
export function wageLinePayload(l: WageRunDraftLine): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (l.calcMode === 'hours_rate') out.hours = l.hours;
  if (l.calcMode === 'qty_rate') {
    out.qty = l.qty;
    if (l.unitLabel) out.unitLabel = l.unitLabel;
  }
  if (l.otHours) {
    out.otHours = l.otHours;
    out.otRateMinor = (l.otRateMinor ?? 0n).toString();
  }
  if (l.recoverySet) out.recoveryMinor = l.recovery.toString();
  if (l.deductions > 0n)
    out.deductions = l.deductionList.map((d) => ({
      label: d.label.trim(),
      amountMinor: d.amountMinor.toString(),
    }));
  if (l.rounding !== 0n) out.roundingMinor = l.rounding.toString();
  if (l.payable > l.net) out.dueMinor = (l.payable - l.net).toString();
  if (l.paid !== l.payable) out.paidMinor = l.paid.toString();
  return out;
}

// ─────────────────────────────────────────────────────────── projects ──

/**
 * Approved spend per project: expense + bata + wage base + legacy wages (advances are cash, not spend).
 * A wage payment divided across sites (`splits`, by payment id) counts each site's part, not its own site.
 */
export function projectSpend(
  entries: readonly CompanyEntry[],
  splits?: ReadonlyMap<string, readonly { projectId: string; amountMinor: bigint }[]>,
): Map<string, bigint> {
  const out = new Map<string, bigint>();
  const bump = (projectId: string, amount: bigint): void => {
    if (amount !== 0n) out.set(projectId, (out.get(projectId) ?? 0n) + amount);
  };
  for (const e of entries) {
    if (e.deleted) continue;
    const parts = e.kind === 'wage_payment' ? splits?.get(e.id) : undefined;
    if (parts?.length) {
      for (const part of parts) bump(part.projectId, part.amountMinor);
      continue;
    }
    if (!e.projectId) continue;
    let add = 0n;
    if ((e.kind === 'expense' || e.kind === 'allowance') && counted(e)) add = e.amount;
    else if (e.kind === 'wages') add = e.amount;
    else if (e.kind === 'wage_payment') add = (e.grossMinor ?? e.amount) - (e.claimsMinor ?? 0n);
    bump(e.projectId, add);
  }
  return out;
}

/** Spread `base` over `count` sites in whole minor units; the first sites take the remainder. */
export function evenSplit(base: bigint, count: number): bigint[] {
  if (count <= 0 || base < 0n) return [];
  const n = BigInt(count);
  return Array.from({ length: count }, (_, i) => base / n + (BigInt(i) < base % n ? 1n : 0n));
}

/**
 * Where a wage base goes: one site -> that site; several -> an even split with zero parts dropped
 * (the server needs every part positive); a base too small for the sites collapses to fewer sites.
 */
export function wageSiteSplit(
  base: bigint,
  siteIds: readonly string[],
): { projectId: string | null; splits?: { projectId: string; amountMinor: string }[] } {
  const parts = evenSplit(base, siteIds.length)
    .map((amount, i) => ({ projectId: siteIds[i]!, amountMinor: amount }))
    .filter((part) => part.amountMinor > 0n);
  if (siteIds.length === 1) return { projectId: siteIds[0]! };
  if (parts.length === 0) return { projectId: null };
  if (parts.length === 1) return { projectId: parts[0]!.projectId };
  return {
    projectId: null,
    splits: parts.map((part) => ({
      projectId: part.projectId,
      amountMinor: part.amountMinor.toString(),
    })),
  };
}

/**
 * Does approving this claim need an owner other than its creator? Mirrors the server rule
 * (`waves_company_second_owner_required`): the setting is on with approvals, there are at
 * least two owners, and the claim is owner-raised or at/over the threshold.
 */
export function needsSecondOwner(input: {
  readonly enabled: boolean;
  readonly approvalsEnabled: boolean;
  readonly thresholdMinor: bigint | null;
  readonly ownerCount: number;
  readonly creatorIsOwner: boolean;
  readonly amount: bigint;
}): boolean {
  return (
    input.enabled &&
    input.approvalsEnabled &&
    input.ownerCount > 1 &&
    (input.creatorIsOwner ||
      (input.thresholdMinor !== null && input.amount >= input.thresholdMinor))
  );
}

/** True when the employee already has a wage payment overlapping [start, end] (the server refuses a second). */
export function wagePaidInPeriod(
  entries: readonly CompanyEntry[],
  memberId: string,
  start: string,
  end: string,
): boolean {
  return entries.some(
    (e) =>
      e.memberId === memberId &&
      !e.deleted &&
      e.kind === 'wage_payment' &&
      e.periodStart !== null &&
      e.periodEnd !== null &&
      // Overlapping, or earlier than a period already paid: the server refuses both.
      (e.periodEnd > end || (e.periodStart <= end && start <= e.periodEnd)),
  );
}

/**
 * The stretch to pay a person for next, up to `end`. It starts the day after the last day
 * already paid, so no day is skipped and none is paid twice; someone never paid starts on
 * `firstStart`. Null when they are already paid through `end`.
 */
export function nextWagePeriod(
  entries: readonly CompanyEntry[],
  memberId: string,
  firstStart: string,
  end: string,
): { readonly start: string; readonly end: string } | null {
  let paidThrough: string | null = null;
  for (const e of entries) {
    if (e.memberId !== memberId || e.deleted || e.kind !== 'wage_payment') continue;
    if (e.periodEnd !== null && (paidThrough === null || e.periodEnd > paidThrough))
      paidThrough = e.periodEnd;
  }
  const start = paidThrough === null ? firstStart : addDays(paidThrough, 1);
  return start > end ? null : { start, end };
}

// ──────────────────────────────────────────────────────────── dashboard ──

export interface DashboardStats {
  /** Sum of what the company owes each person (never netted against what others owe it). */
  readonly owes: bigint;
  /** Approved claims not yet paid. */
  readonly pendingPayments: number;
  readonly paidThisMonth: bigint;
  readonly paidLastMonth: bigint;
  /** Percent change vs last month, whole number; null when last month had nothing. */
  readonly paidChangePct: number | null;
  readonly advancesOutstanding: bigint;
  readonly advanceHolders: number;
  /** Company-paid expenses dated this month (approved, GST included). */
  readonly companySpentThisMonth: bigint;
}

const monthOf = (iso: string): string => iso.slice(0, 7);
/** The month before, both as YYYY-MM. */
export function prevMonth(month: string): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** What the company owes each person now (net of what it paid); only people it owes more than zero. */
export function owedByMember(
  entries: readonly CompanyEntry[],
  memberIds: readonly string[],
): Map<string, bigint> {
  const ids = new Set(memberIds);
  const net = new Map<string, bigint>();
  for (const e of entries) {
    if (e.deleted || !ids.has(e.memberId) || !counted(e)) continue;
    net.set(e.memberId, (net.get(e.memberId) ?? 0n) + entryDeltaOf(e));
  }
  for (const [id, n] of net) if (n <= 0n) net.delete(id);
  return net;
}

/** What the viewer's numbers say: money out this month (net payments, reimbursements, wages), owed, advances. */
export function dashboardStats(
  entries: readonly CompanyEntry[],
  memberIds: readonly string[],
  today: string,
): DashboardStats {
  const ids = new Set(memberIds);
  const mine = entries.filter((e) => ids.has(e.memberId) && !e.deleted);
  const thisMonth = monthOf(today);
  const lastMonth = prevMonth(thisMonth);
  let owes = 0n;
  let pending = 0;
  let paid = 0n;
  let paidLast = 0n;
  let advances = 0n;
  let holders = 0;
  for (const id of ids) {
    let net = 0n;
    for (const e of mine) {
      if (e.memberId !== id) continue;
      if (counted(e)) net += entryDeltaOf(e);
    }
    if (net > 0n) owes += net;
    const out = outstandingAdvance(mine, id, '9999-12-31');
    if (out > 0n) {
      advances += out;
      holders += 1;
    }
  }
  for (const e of mine) {
    if (
      isWageClaim(e) ||
      (e.kind === 'expense' && e.status === 'approved' && e.reimbursementId === null)
    )
      pending += 1;
    const payment =
      e.kind === 'wage_payment' ||
      e.kind === 'wages' ||
      (e.kind === 'reimbursement' && e.direction !== 'employee_to_company');
    // A payment still waiting for approval, or rejected, is not money out yet.
    if (!payment || !counted(e)) continue;
    if (monthOf(e.occurredOn) === thisMonth) paid += e.amount;
    else if (monthOf(e.occurredOn) === lastMonth) paidLast += e.amount;
  }
  return {
    owes,
    pendingPayments: pending,
    paidThisMonth: paid,
    paidLastMonth: paidLast,
    paidChangePct: paidLast === 0n ? null : Number(((paid - paidLast) * 100n) / paidLast),
    advancesOutstanding: advances,
    advanceHolders: holders,
    companySpentThisMonth: entries
      .filter(
        (e) =>
          e.paidByCompany &&
          e.kind === 'expense' &&
          counted(e) &&
          monthOf(e.occurredOn) === thisMonth,
      )
      .reduce((sum, e) => sum + e.amount, 0n),
  };
}

/** An advance a wage run has already taken back against cannot be edited or voided (the server refuses it). */
export function advanceRecovered(entries: readonly CompanyEntry[], advance: CompanyEntry): boolean {
  return (
    advance.kind === 'advance' &&
    entries.some(
      (w) =>
        w.memberId === advance.memberId &&
        !w.deleted &&
        w.kind === 'wage_payment' &&
        (w.recoveryMinor ?? 0n) > 0n &&
        w.reimbursementId === null &&
        (w.periodEnd ?? w.occurredOn) >= advance.occurredOn,
    )
  );
}
