/** Quick date ranges for picking claim entries, and the PDF's file name. Pure; dates are YYYY-MM-DD. */
import { startOfWeek, type WeekStart } from '@waves/core';

export type ClaimRangeKind = 'today' | 'week' | 'month' | 'all';

/** `weekStart` is what `weekStartForRegion` gives. */
export function claimRange(
  kind: ClaimRangeKind,
  today: string,
  weekStart: WeekStart,
): { from: string; to: string } {
  switch (kind) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: startOfWeek(today, weekStart), to: today };
    case 'month':
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case 'all':
      return { from: '0000-01-01', to: '9999-12-31' };
  }
}

/** "Expense claim - Chennai trip.pdf", or the date range when there is no name. */
export function claimFileName(
  prefix: string,
  name: string | null,
  from: string,
  to: string,
): string {
  const what = name?.trim() || (from === to ? from : `${from} to ${to}`);
  const safe = `${prefix} - ${what}`.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 100);
  return `${safe}.pdf`;
}
