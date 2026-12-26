/**
 * What the Vendors screens show, worked out from vendors + ledger lines (bigint minor units).
 * Pure: the dashboard aggregates, the receipt and the statement.
 */
import { prevMonth } from './phase4';
import {
  openVendorBillRemainders,
  sortVendorLines,
  vendorBalance,
  vendorLineCounts,
  type Vendor,
  type VendorLine,
  type VendorPayMethod,
} from './vendors';

export type VendorStatus = 'settled' | 'overdue' | 'toReview' | 'toPay';
export type VendorFilter = 'all' | 'toPay' | 'settled' | 'toReview' | 'overdue' | 'receipts';
export type VendorPeriod = 'month' | 'lastMonth' | 'year' | 'all';

/** Is `date` (YYYY-MM-DD) inside the period, as of `today`? */
export function inVendorPeriod(date: string, period: VendorPeriod, today: string): boolean {
  if (period === 'all') return true;
  if (period === 'year') return date.startsWith(today.slice(0, 4));
  if (period === 'month') return date.startsWith(today.slice(0, 7));
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7));
  const last = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  return date.startsWith(last);
}

/** Payments recorded (counting lines) inside the period: the "Receipts" number. */
export function vendorReceiptCount(
  lines: readonly VendorLine[],
  period: VendorPeriod,
  today: string,
): number {
  return lines.filter(
    (l) =>
      vendorLineCounts(l) && l.kind === 'payment' && inVendorPeriod(l.occurredOn, period, today),
  ).length;
}

export interface VendorRow {
  readonly vendor: Vendor;
  readonly balance: bigint;
  /** Part of the balance on approved bills past their due date (never more than the balance). */
  readonly overdue: bigint;
  readonly toReview: number;
  /** Receipts (payments) in the dashboard's period. */
  readonly receipts: number;
  readonly status: VendorStatus;
  /** Newest live line, for the row's subtitle. */
  readonly latest: VendorLine | null;
}

export interface VendorDashboard {
  readonly totalToPay: bigint;
  readonly overdueVendors: number;
  readonly paidThisMonth: bigint;
  /** Vendor bills waiting for the company to confirm. */
  readonly billsToReview: number;
  /** Receipts in the period, across vendors. */
  readonly receipts: number;
  readonly rows: readonly VendorRow[];
  readonly counts: Record<VendorFilter, number>;
}

/**
 * The part of a vendor's balance that is overdue on `today` (YYYY-MM-DD). Payments settle the oldest bills
 * (by bill date) first, as on the server, so this matches the bills the overdue reminders and Remind name.
 */
export function vendorOverdue(lines: readonly VendorLine[], today: string): bigint {
  let late = 0n;
  for (const { bill, remaining } of openVendorBillRemainders(lines))
    if (bill.dueOn && bill.dueOn < today) late += remaining;
  return late;
}

export function vendorStatus(balance: bigint, overdue: bigint, toReview: number): VendorStatus {
  if (toReview > 0) return 'toReview';
  if (overdue > 0n) return 'overdue';
  return balance > 0n ? 'toPay' : 'settled';
}

/** Money recorded as paid to vendors this month and last, so "paid" totals can count it beside wages. */
export function paidToVendors(
  lines: readonly VendorLine[],
  today: string,
): { thisMonth: bigint; lastMonth: bigint } {
  const month = today.slice(0, 7);
  const before = prevMonth(month);
  let thisMonth = 0n;
  let lastMonth = 0n;
  for (const l of lines) {
    if (l.deleted || l.kind !== 'payment' || !vendorLineCounts(l)) continue;
    if (l.occurredOn.startsWith(month)) thisMonth += l.amount;
    else if (l.occurredOn.startsWith(before)) lastMonth += l.amount;
  }
  return { thisMonth, lastMonth };
}

export function vendorDashboard(
  vendors: readonly Vendor[],
  lines: readonly VendorLine[],
  today: string,
  period: VendorPeriod = 'month',
): VendorDashboard {
  const month = today.slice(0, 7);
  const byVendor = new Map<string, VendorLine[]>();
  for (const l of lines)
    if (!l.deleted)
      (byVendor.get(l.vendorId) ?? byVendor.set(l.vendorId, []).get(l.vendorId)!).push(l);
  let totalToPay = 0n;
  let overdueVendors = 0;
  let billsToReview = 0;
  let receipts = 0;
  let paidThisMonth = 0n;
  const rows: VendorRow[] = [];
  for (const vendor of vendors) {
    const own = byVendor.get(vendor.id) ?? [];
    const balance = vendorBalance(own);
    const overdue = vendorOverdue(own, today);
    const toReview = own.filter((l) => l.kind === 'bill' && l.status === 'pending').length;
    if (balance > 0n) totalToPay += balance;
    if (overdue > 0n) overdueVendors += 1;
    billsToReview += toReview;
    const ownReceipts = vendorReceiptCount(own, period, today);
    receipts += ownReceipts;
    for (const l of own)
      if (vendorLineCounts(l) && l.kind === 'payment' && l.occurredOn.startsWith(month))
        paidThisMonth += l.amount;
    rows.push({
      vendor,
      balance,
      overdue,
      toReview,
      receipts: ownReceipts,
      status: vendorStatus(balance, overdue, toReview),
      latest: sortVendorLines(own)[0] ?? null,
    });
  }
  const counts = {
    all: rows.length,
    toPay: filterVendorRows(rows, 'toPay').length,
    settled: filterVendorRows(rows, 'settled').length,
    toReview: filterVendorRows(rows, 'toReview').length,
    overdue: filterVendorRows(rows, 'overdue').length,
    receipts: filterVendorRows(rows, 'receipts').length,
  };
  return { totalToPay, overdueVendors, paidThisMonth, billsToReview, receipts, rows, counts };
}

/** Filter chip + search box (name or phone, case-insensitive). */
export function filterVendorRows(
  rows: readonly VendorRow[],
  filter: VendorFilter,
  query = '',
): VendorRow[] {
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    if (filter === 'toPay' && r.balance <= 0n) return false;
    if (filter === 'settled' && r.balance > 0n) return false;
    if (filter === 'toReview' && r.toReview === 0) return false;
    if (filter === 'overdue' && r.overdue === 0n) return false;
    if (filter === 'receipts' && r.receipts === 0) return false;
    return !q || r.vendor.name.toLowerCase().includes(q) || (r.vendor.phone ?? '').includes(q);
  });
}

/** Latest live payment (by date, then creation) for "Last payment". */
export function lastVendorPayment(lines: readonly VendorLine[]): VendorLine | null {
  return sortVendorLines(lines.filter((l) => !l.deleted && l.kind === 'payment'))[0] ?? null;
}

/** Remaining balance after paying `amount` now, and any part that becomes an advance. */
export function paymentOutcome(
  balance: bigint,
  amount: bigint,
): { remaining: bigint; advance: bigint } {
  const remaining = balance - amount;
  return { remaining, advance: remaining < 0n ? -remaining : 0n };
}

/**
 * What to record for an amount the company is paying: the part up to what is owed is a payment, anything beyond
 * it is an advance (the server refuses a payment above the balance). An advance the user chose stays one.
 */
export function splitVendorPayment(
  balance: bigint,
  amount: bigint,
  kind: 'payment' | 'advance',
): { payment: bigint; advance: bigint } {
  if (kind === 'advance') return { payment: 0n, advance: amount };
  const owed = balance > 0n ? balance : 0n;
  const payment = amount < owed ? amount : owed;
  return { payment, advance: amount - payment };
}

// ---- receipt ----

export const receiptLabel = (no: number | null | undefined): string => (no ? `#R-${no}` : '');

export interface VendorReceipt {
  readonly receiptNo: number | null;
  readonly vendorName: string;
  readonly date: string;
  readonly amount: bigint;
  readonly method: VendorPayMethod | null;
  readonly reference: string | null;
  readonly note: string | null;
  /** Balance owed after this payment (negative: the vendor holds an advance). */
  readonly balanceAfter: bigint;
  readonly received: boolean;
  /** The vendor said it never arrived, and what they wrote. */
  readonly disputed: boolean;
  readonly disputeNote: string | null;
  /** Not saved on the server yet. */
  readonly pending: boolean;
}

/** A payment's receipt: the balance is what remained once every line up to and including it counted. */
export function buildReceipt(
  line: VendorLine,
  vendor: Pick<Vendor, 'name'>,
  lines: readonly VendorLine[],
): VendorReceipt {
  const upTo = lines.filter(
    (l) =>
      l.id === line.id ||
      l.occurredOn < line.occurredOn ||
      (l.occurredOn === line.occurredOn && l.createdAt <= line.createdAt),
  );
  return {
    receiptNo: line.receiptNo ?? null,
    vendorName: vendor.name,
    date: line.occurredOn,
    amount: line.amount,
    method: line.method ?? null,
    reference: line.reference ?? null,
    note: line.note,
    balanceAfter: vendorBalance(upTo),
    received: !!line.receivedAt,
    disputed: !!line.disputedAt,
    disputeNote: line.disputedAt ? (line.disputeNote ?? null) : null,
    pending: !!line.pending,
  };
}

/**
 * What a receipt may claim: never "recorded" while the payment has not reached the server, and never
 * "waiting for the vendor" once the vendor said it did not arrive.
 */
export const receiptStatus = (
  r: Pick<VendorReceipt, 'pending' | 'received'> & { readonly disputed?: boolean },
): 'pending' | 'disputed' | 'received' | 'recorded' =>
  r.pending ? 'pending' : r.disputed ? 'disputed' : r.received ? 'received' : 'recorded';

// ---- statement ----

export interface VendorStatementRow {
  readonly date: string;
  readonly kind: VendorLine['kind'];
  readonly note: string | null;
  readonly receiptNo: number | null;
  /** Positive for a bill, negative for money paid. */
  readonly signed: bigint;
  readonly balance: bigint;
}

/** Oldest first, counting lines only, with the running balance after each. */
export function buildVendorStatement(lines: readonly VendorLine[]): {
  rows: VendorStatementRow[];
  balance: bigint;
} {
  const rows: VendorStatementRow[] = [];
  let running = 0n;
  for (const l of [...sortVendorLines(lines)].reverse()) {
    if (!vendorLineCounts(l)) continue;
    const signed = l.kind === 'bill' ? l.amount : -l.amount;
    running += signed;
    rows.push({
      date: l.occurredOn,
      kind: l.kind,
      note: l.note,
      receiptNo: l.receiptNo ?? null,
      signed,
      balance: running,
    });
  }
  return { rows, balance: running };
}
