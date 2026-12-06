/** Pure helpers for the Upcoming page and the payments headline. */
import { dashboardStats, type CompanyEntry, type MoneyDate } from '@waves/core';

export type UpcomingFilter = 'all' | 'overdue' | 'upcoming';

export function upcomingCounts(items: readonly MoneyDate[]) {
  const overdue = items.filter((item) => item.overdue).length;
  return { all: items.length, overdue, upcoming: items.length - overdue };
}

/** Filter by pill, then by title; a blank query keeps everything. */
export function filterUpcoming(
  items: readonly MoneyDate[],
  filter: UpcomingFilter,
  query: string,
): readonly MoneyDate[] {
  const q = query.trim().toLowerCase();
  return items.filter(
    (item) =>
      (filter === 'all' || item.overdue === (filter === 'overdue')) &&
      (!q || item.title.toLowerCase().includes(q)),
  );
}

/** Overdue amounts summed per currency; wages carry no amount and add nothing. */
export function overdueTotals(items: readonly MoneyDate[]): [string, bigint][] {
  const totals = new Map<string, bigint>();
  for (const item of items)
    if (item.overdue && item.amountMinor != null)
      totals.set(item.currency, (totals.get(item.currency) ?? 0n) + item.amountMinor);
  return [...totals];
}

/** "Paid this month" and "pending" (owed to people plus, for owners, to vendors): the Overview's figures. */
export function paymentsHero(
  entries: readonly CompanyEntry[],
  memberIds: readonly string[],
  today: string,
  owedToVendors: bigint,
): { paid: bigint; pending: bigint } {
  const s = dashboardStats(entries, memberIds, today);
  return { paid: s.paidThisMonth, pending: s.owes + owedToVendors };
}
