/**
 * "Bills this month": every occurrence of the active bill rules that falls in a month, whether it
 * is paid yet or not, with a status for the calendar marker and a paid / due summary. Pure.
 */

import {
  recurringOccurrenceId,
  stepOccurrence,
  type PersonalRecurring,
  type PersonalTxn,
} from '@waves/core';

import { FUND_CATEGORY, daysFrom } from '@/lib/moneyCalendar';

export type BillStatus = 'paid' | 'overdue' | 'soon' | 'upcoming';

export interface BillOccurrence {
  readonly key: string;
  readonly rule: PersonalRecurring;
  readonly date: string;
  /** What was paid (the posted entry) or what is due (the rule's amount). */
  readonly amount: bigint;
  readonly currency: string;
  readonly status: BillStatus;
  readonly inDays: number;
}

/** Due within this many days (today included) reads as "soon". */
export const SOON_DAYS = 3;
const CAP = 1200;

/** A rule that is a bill: money going out, not a fund, a SIP or rent. */
export const isBillRule = (r: PersonalRecurring): boolean =>
  r.active &&
  r.txnKind === 'expense' &&
  r.amount > 0n &&
  r.category !== FUND_CATEGORY &&
  !r.investmentId &&
  !r.tenancyId;

/** A rule that stops after one occurrence, i.e. not recurring yet. */
export const isOneOff = (r: PersonalRecurring): boolean =>
  r.endDate !== null && stepOccurrence(r, r.nextDate) > r.endDate;

export function billStatus(paid: boolean, inDays: number): BillStatus {
  if (paid) return 'paid';
  if (inDays < 0) return 'overdue';
  return inDays <= SOON_DAYS ? 'soon' : 'upcoming';
}

/** `month` is YYYY-MM. The current month also lists the one overdue bill an earlier month left open. */
export function billsOfMonth(
  rules: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
  month: string,
  today: string,
): BillOccurrence[] {
  const first = `${month}-01`;
  const end = `${month}-31`;
  const paidBy = new Map(txns.map((t) => [t.id, t]));
  const out: BillOccurrence[] = [];
  for (const rule of rules.filter(isBillRule)) {
    let d = rule.anchorDate || rule.nextDate;
    for (let guard = 0; guard < CAP && d !== '' && d <= end; guard += 1) {
      if (rule.endDate !== null && d > rule.endDate) break;
      const txn = paidBy.get(recurringOccurrenceId(rule.id, d));
      // Before the rule's next date and never posted: skipped, not owed.
      const skipped = !txn && d < rule.nextDate;
      const carried = month === today.slice(0, 7) && d < first && d === rule.nextDate && !txn;
      if (!skipped && ((d >= first && d <= end) || carried)) {
        const inDays = daysFrom(today, d);
        out.push({
          key: `${rule.id}:${d}`,
          rule,
          date: d,
          amount: txn?.amount ?? rule.amount,
          currency: txn?.currency ?? rule.currency,
          status: billStatus(Boolean(txn), inDays),
          inDays,
        });
      }
      const next = stepOccurrence(rule, d);
      if (next <= d) break;
      d = next;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

export interface BillsSummary {
  readonly paid: number;
  readonly total: number;
  /** Money in the default currency only; other currencies are counted, never added. */
  readonly paidAmount: bigint;
  readonly totalAmount: bigint;
}

export function summarizeBills(items: readonly BillOccurrence[], dc: string): BillsSummary {
  let paid = 0;
  let paidAmount = 0n;
  let totalAmount = 0n;
  for (const i of items) {
    if (i.status === 'paid') paid += 1;
    if (i.currency !== dc) continue;
    totalAmount += i.amount;
    if (i.status === 'paid') paidAmount += i.amount;
  }
  return { paid, total: items.length, paidAmount, totalAmount };
}

/** The marker a calendar day shows: the most urgent unpaid status, else paid. */
export function dayStatus(items: readonly BillOccurrence[]): BillStatus | null {
  for (const s of ['overdue', 'soon', 'upcoming', 'paid'] as const)
    if (items.some((i) => i.status === s)) return s;
  return null;
}
