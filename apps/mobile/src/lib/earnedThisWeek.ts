import { allowanceAmount, decimalTimesRate } from '@waves/core';

export interface EarnedWeekMark {
  memberId?: string;
  day?: string;
  status: 'present' | 'half' | 'absent';
  hours?: string | number;
}

export interface EarnedWeekInput {
  memberId: string;
  payType?: 'daily' | 'weekly' | 'monthly' | 'hourly' | 'piece' | null;
  payAmountMinor?: string | null;
  hourlyRateMinor?: string | null;
  marks: ReadonlyMap<string, EarnedWeekMark> | readonly EarnedWeekMark[];
  today: string;
  firstWeekday: number;
}

export type EarnedThisWeek =
  { kind: 'days'; days: string; amount: bigint } | { kind: 'hours'; hours: string; amount: bigint };

/** Estimate this week's earned wages using the same rounding as a wage run. */
export function earnedThisWeek(input: EarnedWeekInput): EarnedThisWeek | null {
  const { payType, today } = input;
  const rateText =
    payType === 'daily'
      ? input.payAmountMinor
      : payType === 'hourly'
        ? (input.hourlyRateMinor ?? input.payAmountMinor)
        : null;
  if (!rateText || !/^\d+$/.test(rateText)) return null;
  const rate = BigInt(rateText);
  if (rate <= 0n) return null;
  const date = new Date(`${today}T00:00:00Z`);
  if (!Number.isFinite(date.getTime())) return null;
  const start = new Date(date);
  const offset = (date.getUTCDay() - input.firstWeekday + 7) % 7;
  start.setUTCDate(start.getUTCDate() - offset);
  const startIso = start.toISOString().slice(0, 10);
  const marks: { memberId?: string; day?: string; mark: EarnedWeekMark }[] = Array.isArray(
    input.marks,
  )
    ? (input.marks as readonly EarnedWeekMark[]).map((mark) => ({
        memberId: mark.memberId,
        day: mark.day,
        mark,
      }))
    : [...(input.marks as ReadonlyMap<string, EarnedWeekMark>).entries()].map(([key, mark]) => {
        const [memberId, day] = key.split('|');
        return { memberId, day, mark };
      });
  const own = marks.filter(
    (entry) =>
      entry.memberId === input.memberId && entry.day && entry.day >= startIso && entry.day <= today,
  );
  if (!own.length) return null;

  if (payType === 'daily') {
    const halfDays = own.reduce(
      (sum, { mark }) => sum + (mark.status === 'present' ? 2 : mark.status === 'half' ? 1 : 0),
      0,
    );
    if (!halfDays) return null;
    const days = `${Math.floor(halfDays / 2)}${halfDays % 2 ? '.5' : ''}`;
    const amount = allowanceAmount(days, rate);
    return amount === null ? null : { kind: 'days', days, amount };
  }
  if (payType === 'hourly') {
    let hundredths = 0;
    for (const { mark } of own) {
      if (mark.status === 'absent' || mark.hours == null) continue;
      const text = String(mark.hours).trim();
      const match = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(text);
      if (match) hundredths += Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
    }
    if (!hundredths) return null;
    const hours = `${Math.floor(hundredths / 100)}${
      hundredths % 100
        ? `.${String(hundredths % 100)
            .padStart(2, '0')
            .replace(/0$/, '')}`
        : ''
    }`;
    const amount = decimalTimesRate(hours, 2, rate);
    return amount === null ? null : { kind: 'hours', hours, amount };
  }
  return null;
}
