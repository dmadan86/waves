/**
 * Company vendors: a named supplier/contractor/landlord with a ledger against the company.
 * A bill is what the company owes; an advance or a payment is what the company paid.
 * Money is bigint minor units. The server is authoritative; this previews and overlays it offline.
 */

export type VendorLineKind = 'bill' | 'advance' | 'payment';
export type VendorLineStatus = 'pending' | 'approved' | 'rejected';

export interface Vendor {
  readonly id: string;
  readonly name: string;
  readonly phone: string | null;
  readonly category: string | null;
  /** All categories, `category` first. */
  readonly categories: readonly string[];
  /** The owner or manager who added them: the only manager who sees them. */
  readonly addedBy: string;
  /** The vendor's own login (group member), once they accepted the invite. */
  readonly memberId: string | null;
  readonly version: number;
  readonly deleted: boolean;
  /** Queued on this phone, not yet saved. */
  readonly pending?: boolean;
}

export interface VendorLine {
  readonly id: string;
  readonly vendorId: string;
  readonly kind: VendorLineKind;
  readonly amount: bigint;
  readonly occurredOn: string;
  readonly note: string | null;
  readonly status: VendorLineStatus;
  readonly createdBy: string;
  /** The manager whose cash pool paid it (owner-paid: null). */
  readonly fundingManagerId: string | null;
  readonly receivedAt: string | null;
  readonly reviewNote: string | null;
  readonly version: number;
  readonly createdAt: string;
  readonly deleted: boolean;
  readonly pending?: boolean;
  /** Bills: when payment is due. */
  readonly dueOn?: string | null;
  /** Payments: how it was paid, an optional reference, and the company's receipt number (#R-12). */
  readonly method?: VendorPayMethod | null;
  readonly reference?: string | null;
  readonly receiptNo?: number | null;
  /** Bills: the vendor's own invoice number, and the site (project) it was for. */
  readonly invoiceNo?: string | null;
  readonly projectId?: string | null;
  /** Payments: the vendor said it never arrived (shown to the company as a red chip), with their note. */
  readonly disputedAt?: string | null;
  readonly disputeNote?: string | null;
  /** Rejected bills: the vendor's one reply. */
  readonly replyNote?: string | null;
  /** Confirmed bills: when the vendor last nudged the company. */
  readonly lastRemindedAt?: string | null;
}

export type VendorPayMethod = 'upi' | 'bank' | 'cash' | 'other';

/** A line that moves the balance: a confirmed bill, or any recorded advance/payment. */
export const vendorLineCounts = (l: VendorLine): boolean => !l.deleted && l.status === 'approved';

/** Positive: the company owes the vendor. Negative: the vendor holds an advance. Zero: settled. */
export function vendorBalance(lines: readonly VendorLine[]): bigint {
  let owed = 0n;
  for (const l of lines) {
    if (!vendorLineCounts(l)) continue;
    owed += l.kind === 'bill' ? l.amount : -l.amount;
  }
  return owed;
}

/** Bills waiting for an owner or manager to confirm. */
export const pendingVendorBills = (lines: readonly VendorLine[]): VendorLine[] =>
  lines.filter((l) => !l.deleted && l.kind === 'bill' && l.status === 'pending');

/** What a manager's vendor payments took out of their cash pool. */
export function vendorPaidFromPool(lines: readonly VendorLine[], managerId: string): bigint {
  let paid = 0n;
  for (const l of lines)
    if (vendorLineCounts(l) && l.kind !== 'bill' && l.fundingManagerId === managerId)
      paid += l.amount;
  return paid;
}

/** Newest first, ties by creation time. */
export const sortVendorLines = (lines: readonly VendorLine[]): VendorLine[] =>
  [...lines].sort(
    (a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.createdAt.localeCompare(a.createdAt),
  );

// ---- queued-mutation payloads (client -> sync function -> RPC) ----

export interface CompanyVendorSetPayload {
  readonly vendorId: string;
  readonly name: string;
  readonly phone: string | null;
  readonly category: string | null;
  /** Absent from older apps: then only `category` (the first one) changes. */
  readonly categories?: readonly string[];
}
export interface CompanyVendorRemovePayload {
  readonly vendorId: string;
}
export interface CompanyVendorEntryCreatePayload {
  readonly entryId: string;
  readonly vendorId: string;
  readonly kind: VendorLineKind;
  readonly amountMinor: string;
  readonly occurredOn: string;
  readonly note: string | null;
  readonly dueOn?: string | null;
  readonly method?: VendorPayMethod | null;
  readonly reference?: string | null;
  /** Bills only; sent only when set so an older client's request is unchanged. */
  readonly invoiceNo?: string | null;
  readonly projectId?: string | null;
}
/** The author's edit of a still-pending bill: the whole form again, with the version it was read at. */
export interface CompanyVendorEntryUpdatePayload {
  readonly entryId: string;
  readonly amountMinor: string;
  readonly occurredOn: string;
  readonly note: string | null;
  readonly dueOn?: string | null;
  readonly invoiceNo?: string | null;
  readonly projectId?: string | null;
  readonly expectedVersion: number;
}
export interface CompanyVendorEntryDisputePayload {
  readonly entryId: string;
  readonly note: string;
}
export interface CompanyVendorEntryReplyPayload {
  readonly entryId: string;
  readonly note: string;
}
export interface CompanyVendorEntryRemindPayload {
  readonly entryId: string;
}
export interface CompanyVendorEntryReviewPayload {
  readonly entryId: string;
  readonly to: 'approved' | 'rejected';
  readonly note: string | null;
  readonly expectedVersion: number;
}
export interface CompanyVendorEntryVoidPayload {
  readonly entryId: string;
  readonly reason: string | null;
}
export interface CompanyVendorEntryReceivedPayload {
  readonly entryId: string;
  readonly received: boolean;
}

/**
 * Whether the company may move this bill to `to`: a pending bill either way, or a declined bill the
 * vendor has replied to, back to confirmed. The server holds the same rule; a decline also needs a
 * reason (see `vendorRejectReason`).
 */
export function canReviewVendorBill(line: VendorLine, to: 'approved' | 'rejected'): boolean {
  if (line.deleted || line.kind !== 'bill') return false;
  if (line.status === 'pending') return true;
  return line.status === 'rejected' && to === 'approved' && !!line.replyNote?.trim();
}

/** The reason a decline would carry, or null when there is none (the server refuses a decline without one). */
export const vendorRejectReason = (note: string | null | undefined): string | null =>
  note?.trim() || null;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The most bills one vendor may nudge about in a day (the server holds the same limit). */
export const VENDOR_REMINDS_PER_DAY = 3;

/**
 * Whether the business made this line (its payments, advances and the bills it typed in), as opposed
 * to the vendor's own login. An unlinked vendor has no login, so every line is the business's.
 */
export function vendorLineByBusiness(
  line: VendorLine,
  vendor: { readonly memberId: string | null } | undefined,
): boolean {
  return !vendor?.memberId || line.createdBy !== vendor.memberId;
}

/**
 * Whether a vendor may press "Remind" on this bill now: confirmed, still unpaid, not nudged in the
 * last 24 hours, and the vendor has not used up the day's nudges. The server enforces the same rules.
 */
export function canRemindVendorBill(
  line: VendorLine,
  lines: readonly VendorLine[],
  now: number = Date.now(),
): boolean {
  return vendorRemindState(line, lines, now) === 'open';
}

/**
 * Where "Remind" stands for one bill:
 *  - `open`     it can be pressed now
 *  - `reminded` this bill was nudged in the last 24 hours
 *  - `limit`    the vendor used up today's nudges on other bills: say so, try tomorrow
 *  - `disputed` paid in the books only by a payment the vendor marked Not received. No reminder:
 *               the business already believes it paid and was told about the dispute, so the
 *               conversation is about that payment. Voiding it reopens the bill (and Remind).
 *  - `none`     not a bill worth nudging (not confirmed, already paid, pending, voided)
 */
export type VendorRemindState = 'open' | 'reminded' | 'limit' | 'disputed' | 'none';

/** A confirmed payment or advance the vendor marked Not received: it still counts until the business fixes it. */
export function vendorLineDisputed(line: VendorLine): boolean {
  return line.kind !== 'bill' && vendorLineCounts(line) && !!line.disputedAt && !line.receivedAt;
}

export function vendorRemindState(
  line: VendorLine,
  lines: readonly VendorLine[],
  now: number = Date.now(),
): VendorRemindState {
  if (line.deleted || line.kind !== 'bill' || line.status !== 'approved' || line.pending)
    return 'none';
  const recent = (l: VendorLine): boolean =>
    !!l.lastRemindedAt && now - Date.parse(l.lastRemindedAt) < DAY_MS;
  if (recent(line)) return 'reminded';
  if (!openVendorBills(lines).some((b) => b.id === line.id))
    return openVendorBills(lines.filter((l) => !vendorLineDisputed(l))).some(
      (b) => b.id === line.id,
    )
      ? 'disputed'
      : 'none';
  if (
    lines.filter((l) => l.vendorId === line.vendorId && recent(l)).length >= VENDOR_REMINDS_PER_DAY
  )
    return 'limit';
  return 'open';
}

/** Confirmed bills the vendor has not been paid for yet: payments and advances cover the oldest bills first. */
export function openVendorBills(lines: readonly VendorLine[]): VendorLine[] {
  return openVendorBillRemainders(lines).map((o) => o.bill);
}

/**
 * Each unpaid confirmed bill and what is still owed on it. Payments and advances cover bills in bill-date
 * order (then creation, then id): the same order as the server's waves_company_vendor_open_bills, so the
 * app's "overdue" and the daily due / overdue reminders always name the same bills.
 */
export function openVendorBillRemainders(
  lines: readonly VendorLine[],
): { readonly bill: VendorLine; readonly remaining: bigint }[] {
  const open: { bill: VendorLine; remaining: bigint }[] = [];
  for (const vendorId of new Set(lines.map((l) => l.vendorId))) {
    const mine = lines.filter((l) => l.vendorId === vendorId && vendorLineCounts(l));
    let paid = mine.reduce((sum, l) => (l.kind === 'bill' ? sum : sum + l.amount), 0n);
    const bills = mine
      .filter((l) => l.kind === 'bill')
      .sort(
        (a, b) =>
          a.occurredOn.localeCompare(b.occurredOn) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      );
    for (const bill of bills) {
      if (paid >= bill.amount) paid -= bill.amount;
      else {
        open.push({ bill, remaining: bill.amount - paid });
        paid = 0n;
      }
    }
  }
  return open;
}

/**
 * A bill's due date that falls before the bill's own date (both YYYY-MM-DD). Such a bill would read as
 * overdue the day it is added. An empty or malformed date is not this mistake (the form flags it apart).
 */
export function vendorDueBeforeBillDate(
  occurredOn: string,
  dueOn: string | null | undefined,
): boolean {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  return !!dueOn && iso.test(dueOn) && iso.test(occurredOn) && dueOn < occurredOn;
}

/**
 * Another vendor already has this name (case, spacing and width ignored). Only a hint: two shops
 * can share a name, so the form warns and still lets the owner add it.
 */
export function vendorNameTaken(
  vendors: readonly { readonly name: string }[],
  name: string,
): boolean {
  const key = (n: string): string => n.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  const wanted = key(name);
  return wanted.length > 0 && vendors.some((v) => key(v.name) === wanted);
}

/** Another bill from the same vendor with the same amount and date: probably a double entry. */
export function duplicateVendorBill(
  lines: readonly VendorLine[],
  candidate: { vendorId: string; amount: bigint; occurredOn: string; ignoreId?: string },
): VendorLine | undefined {
  return lines.find(
    (l) =>
      !l.deleted &&
      l.kind === 'bill' &&
      l.status !== 'rejected' &&
      l.id !== candidate.ignoreId &&
      l.vendorId === candidate.vendorId &&
      l.amount === candidate.amount &&
      l.occurredOn === candidate.occurredOn,
  );
}
