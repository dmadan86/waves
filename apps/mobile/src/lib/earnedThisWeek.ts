import {
  attendanceHoursText,
  rowTerms,
  startingRow,
  wageLine,
  workedDaysText,
  type AttendanceMark,
  type CalendarPayRule,
  type CurrencyCode,
  type SavedPay,
} from '@waves/core';

export interface EarnedWeekInput {
  memberId: string;
  /** The person's saved pay, as on the wage run. */
  saved: SavedPay;
  /** Their own daily rate, else the company default (0 when neither is set). */
  dailyRate: bigint;
  currency: CurrencyCode;
  marks: Iterable<AttendanceMark & { hours?: string; otHours?: string }>;
  /** Paid leave and paid holidays, as the wage run counts them. */
  rule: CalendarPayRule;
  today: string;
  /** 0 = Sunday. */
  firstWeekday: number;
}

export type EarnedThisWeek =
  { kind: 'days'; days: string; amount: bigint } | { kind: 'hours'; hours: string; amount: bigint };

/**
 * An estimate of this week's wages, built with the same pieces as the wage run (days with paid
 * leave and holidays, hours, overtime, the person's rate or the company default). Only daily and
 * hourly pay; it leaves out bata, advance recovery and deductions, and the wage run is the truth.
 */
export function earnedThisWeek(input: EarnedWeekInput): EarnedThisWeek | null {
  const date = new Date(`${input.today}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return null;
  const back = (date.getUTCDay() - input.firstWeekday + 7) % 7;
  const start = new Date(date.getTime() - back * 86_400_000).toISOString().slice(0, 10);
  const marks = [...input.marks];
  const daysText = workedDaysText(marks, input.memberId, start, input.today, input.rule);
  const h = attendanceHoursText(marks, input.memberId, start, input.today);
  const row = startingRow({
    saved: input.saved,
    dailyRate: input.dailyRate,
    currency: input.currency,
    daysText,
    hoursText: h.hours,
    otHoursText: h.otHours,
    periodDays: 7,
  });
  if (row.mode !== 'days_rate' && row.mode !== 'hours_rate') return null;
  const { terms } = rowTerms(row, {
    currency: input.currency,
    dailyRate: input.dailyRate,
    dueOutstanding: 0n,
  });
  if (!terms) return null;
  const line = wageLine({ ...terms, claimsMinor: 0n, outstandingAdvanceMinor: 0n });
  if (!line || line.gross <= 0n) return null;
  return row.mode === 'days_rate'
    ? { kind: 'days', days: daysText, amount: line.gross }
    : { kind: 'hours', hours: h.hours, amount: line.gross };
}
