import {
  format,
  encodeTxn,
  minorUnitScale,
  money,
  monthlySummary,
  normaliseForParsing,
  normalizePaymentMethod,
  type CurrencyCode,
  type PersonalTxn,
} from '@waves/core';

import { isCreditCard } from '@/lib/personalMonthBreakdown';

export type TxnTab = 'all' | 'expense' | 'income' | 'transfer';

/** Recent means posted today or earlier; ledger order is already newest first. */
export function recentTxns(txns: readonly PersonalTxn[], today: string, limit = 3): PersonalTxn[] {
  return txns.filter((txn) => txn.date <= today).slice(0, limit);
}

export interface TxnFilters {
  tab: TxnTab;
  needle: string;
  locale?: string;
  categoryMatch?: (category: PersonalTxn['category']) => boolean;
  categoryLabel?: (category: string) => string;
  /** Narrow to credit-card payments (the dashboard's credit-card row). */
  creditOnly?: boolean;
  /** Only this currency, for drill-ins that must match the dashboard's total. */
  currency?: string | null;
  month?: string | null;
  from?: string | null;
  to?: string | null;
  /** A payment method id (`upi` and `instant_transfer` are one). */
  method?: string | null;
  /** Amount bounds typed in major units ("1200", "99.50"); unparsable text means no bound. */
  minMajor?: string;
  maxMajor?: string;
  reimbursable?: boolean;
  hasReceipt?: boolean;
}

/** Typed amount text as plain ASCII digits and one dot: localised digits and separators read. */
export function cleanBoundText(text: string): string {
  const plain = normaliseForParsing(text).replace(/,/g, '.');
  const [whole = '', ...rest] = plain.replace(/[^0-9.]/g, '').split('.');
  return rest.length > 0 ? `${whole}.${rest.join('')}` : whole;
}

/** "10.50" as 1050 over 10^2 — exact, whatever the currency's own scale. */
function parseBound(text: string | undefined): { n: bigint; places: number } | null {
  const clean = cleanBoundText(text ?? '');
  if (!/^\d+(\.\d*)?$/.test(clean)) return null;
  const [whole = '0', fraction = ''] = clean.split('.');
  return { n: BigInt(whole + fraction), places: fraction.length };
}

/**
 * Whether `txn.amount` lies in the typed bounds (major units). Compared as exact fractions, so
 * "10.50" bounds a yen entry (no minor digits) correctly; bad text is no bound.
 */
export function amountInRange(txn: PersonalTxn, minMajor?: string, maxMajor?: string): boolean {
  const scale = minorUnitScale(txn.currency as CurrencyCode);
  const low = parseBound(minMajor);
  const high = parseBound(maxMajor);
  // amount / scale >= n / 10^places  <=>  amount * 10^places >= n * scale
  const side = (bound: { n: bigint; places: number }): [bigint, bigint] => [
    txn.amount * 10n ** BigInt(bound.places),
    bound.n * scale,
  ];
  if (low) {
    const [x, y] = side(low);
    if (x < y) return false;
  }
  if (high) {
    const [x, y] = side(high);
    if (x > y) return false;
  }
  return true;
}

/** Search the same displayed note, category label and formatted amount as the ledger. */
export function filterTxns(txns: readonly PersonalTxn[], filters: TxnFilters): PersonalTxn[] {
  const { tab, locale, categoryMatch, categoryLabel, creditOnly, currency, month, from, to } =
    filters;
  const method = normalizePaymentMethod(filters.method);
  const needle = filters.needle.trim().toLocaleLowerCase(locale);
  return txns.filter(
    (txn) =>
      (!categoryMatch || categoryMatch(txn.category)) &&
      (!creditOnly || isCreditCard(txn)) &&
      (!currency || txn.currency === currency) &&
      (tab === 'all' || (tab === 'transfer' ? txn.loanId !== null : txn.kind === tab)) &&
      (!month || txn.date.slice(0, 7) === month) &&
      (!from || txn.date >= from) &&
      (!to || txn.date <= to) &&
      (!method || normalizePaymentMethod(txn.paymentMethod) === method) &&
      (!filters.reimbursable || txn.reimbursable === true) &&
      (!filters.hasReceipt || !!txn.receiptKey) &&
      amountInRange(txn, filters.minMajor, filters.maxMajor) &&
      (!needle ||
        [
          txn.note ?? '',
          txn.category ? (categoryLabel?.(txn.category) ?? txn.category) : '',
          format(money(txn.amount, txn.currency), { locale }),
        ].some((text) => text.toLocaleLowerCase(locale).includes(needle))),
  );
}

/** Unlike currencies have no meaningful combined total. */
export function dayNet(rows: readonly PersonalTxn[]): { net: bigint; currency: string } {
  const currency = rows[0]?.currency ?? '';
  if (rows.some((row) => row.currency !== currency)) return { net: 0n, currency: '' };
  return {
    net: rows.reduce((sum, row) => sum + (row.kind === 'income' ? row.amount : -row.amount), 0n),
    currency,
  };
}

/** Preserve ledger order, including row order, while collecting each calendar day. */
export function groupByDay(txns: readonly PersonalTxn[]) {
  const days = new Map<string, PersonalTxn[]>();
  for (const txn of txns) {
    const rows = days.get(txn.date) ?? [];
    rows.push(txn);
    days.set(txn.date, rows);
  }
  return Array.from(days, ([day, rows]) => ({ day, count: rows.length, ...dayNet(rows), rows }));
}

/**
 * The summary card's figures for the rows on screen: income, expenses and net in ONE currency
 * (the one with the most rows; unlike currencies are never summed) plus how many other currencies
 * the rows hold. Each month is totalled by Home's own rule (`monthlySummary`), so with only a
 * month chosen the card matches Home, and every other filter narrows it with the list.
 */
export function rowsSummaries(rows: readonly PersonalTxn[]) {
  const counts = new Map<CurrencyCode, number>();
  for (const txn of rows) counts.set(txn.currency, (counts.get(txn.currency) ?? 0) + 1);
  return [...counts]
    .sort((x, y) => y[1] - x[1])
    .map(([currency]) => {
      let income = 0n;
      let expense = 0n;
      for (const month of new Set(rows.map((txn) => txn.date.slice(0, 7)))) {
        const part = monthlySummary(rows, month, currency);
        income += part.income;
        expense += part.expense;
      }
      return { currency, income, expense, net: income - expense };
    });
}

export function rowsSummary(rows: readonly PersonalTxn[]) {
  const [main, ...others] = rowsSummaries(rows);
  return main ? { ...main, otherCurrencies: others.length } : null;
}

/** The record that moves one entry to another category: every field it has is kept (property,
 *  vehicle, investment, receipt, fields a newer app wrote). */
export function recategoriseRecord(txn: PersonalTxn, category: string) {
  return { recordId: txn.id, recordKind: 'txn' as const, data: encodeTxn({ ...txn, category }) };
}
