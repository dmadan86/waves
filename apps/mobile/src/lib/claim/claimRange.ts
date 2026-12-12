/** Quick date ranges for picking claim entries, and the PDF's file name. Pure; dates are YYYY-MM-DD. */
export type ClaimRangeKind = 'today' | 'week' | 'month' | 'all';

function shift(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** `weekStart` is 0 (Sunday), 1 (Monday) or 6 (Saturday), as `weekStartForRegion` gives. */
export function claimRange(
  kind: ClaimRangeKind,
  today: string,
  weekStart: 0 | 1 | 6,
): { from: string; to: string } {
  switch (kind) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const day = new Date(`${today}T00:00:00.000Z`).getUTCDay();
      return { from: shift(today, -((day - weekStart + 7) % 7)), to: today };
    }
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
