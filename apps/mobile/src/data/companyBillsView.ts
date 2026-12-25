/** Pure helpers for the Estimates & Bills screen: filter, search, summary totals, status label. */
import {
  billDueMinor,
  docNumberLabel,
  minorUnitScale,
  overdueBills,
  unpaidBills,
  unpaidBillsTotal,
  type MirrorCompanyDoc,
} from '@waves/core';

export type BillsFilter = 'all' | 'estimate' | 'bill' | 'unpaid' | 'overdue';

export function filterDocs(docs: readonly MirrorCompanyDoc[], filter: BillsFilter, today = '') {
  const live = docs.filter((d) => !d.deleted);
  if (filter === 'overdue') return overdueBills(live, today);
  return filter === 'unpaid'
    ? unpaidBills(live)
    : live.filter((d) => filter === 'all' || d.docType === filter);
}

/** Matches number, party name and amount (plain digits or as shown, e.g. "1,08,000.00"). */
export function searchDocs(
  docs: readonly MirrorCompanyDoc[],
  query: string,
  fmt: (v: bigint) => string,
) {
  const q = query.trim().toLowerCase();
  if (!q) return [...docs];
  const digits = q.replace(/[^\d]/g, '');
  return docs.filter(
    (d) =>
      `${docNumberLabel(d.docType, d.number)} ${d.customerName} ${fmt(d.totalMinor)}`
        .toLowerCase()
        .includes(q) ||
      (digits !== '' && String(d.totalMinor / minorUnitScale(d.currency)).includes(digits)),
  );
}

/** Bills only: an estimate and the bill made from it would count the same money twice. */
export function summarise(docs: readonly MirrorCompanyDoc[]) {
  const bills = docs.filter((d) => !d.deleted && d.docType === 'bill');
  return {
    total: { amount: bills.reduce((a, d) => a + d.totalMinor, 0n), count: bills.length },
    unpaid: { amount: unpaidBillsTotal(bills), count: unpaidBills(bills).length },
    paid: {
      amount: bills.reduce((a, d) => a + d.paidMinor, 0n),
      count: bills.filter((d) => d.paidMinor > 0n).length,
    },
  };
}

/** "Part paid · Balance due: X" for a part-paid bill, else just the status. */
export function statusLabel(
  d: Pick<MirrorCompanyDoc, 'status' | 'totalMinor' | 'paidMinor'>,
  names: Record<string, string>,
  balanceLabel: string,
  fmt: (v: bigint) => string,
) {
  const name = names[d.status] ?? d.status;
  return d.status === 'part_paid'
    ? `${name} · ${balanceLabel}: ${fmt(billDueMinor(d.totalMinor, d.paidMinor))}`
    : name;
}
