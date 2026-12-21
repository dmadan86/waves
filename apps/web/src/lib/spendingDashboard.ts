import { byCodeUnit, isInvestmentCategory, type CurrencyCode, type PersonalTxn } from '@waves/core';

export type Period = 'month' | 'quarter' | 'year';
export interface DateRange {
  start: string;
  end: string;
  days: number;
}

const dateParts = (date: string) => date.split('-').map(Number) as [number, number, number];
const dateString = (date: Date) => date.toISOString().slice(0, 10);
const shift = (date: string, days: number) => {
  const [year, month, day] = dateParts(date);
  return dateString(new Date(Date.UTC(year, month - 1, day + days)));
};
const monthEnd = (year: number, month: number) => dateString(new Date(Date.UTC(year, month, 0)));

export function periodRange(today: string, period: Period): DateRange {
  const [year, month] = dateParts(today);
  const firstMonth =
    period === 'year' ? 1 : period === 'quarter' ? Math.floor((month - 1) / 3) * 3 + 1 : month;
  const lastMonth = period === 'year' ? 12 : period === 'quarter' ? firstMonth + 2 : month;
  const start = `${year}-${String(firstMonth).padStart(2, '0')}-01`;
  const end = monthEnd(year, lastMonth);
  return {
    start,
    end,
    days:
      Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) +
      1,
  };
}

export function previousRange(range: DateRange): DateRange {
  const [year, month] = dateParts(range.start);
  const previousEnd = shift(range.start, -1);
  const [prevYear, prevMonth] = dateParts(previousEnd);
  const months = (dateParts(range.end)[0] - year) * 12 + dateParts(range.end)[1] - month + 1;
  const startMonth = prevMonth - months + 1;
  const startYear = prevYear + Math.floor((startMonth - 1) / 12);
  const normalizedMonth = ((((startMonth - 1) % 12) + 12) % 12) + 1;
  const start = `${startYear}-${String(normalizedMonth).padStart(2, '0')}-01`;
  return {
    start,
    end: previousEnd,
    days:
      Math.round(
        (Date.parse(`${previousEnd}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000,
      ) + 1,
  };
}

const matching = (txn: PersonalTxn, currency: CurrencyCode, range: DateRange) =>
  txn.currency === currency && txn.date >= range.start && txn.date <= range.end;
const spending = (txn: PersonalTxn) =>
  txn.kind === 'expense' && !isInvestmentCategory(txn.category);

export function spentIn(
  txns: readonly PersonalTxn[],
  range: DateRange,
  currency: CurrencyCode,
): bigint {
  return txns.reduce(
    (sum, txn) => sum + (matching(txn, currency, range) && spending(txn) ? txn.amount : 0n),
    0n,
  );
}
export function incomeIn(
  txns: readonly PersonalTxn[],
  range: DateRange,
  currency: CurrencyCode,
): bigint {
  return txns.reduce(
    (sum, txn) =>
      sum +
      (matching(txn, currency, range) &&
      txn.kind === 'income' &&
      !isInvestmentCategory(txn.category)
        ? txn.amount
        : 0n),
    0n,
  );
}
export function compare(
  current: bigint,
  previous: bigint,
): { direction: 'up' | 'down' | 'same' | 'none'; percent: number | null; delta: bigint } {
  const delta = current - previous;
  if (previous === 0n) return { direction: 'none', percent: null, delta };
  const percent = Number(
    (delta * 100n + (delta >= 0n ? previous / 2n : -previous / 2n)) / previous,
  );
  return { direction: delta > 0n ? 'up' : delta < 0n ? 'down' : 'same', percent, delta };
}

export function cumulativeSeries(
  txns: readonly PersonalTxn[],
  range: DateRange,
  currency: CurrencyCode,
  today: string,
) {
  const last = today < range.end ? today : range.end;
  const result: { day: number; date: string; total: bigint; delta: bigint }[] = [];
  let total = 0n;
  for (let date = range.start, day = 0; date <= last; date = shift(date, 1), day++) {
    const daily = spentIn(txns, { start: date, end: date, days: 1 }, currency);
    total += daily;
    result.push({ day, date, total, delta: daily });
  }
  return result;
}
export type Series = ReturnType<typeof cumulativeSeries>;
export function alignedSeries(
  txns: readonly PersonalTxn[],
  today: string,
  period: Period,
  currency: CurrencyCode,
): { current: Series; previous: Series; max: bigint } {
  const range = periodRange(today, period);
  const current = cumulativeSeries(txns, range, currency, today);
  const previous = cumulativeSeries(txns, previousRange(range), currency, previousRange(range).end);
  return {
    current,
    previous,
    max:
      current.reduce((m, p) => (p.total > m ? p.total : m), 0n) >
      previous.reduce((m, p) => (p.total > m ? p.total : m), 0n)
        ? current.reduce((m, p) => (p.total > m ? p.total : m), 0n)
        : previous.reduce((m, p) => (p.total > m ? p.total : m), 0n),
  };
}
export function biggestSpendOn(
  txns: readonly PersonalTxn[],
  date: string,
  currency: CurrencyCode,
): PersonalTxn | null {
  return (
    txns
      .filter((txn) => txn.date === date && txn.currency === currency && spending(txn))
      .sort((a, b) =>
        a.amount === b.amount ? byCodeUnit(a.id, b.id) : a.amount > b.amount ? -1 : 1,
      )[0] ?? null
  );
}
export function lastSevenDays(txns: readonly PersonalTxn[], today: string, currency: CurrencyCode) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = shift(today, i - 6);
    return {
      date,
      weekdayIndex: new Date(
        Date.UTC(...(dateParts(date) as [number, number, number])),
      ).getUTCDay(),
      spent: spentIn(txns, { start: date, end: date, days: 1 }, currency),
    };
  });
}
export function noSpendDays(
  txns: readonly PersonalTxn[],
  today: string,
  currency: CurrencyCode,
  weeks = 26,
) {
  const start = shift(today, 1 - weeks * 7);
  const dates = Array.from({ length: weeks * 7 }, (_, i) => shift(start, i));
  const ledgerDates = txns
    .filter((t) => t.currency === currency)
    .map((t) => t.date)
    .sort(byCodeUnit);
  const first = ledgerDates[0];
  const amounts: bigint[] = dates.map((date) =>
    spentIn(txns, { start: date, end: date, days: 1 }, currency),
  );
  const positives = amounts.filter((n) => n > 0n).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const q1 = positives[Math.floor((positives.length - 1) / 3)];
  const q2 = positives[Math.floor(((positives.length - 1) * 2) / 3)];
  const cells = dates.map((date, i) => ({
    date,
    spent: amounts[i] ?? 0n,
    level:
      (amounts[i] ?? 0n) === 0n
        ? (0 as const)
        : q1 === q2
          ? (2 as const)
          : (amounts[i] ?? 0n) <= q1!
            ? (1 as const)
            : (amounts[i] ?? 0n) <= q2!
              ? (2 as const)
              : (3 as const),
  }));
  return {
    noSpend: cells.filter((c) => c.spent === 0n && first !== undefined && c.date >= first).length,
    cells,
  };
}
export function allocation(txns: readonly PersonalTxn[], range: DateRange, currency: CurrencyCode) {
  const income = incomeIn(txns, range, currency);
  const totals = new Map<string | null, bigint>();
  for (const txn of txns)
    if (matching(txn, currency, range) && spending(txn))
      totals.set(txn.category, (totals.get(txn.category) ?? 0n) + txn.amount);
  const sorted = [...totals].sort((a, b) =>
    a[1] === b[1] ? byCodeUnit(a[0] ?? '', b[0] ?? '') : a[1] > b[1] ? -1 : 1,
  );
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((sum, [, amount]) => sum + amount, 0n);
  const parts = [
    ...top.map(([category, amount]) => ({ category, amount })),
    ...(rest ? [{ category: 'other', amount: rest }] : []),
  ];
  const spent = spentIn(txns, range, currency);
  const saved = income > spent ? income - spent : 0n;
  return {
    income,
    parts,
    saved,
    overspent: spent > income ? spent - income : 0n,
    savedPercent: income === 0n ? null : Number((saved * 100n + income / 2n) / income),
  };
}
export function dailyLimit(monthlyBudget: bigint | null, daysInMonth: number): bigint | null {
  return monthlyBudget === null || monthlyBudget <= 0n || daysInMonth <= 0
    ? null
    : monthlyBudget / BigInt(daysInMonth);
}
