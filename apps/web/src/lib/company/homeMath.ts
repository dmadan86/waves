/** Pure rules behind the company home cards (same as the phone's overviewMath / leaveRange / advanceLeftPure). */

/** Paid this month against last: direction and whole percent (half up, integer math); null when no base or no change. */
export function vsLastMonth(
  paid: bigint,
  last: bigint,
): { dir: 'up' | 'down'; pct: number } | null {
  if (last <= 0n) return null;
  const diff = paid - last;
  const abs = diff < 0n ? -diff : diff;
  const pct = Number((abs * 100n * 2n + last) / (last * 2n));
  return pct === 0 ? null : { dir: diff > 0n ? 'up' : 'down', pct };
}

/** Advance still to recover: given, less taken back from wages, less cash returned. Never below zero. */
export function advanceLeft(advances: bigint, wageRecovery: bigint, returned: bigint): bigint {
  const left = advances - wageRecovery - returned;
  return left > 0n ? left : 0n;
}

/** Share of the working capital left, as thousandths clamped to 0..1000 (no floats on money). */
export function capitalPermille(left: bigint, capital: bigint): number {
  if (capital <= 0n) return 0;
  const p = (left * 1000n) / capital;
  return Number(p < 0n ? 0n : p > 1000n ? 1000n : p);
}

export type DayState = 'present' | 'leave' | 'absent' | 'unmarked';

/** One day for the people the viewer may mark: a mark wins over leave; approved leave wins over no mark. */
export function dayBreakdown(
  people: readonly string[],
  marks: ReadonlyMap<string, { status: 'present' | 'half' | 'absent' }>,
  leave: readonly { memberId: string; startDay: string; endDay: string; status: string }[],
  day: string,
): Record<DayState, number> {
  const out: Record<DayState, number> = { present: 0, leave: 0, absent: 0, unmarked: 0 };
  for (const id of people) {
    const mark = marks.get(`${id}|${day}`);
    if (mark) out[mark.status === 'absent' ? 'absent' : 'present'] += 1;
    else if (
      leave.some(
        (l) => l.memberId === id && l.status === 'approved' && l.startDay <= day && l.endDay >= day,
      )
    )
      out.leave += 1;
    else out.unmarked += 1;
  }
  return out;
}

const shiftDay = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Leave still ahead (ends today or later), approved or pending, soonest first; optional member, horizon and cap. */
export function upcomingLeave<
  L extends { id: string; memberId: string; startDay: string; endDay: string; status: string },
>(
  leave: readonly L[],
  today: string,
  opts: { memberId?: string | null; withinDays?: number; limit?: number } = {},
): L[] {
  const horizon = opts.withinDays === undefined ? null : shiftDay(today, opts.withinDays);
  const rows = leave
    .filter(
      (l) =>
        l.status !== 'rejected' &&
        l.endDay >= today &&
        (!opts.memberId || l.memberId === opts.memberId) &&
        (horizon === null || l.startDay <= horizon),
    )
    .sort((a, b) => a.startDay.localeCompare(b.startDay) || a.id.localeCompare(b.id));
  return opts.limit ? rows.slice(0, opts.limit) : rows;
}

/** First weekday of the viewer's locale, 0 = Sunday; Monday when the browser cannot say. */
export function firstWeekday(locale: string): number {
  try {
    const loc = new Intl.Locale(locale) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const first = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay;
    return first === undefined ? 1 : first % 7;
  } catch {
    return 1;
  }
}
