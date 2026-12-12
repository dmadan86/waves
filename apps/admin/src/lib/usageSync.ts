/** Shaping for the Usage & sync page. Pure, so it is tested without a database. */

/** Messages the phone has collected: sent in the window less what still waits. */
export const delivered = (sent: number, pending: number): number => Math.max(sent - pending, 0);

/** Whole percent of `part` in `whole`; 0 with no whole. */
export const pct = (part: number, whole: number): number =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;

/** 1234 -> "1.2 KB"; the mailbox holds ciphertext, so bytes are all the server knows. */
export function bytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let v = bytes / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(1)} ${units[i]}`;
}

/** The daily rows with the day cut to YYYY-MM-DD, for LineTrend. */
export const trendDays = <T extends { day: string }>(rows: readonly T[]): T[] =>
  rows.map((r) => ({ ...r, day: String(r.day).slice(0, 10) }));
