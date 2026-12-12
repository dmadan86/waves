import { addToDate, dayDelta } from '../personal/compute';
import { byCodeUnit } from '../text/order';
import { ceilDiv } from './stats';
import { roundDownTo, roundUpTo, trimStep } from './rounding';
import { bufferFor, buildLedger, type LedgerInput } from './ledger';
import type { Baseline, Goal, GoalPlan, GoalStatus, Lever, Ledger } from './types';

export interface GoalEvalInput {
  readonly today: string;
  readonly currency: string;
  readonly goals: readonly Goal[];
  readonly ledgerInput: LedgerInput;
  readonly baseline: Baseline;
}

const max = (a: bigint, b: bigint) => (a > b ? a : b);
const monthsFor = (days: number) => Math.max(1, Math.ceil(days / 30));
const explainGap = (remaining: bigint, months: number) =>
  `Remaining ${remaining} over ${months} months = ${ceilDiv(remaining, BigInt(months))} a month`;
function testStatus(
  g: Goal,
  remaining: bigint,
  priorNeed: bigint,
  start: string,
  daysLeft: number,
  earlier: readonly { remaining: bigint; daysLeft: number; start: string }[],
  ledger: Ledger,
  today: string,
): {
  status: GoalStatus;
  shortBy: bigint;
  priorNeed: bigint;
  freeLow: bigint;
  freeExpected: bigint;
  /** Conservative gap: the shortfall at the due date or the deepest dip, whichever is larger. */
  gapLow: bigint;
} {
  const idx = Math.max(0, Math.min(ledger.days.length - 1, dayDelta(today, g.dueDate)));
  const buffer = bufferFor(ledger);
  const freeLow = ledger.days[idx]!.low - buffer;
  const freeExpected = ledger.days[idx]!.expected - buffer;
  const dip = (band: 'low' | 'expected') => {
    let worst = 0n;
    for (let t = 0; t <= idx; t++) {
      let aside = 0n;
      const contribution = (amount: bigint, goalStart: string, span: number) => {
        const passed = Math.min(span, Math.max(0, dayDelta(goalStart, ledger.days[t]!.date) + 1));
        return (amount * BigInt(passed)) / BigInt(span);
      };
      aside += contribution(remaining, start, daysLeft);
      for (const h of earlier) aside += contribution(h.remaining, h.start, h.daysLeft);
      const deficit = ledger.days[t]![band] - aside;
      if (deficit < worst) worst = deficit;
    }
    return worst;
  };
  const need = priorNeed + remaining;
  const lowDip = dip('low'),
    expectedDip = dip('expected');
  const gapLow = max(1n, max(need - freeLow, -lowDip));
  if (freeLow >= need && lowDip >= 0n)
    return { status: 'onTrack', shortBy: 0n, priorNeed, freeLow, freeExpected, gapLow };
  if (freeExpected >= need && expectedDip >= 0n)
    return {
      status: 'tight',
      shortBy: max(1n, need - freeLow > -lowDip ? need - freeLow : -lowDip),
      priorNeed,
      freeLow,
      freeExpected,
      gapLow,
    };
  return {
    status: 'short',
    shortBy: max(1n, need - freeExpected > -expectedDip ? need - freeExpected : -expectedDip),
    priorNeed,
    freeLow,
    freeExpected,
    gapLow,
  };
}

/** Evaluates currency-matched goals in due-date and priority order. */
export function evaluateGoals(input: GoalEvalInput): GoalPlan[] {
  const goals = input.goals
    .filter((g) => g.currency === input.currency)
    .slice()
    .sort((a, b) =>
      a.dueDate < b.dueDate
        ? -1
        : a.dueDate > b.dueDate
          ? 1
          : (a.priority ?? Infinity) - (b.priority ?? Infinity) ||
            (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const maxDue = goals.reduce((d, g) => (g.dueDate > d ? g.dueDate : d), input.today);
  const days = Math.min(800, Math.max(input.ledgerInput.days, dayDelta(input.today, maxDue) + 1));
  const baseInput = { ...input.ledgerInput, today: input.today, days };
  const ledger = buildLedger(baseInput);
  const prior: { g: Goal; remaining: bigint; daysLeft: number; start: string }[] = [];
  return goals.map((g) => {
    const start = g.startFrom && g.startFrom > input.today ? g.startFrom : input.today;
    const remaining = max(0n, g.target - g.saved);
    const daysLeft = Math.max(1, dayDelta(start, g.dueDate) + 1);
    const months = monthsFor(daysLeft),
      weeks = Math.max(1, Math.ceil(daysLeft / 7));
    const priorNeed = prior.reduce((s, p) => s + p.remaining, 0n);
    const explain = [explainGap(remaining, months), `Target ${g.target}, saved ${g.saved}`];
    if (remaining === 0n)
      return {
        goalId: g.id,
        remaining,
        daysLeft: 0,
        perMonth: 0n,
        perWeek: 0n,
        perDay: 0n,
        status: 'done',
        shortBy: 0n,
        levers: [],
        unclosedPerMonth: 0n,
        explain,
      };
    const result = testStatus(g, remaining, priorNeed, start, daysLeft, prior, ledger, input.today);
    explain.splice(1, 0, `Safe money through the due date (conservative): ${result.freeLow}`);
    const levers: Lever[] = [];
    let unclosedPerMonth = 0n;
    if (result.status !== 'onTrack') {
      const gapLow = result.gapLow;
      const gapPerMonth = ceilDiv(gapLow, BigInt(months));
      const step = trimStep(input.currency as import('../money/currency').CurrencyCode);
      const candidates = input.baseline.lines
        .filter((l) => !l.essential)
        .map((l) => {
          const from = (l.weekly * 365n) / 84n;
          const headroom = from - (l.floorWeekly * 365n) / 84n;
          const avail = headroom < (from * 30n) / 100n ? headroom : (from * 30n) / 100n;
          return { category: l.category, from, avail };
        })
        .filter((x) => x.avail > 0n)
        .sort((a, b) =>
          a.avail === b.avail
            ? byCodeUnit(a.category ?? '', b.category ?? '')
            : a.avail > b.avail
              ? -1
              : 1,
        );
      let need = gapPerMonth;
      const items = [];
      for (const c of candidates) {
        if (need <= 0n) break;
        const raw = c.avail < need ? c.avail : need;
        const saves =
          need <= c.avail
            ? roundUpTo(raw, step) > c.avail
              ? c.avail
              : roundUpTo(raw, step)
            : roundDownTo(raw, step);
        if (saves <= 0n) continue;
        items.push({ category: c.category, from: c.from, to: c.from - saves, saves });
        need -= saves;
      }
      if (items.length) {
        const savesPerMonth = items.reduce((s, x) => s + x.saves, 0n);
        unclosedPerMonth = max(0n, gapPerMonth - savesPerMonth);
        levers.push({
          kind: 'trim',
          items,
          savesPerMonth,
          remainderPerMonth: unclosedPerMonth,
          explain: [`Reduce flexible costs by ${savesPerMonth} per month`],
        });
      } else unclosedPerMonth = gapPerMonth;
      for (let k = 1; k <= 24; k++) {
        const newDate = addToDate(g.dueDate, 'monthly', k);
        const longer = Math.min(800, dayDelta(input.today, newDate) + 1);
        const moved = buildLedger({ ...baseInput, days: longer });
        const movedDays = Math.max(1, dayDelta(start, newDate) + 1);
        if (
          testStatus(
            { ...g, dueDate: newDate },
            remaining,
            priorNeed,
            start,
            movedDays,
            prior,
            moved,
            input.today,
          ).status === 'onTrack'
        ) {
          levers.push({
            kind: 'moveDate',
            newDate,
            extraMonths: k,
            requiredPerMonth: ceilDiv(remaining, BigInt(monthsFor(movedDays))),
            explain: [`Move the due date to ${newDate}`],
          });
          break;
        }
      }
      const newTarget = roundDownTo(g.saved + max(0n, result.freeLow - priorNeed), step);
      if (newTarget > 0n && newTarget < g.target)
        levers.push({
          kind: 'lowerTarget',
          newTarget,
          explain: [`Lower the target to ${newTarget}`],
        });
    }
    prior.push({ g, remaining, daysLeft, start });
    return {
      goalId: g.id,
      remaining,
      daysLeft,
      perMonth: ceilDiv(remaining, BigInt(months)),
      perWeek: ceilDiv(remaining, BigInt(weeks)),
      perDay: ceilDiv(remaining, BigInt(daysLeft)),
      status: result.status,
      shortBy: result.shortBy,
      levers,
      unclosedPerMonth,
      explain,
    };
  });
}
