import type { CurrencyCode } from '../money/currency';
import { dayDelta, monthKey, monthRange, recentMonths, stepOccurrence } from '../personal/compute';
import { weekStartOf } from '../personal/plan';
import { detectRecurring } from '../personal/services/detect';
import type { PersonalRecurring, PersonalTxn } from '../personal/types';
import { floorDiv, median, percentile25, trimmedMean } from './stats';
import type { BandAmount, IncomeStream } from './types';

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const addDays = (date: string, n: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + n)).toISOString().slice(0, 10);
};

function blankStream(
  fields: Partial<IncomeStream> &
    Pick<IncomeStream, 'id' | 'name' | 'shape' | 'currency' | 'source'>,
): IncomeStream {
  return {
    amount: null,
    cadence: 'monthly',
    interval: 1,
    secondDay: null,
    anchorDate: null,
    endDate: null,
    workDays: [],
    low: null,
    expected: null,
    ...fields,
  };
}

/** Finds declared and history-based income streams for one currency. */
export function detectIncomeStreams(
  txns: readonly PersonalTxn[],
  recurrings: readonly PersonalRecurring[],
  today: string,
  currency: CurrencyCode,
): IncomeStream[] {
  const out: IncomeStream[] = [];
  const rules = recurrings.filter(
    (r) => r.active && r.txnKind === 'income' && r.currency === currency,
  );
  const ruleIds = new Set(rules.map((r) => r.id));
  for (const r of rules) {
    const shape = r.tenancyId
      ? 'rental'
      : (r.cadence === 'monthly' && r.interval > 1) || r.cadence === 'yearly'
        ? 'periodic'
        : 'fixed';
    out.push(
      blankStream({
        id: `rule:${r.id}`,
        name: r.note ?? r.category ?? r.id,
        shape,
        currency,
        source: 'rule',
        amount: r.amount,
        cadence: r.cadence === 'yearly' ? 'monthly' : r.cadence,
        interval: r.cadence === 'yearly' ? 12 * r.interval : r.interval,
        secondDay: r.secondDay,
        anchorDate: r.anchorDate,
        endDate: r.endDate,
      }),
    );
  }
  const income = txns
    .filter((t) => t.kind === 'income' && t.currency === currency && t.recurringId === null)
    .sort((a, b) => cmp(a.date, b.date) || cmp(a.id, b.id));
  const candidates = detectRecurring(
    income
      .filter((t) => t.note)
      .map((t) => ({
        id: t.id,
        merchant: t.note,
        amount: t.amount,
        kind: 'income' as const,
        date: t.date,
        currency: t.currency,
      })),
    { today },
  );
  const consumed = new Set<string>();
  for (const c of candidates) {
    if (c.confidence !== 'high' && c.confidence !== 'medium') continue;
    c.evidence.forEach((e) => consumed.add(e.id));
    const periodic = (c.cadence === 'monthly' && c.interval > 1) || c.cadence === 'yearly';
    out.push(
      blankStream({
        id: `det:${c.key}`,
        name: c.name,
        shape: periodic ? 'periodic' : 'fixed',
        currency,
        source: 'detected',
        amount: c.amount,
        cadence: c.cadence === 'yearly' ? 'monthly' : c.cadence,
        interval: c.cadence === 'yearly' ? 12 * c.interval : c.interval,
        secondDay: null,
        anchorDate: c.lastDate,
      }),
    );
  }
  const residual = income.filter((t) => !consumed.has(t.id) && !ruleIds.has(t.recurringId ?? ''));
  const cutoff = addDays(today, -83);
  const recent = residual.filter((t) => t.date >= cutoff && t.date <= today);
  const weeks = Array.from({ length: 12 }, (_, i) => addDays(weekStartOf(today), -7 * (11 - i)));
  const weekly = weeks.slice(-9, -1).map((w) => recent.filter((t) => weekStartOf(t.date) === w));
  const activeWeeks = weekly.filter((w) => w.length > 0);
  const totals = weekly.map((w) => w.reduce((s, t) => s + t.amount, 0n));
  if (
    activeWeeks.length >= 6 &&
    median(activeWeeks.map((w) => BigInt(new Set(w.map((t) => t.date)).size))) >= 3n
  ) {
    const counts = Array(7).fill(0) as number[];
    for (const w of activeWeeks)
      for (const t of w) {
        const weekday = (new Date(`${t.date}T00:00:00Z`).getUTCDay() + 6) % 7;
        counts[weekday] = counts[weekday]! + 1;
      }
    const workDays = counts.flatMap((n, i) => (n * 2 >= activeWeeks.length ? [i] : []));
    const amounts = activeWeeks.flatMap((w) => w.map((t) => t.amount));
    out.push(
      blankStream({
        id: 'det:daily',
        name: 'Daily income',
        shape: 'daily',
        currency,
        source: 'detected',
        amount: median(amounts),
        workDays,
        low: totals.reduce((a, b) => (a < b ? a : b), totals[0] ?? 0n),
        expected: trimmedMean(totals),
      }),
    );
  } else {
    const lastComplete = addDays(`${monthKey(today)}-01`, -1);
    const months = recentMonths(monthKey(lastComplete), 12);
    const monthlyEntries = residual.filter(
      (t) => t.date <= lastComplete && t.date >= `${months[0]}-01`,
    );
    const distinct = new Set(monthlyEntries.map((t) => monthKey(t.date)));
    if (distinct.size >= 2) {
      const med = median(monthlyEntries.map((t) => t.amount));
      const kept = monthlyEntries.filter((t) => t.amount <= med * 3n);
      const first = monthKey(kept[0]?.date ?? lastComplete);
      const keys = months.filter((m) => m >= first);
      const sums = keys.map((m) =>
        kept.filter((t) => monthKey(t.date) === m).reduce((s, t) => s + t.amount, 0n),
      );
      out.push(
        blankStream({
          id: 'det:irregular',
          name: 'Irregular income',
          shape: 'irregular',
          currency,
          source: 'detected',
          amount: null,
          low: percentile25(sums),
          expected: trimmedMean(sums),
        }),
      );
    }
  }
  return out.sort((a, b) => cmp(a.id, b.id));
}

/** Keeps declared streams and removes sufficiently overlapping detected streams. */
export function resolveStreams(
  declared: readonly IncomeStream[],
  detected: readonly IncomeStream[],
): IncomeStream[] {
  const kept = detected.filter(
    (d) =>
      !declared.some(
        (x) =>
          x.shape === d.shape &&
          (d.shape === 'daily' ||
            d.shape === 'irregular' ||
            x.amount === null ||
            (d.amount !== null &&
              (d.amount > x.amount ? d.amount - x.amount : x.amount - d.amount) * 10n <= x.amount)),
      ),
  );
  return [...declared, ...kept].sort((a, b) => cmp(a.id, b.id));
}

/** Projects stream payments into low and expected daily income bands. */
export function incomeByDay(
  streams: readonly IncomeStream[],
  from: string,
  days: number,
): BandAmount[] {
  const out = Array.from({ length: Math.max(0, days) }, () => ({ low: 0n, expected: 0n }));
  for (const s of streams) {
    if (s.shape === 'daily') {
      const wd = s.workDays.length || 1;
      for (let i = 0; i < out.length; i++) {
        const date = addDays(from, i),
          weekday = (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
        const pos = s.workDays.indexOf(weekday);
        if (pos < 0) continue;
        const weekStart = weekStartOf(date);
        const k = Array.from({ length: 7 }, (_, j) => addDays(weekStart, j))
          .filter((d) => s.workDays.includes((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7))
          .indexOf(date);
        const spread = (v: bigint | null) => {
          const total = v ?? (s.amount ?? 0n) * BigInt(wd);
          return (
            floorDiv(total * BigInt(k + 1), BigInt(wd)) - floorDiv(total * BigInt(k), BigInt(wd))
          );
        };
        out[i] = {
          low: out[i]!.low + spread(s.low),
          expected: out[i]!.expected + spread(s.expected),
        };
      }
    } else if (s.shape === 'irregular') {
      for (let i = 0; i < out.length; i++) {
        const date = addDays(from, i),
          range = monthRange(monthKey(date))!;
        const k = dayDelta(range.from, date),
          n = dayDelta(range.from, range.to) + 1;
        const spread = (v: bigint | null) =>
          floorDiv((v ?? 0n) * BigInt(k + 1), BigInt(n)) -
          floorDiv((v ?? 0n) * BigInt(k), BigInt(n));
        out[i] = {
          low: out[i]!.low + spread(s.low),
          expected: out[i]!.expected + spread(s.expected),
        };
      }
    } else if (s.anchorDate && s.amount !== null) {
      const rule = {
        cadence: s.cadence,
        interval: s.interval,
        secondDay: s.secondDay,
        anchorDate: s.anchorDate,
      };
      let date = s.anchorDate;
      for (let step = 0; step < 5000 && date <= addDays(from, out.length); step++) {
        const idx = dayDelta(from, date);
        if (idx >= 0 && idx < out.length) {
          const expectedOn = s.shape === 'rental' || !s.endDate || date <= s.endDate;
          const lowOn = !s.endDate || date <= s.endDate;
          out[idx] = {
            low: out[idx]!.low + (lowOn ? s.amount : 0n),
            expected: out[idx]!.expected + (expectedOn ? s.amount : 0n),
          };
        }
        const next = stepOccurrence(rule, date);
        if (next <= date) break;
        date = next;
      }
    }
  }
  return out;
}
