/** Date and group filters plus day headings for the activity feed. Pure. */

export type DatePreset = 'all' | 'today' | 'month' | 'days7' | 'days30' | 'range';

export interface DateWindow {
  /** Inclusive local-date bounds as YYYY-MM-DD; null is open. */
  from: string | null;
  to: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** The reader's local calendar day for an instant, as YYYY-MM-DD. */
export function localDay(iso: string | Date): string {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function windowFor(
  preset: DatePreset,
  now: Date,
  custom: { from: string; to: string } = { from: '', to: '' },
): DateWindow {
  const today = localDay(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  if (preset === 'days7' || preset === 'days30') {
    const back = new Date(now);
    back.setDate(back.getDate() - (preset === 'days7' ? 6 : 29));
    return { from: localDay(back), to: today };
  }
  if (preset === 'range') return { from: custom.from || null, to: custom.to || null };
  return { from: null, to: null };
}

export function inWindow(createdAt: string, window: DateWindow): boolean {
  const day = localDay(createdAt);
  return (!window.from || day >= window.from) && (!window.to || day <= window.to);
}

/** Rows in order, each tagged with whether it opens a new day. */
export function withDayHeadings<T extends { created_at: string }>(
  rows: readonly T[],
): { row: T; day: string; first: boolean }[] {
  let last = '';
  return rows.map((row) => {
    const day = localDay(row.created_at);
    const first = day !== last;
    last = day;
    return { row, day, first };
  });
}
