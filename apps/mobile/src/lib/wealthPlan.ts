/**
 * Pure helpers for Investments and Rentals: free limits, region hints, how the
 * answers become records, and which reminders to hold. No clock, no storage.
 * Region only changes hint text and the deposit word, never a stored value.
 */

import type { RentalDraft } from '@/data/personalWealth';
import {
  byCodeUnit,
  addPlanDays,
  monthKey,
  recentMonths,
  rentBalance,
  rentCardStatus,
  type RentBalance,
  type RentStatus,
  rentDues,
  stepOccurrence,
  type Cadence,
  type InvestmentType,
  type PersonalInvestment,
  type PersonalProperty,
  type PersonalRecurring,
  type PersonalTenancy,
  type PersonalTxn,
  minorUnitScale,
  type CurrencyCode,
  settleDeposit,
  type PropertyType,
  type RentFrequency,
  pendingEscalation,
  raiseForOf,
  raisedRent,
} from '@waves/core';

export const FREE_INVESTMENTS = 3;
export const FREE_PROPERTIES = 1;
export const REMIND_HOUR = 10;

export type Region = 'IN' | 'US' | 'GB' | 'AU' | 'AE' | 'other';

export function regionOf(country: string | null | undefined): Region {
  const c = (country ?? '').toUpperCase();
  return c === 'IN' || c === 'US' || c === 'GB' || c === 'AU' || c === 'AE' ? c : 'other';
}

/** A region example for a type from the language's `typeHints` (`fund.IN`), or null. Hint text only. */
export function typeHint(
  type: InvestmentType,
  region: Region,
  hints: Readonly<Record<string, string>>,
): string | null {
  const own = hints[`${type}.${region}`];
  if (own) return own;
  return type === 'savings_group' ? (hints['savings_group.other'] ?? null) : null;
}

export type DepositTerm = 'depositAdvance' | 'depositBond' | 'depositSecurity' | 'depositHeld';

/** The word for the deposit: Advance (IN), Bond (AU), Security deposit (US/UK/AE). */
export function depositTerm(region: Region): DepositTerm {
  return region === 'IN'
    ? 'depositAdvance'
    : region === 'AU'
      ? 'depositBond'
      : region === 'US' || region === 'GB' || region === 'AE'
        ? 'depositSecurity'
        : 'depositHeld';
}

export function cadenceFor(freq: RentFrequency): { cadence: Cadence; interval: number } {
  switch (freq) {
    case 'weekly':
      return { cadence: 'weekly', interval: 1 };
    case 'fortnightly':
      return { cadence: 'weekly', interval: 2 };
    case 'quarterly':
      return { cadence: 'monthly', interval: 3 };
    case 'yearly':
      return { cadence: 'yearly', interval: 1 };
    default:
      return { cadence: 'monthly', interval: 1 };
  }
}

/** Reverse of `cadenceFor`, for showing a rule's rhythm. */
export function frequencyOfRule(
  rule: Pick<PersonalRecurring, 'cadence' | 'interval'>,
): RentFrequency {
  if (rule.cadence === 'weekly') return rule.interval === 2 ? 'fortnightly' : 'weekly';
  if (rule.cadence === 'yearly') return 'yearly';
  return rule.interval === 3 ? 'quarterly' : 'monthly';
}

export const investmentCategory = (type: InvestmentType): string => `inv.${type}`;

/** A due date in `month` ('YYYY-MM') on `day`, clamped to the month's length. */
export function dateInMonth(month: string, day: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** The first due date on or after `today` for a monthly-style schedule on `day`. */
export function firstDue(today: string, day: number): string {
  const here = dateInMonth(today.slice(0, 7), day);
  if (here >= today) return here;
  const [y, m] = today.slice(0, 7).split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return dateInMonth(next, day);
}

/**
 * The first rent due to track. An existing tenancy that began long ago starts
 * from this month, so years of history do not appear as overdue; one that has
 * not begun yet starts at its first due day after the start.
 */
export function rentAnchor(start: string, day: number, today: string, freq: RentFrequency): string {
  if (start === today) return start;
  const early = start <= today;
  if (freq === 'weekly' || freq === 'fortnightly') return early ? today : start;
  return early ? dateInMonth(today.slice(0, 7), day) : firstDue(start, day);
}

export const atInvestmentLimit = (activeCount: number, isPro: boolean): boolean =>
  !isPro && activeCount >= FREE_INVESTMENTS;
export const atPropertyLimit = (activeCount: number, isPro: boolean): boolean =>
  !isPro && activeCount >= FREE_PROPERTIES;

/** A rent raise ends the old rule the day before the new one starts. */
export function endDayBefore(date: string): string {
  return addPlanDays(date, -1);
}

export function rentRaiseDates(
  rule: PersonalRecurring,
  effective: string,
): { due: string; oldEnd: string } {
  let due = rule.nextDate || rule.anchorDate;
  for (let i = 0; due < effective && i < 800; i += 1) {
    const next = stepOccurrence(rule, due);
    if (next <= due) break;
    due = next;
  }
  return { due, oldEnd: endDayBefore(due) };
}

export function rulesToCloseOnLeave(
  rules: readonly PersonalRecurring[],
  leave: string,
): PersonalRecurring[] {
  return rules.filter((r) => r.active && (r.endDate === null || r.endDate > leave));
}

/**
 * The rule collecting rent for a tenancy on `on`: start <= on and no end or
 * end >= on, newest start first. A tenancy that has not started yet falls back
 * to its earliest upcoming rule.
 */
export function currentRentRule(
  rules: readonly PersonalRecurring[],
  tenancyId: string,
  on: string,
): PersonalRecurring | null {
  const mine = rules.filter((r) => r.tenancyId === tenancyId && r.active);
  return (
    mine
      .filter((r) => r.anchorDate <= on && (r.endDate === null || r.endDate >= on))
      .sort((a, b) => (a.anchorDate < b.anchorDate ? 1 : -1))[0] ??
    nextRentRule(rules, tenancyId, on)
  );
}

/** The earliest rule that starts after `on`: a rent raise already booked. */
export function nextRentRule(
  rules: readonly PersonalRecurring[],
  tenancyId: string,
  on: string,
): PersonalRecurring | null {
  return (
    rules
      .filter((r) => r.tenancyId === tenancyId && r.active && r.anchorDate > on)
      .sort((a, b) => (a.anchorDate < b.anchorDate ? -1 : 1))[0] ?? null
  );
}

/** Same id for the same tenancy and start date, so a repeated raise upserts one rule. */
export function raiseRuleId(tenancyId: string | null, from: string): string | null {
  if (!tenancyId) return null;
  let h = 0x811c9dc5;
  for (const c of `${tenancyId}|${from}`) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return `${h.toString(16).padStart(8, '0')}${tenancyId.slice(8)}`;
}

/**
 * Drops raise rules whose predecessor was never ended (the second write of a
 * raise failed), so the raise reads as still pending and Apply can finish it.
 */
export function liveRules(rules: readonly PersonalRecurring[]): PersonalRecurring[] {
  return rules.filter(
    (r) =>
      raiseForOf(r) === null ||
      !rules.some(
        (o) =>
          o.id !== r.id &&
          o.tenancyId === r.tenancyId &&
          o.anchorDate < r.anchorDate &&
          (o.endDate === null || o.endDate >= r.anchorDate),
      ),
  );
}

export const rulesOfTenancy = (
  rules: readonly PersonalRecurring[],
  tenancyId: string,
): PersonalRecurring[] => rules.filter((r) => r.tenancyId === tenancyId);

export const paymentsOfTenancy = (
  txns: readonly PersonalTxn[],
  rules: readonly PersonalRecurring[],
): PersonalTxn[] => {
  const ids = new Set(rules.map((r) => r.id));
  return txns.filter(
    (t) => t.kind === 'income' && t.recurringId !== null && ids.has(t.recurringId),
  );
};

// ───────────────────────────────────────────────────────────── reminders ──

export interface WealthReminder {
  readonly id: string;
  readonly fireAt: number;
  readonly kind: 'sipTomorrow' | 'sipToday' | 'rentDue' | 'rentLate' | 'leaseEnd' | 'maturity';
  readonly name: string;
  readonly amount: bigint;
  readonly currency: string;
  readonly days: number;
  readonly url: string;
}

const at10 = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, REMIND_HOUR, 0, 0, 0).getTime();
};

export const nextDueOnOrAfter = (rule: PersonalRecurring, today: string): string | null => {
  let d = rule.nextDate || rule.anchorDate;
  for (let i = 0; d < today && i < 800; i += 1) {
    const n = stepOccurrence(rule, d);
    if (n <= d) return null;
    d = n;
  }
  return rule.endDate !== null && d > rule.endDate ? null : d;
};

/** At most `limit` local reminders at 10:00, soonest first, all in the future. */
export function planWealthReminders(input: {
  investments: readonly PersonalInvestment[];
  properties: readonly PersonalProperty[];
  tenancies: readonly PersonalTenancy[];
  recurrings: readonly PersonalRecurring[];
  txns: readonly PersonalTxn[];
  today: string;
  now: number;
  limit?: number;
}): WealthReminder[] {
  const { investments, properties, tenancies, recurrings, txns, today, now } = input;
  const out: WealthReminder[] = [];
  const push = (r: WealthReminder): void => {
    if (r.fireAt > now) out.push(r);
  };

  for (const inv of investments) {
    if (inv.status !== 'active') continue;
    for (const rule of recurrings) {
      if (rule.investmentId !== inv.id || !rule.active) continue;
      const due = nextDueOnOrAfter(rule, today);
      if (!due) continue;
      push({
        id: `sip:${rule.id}:${due}`,
        fireAt: at10(rule.autoPost ? addPlanDays(due, -1) : due),
        kind: rule.autoPost ? 'sipTomorrow' : 'sipToday',
        name: inv.name,
        amount: rule.amount,
        currency: rule.currency,
        days: 0,
        url: `waves://investments/${inv.id}`,
      });
    }
    if (inv.maturityDate) {
      for (const n of [30, 7]) {
        push({
          id: `mat:${inv.id}:${n}`,
          fireAt: at10(addPlanDays(inv.maturityDate, -n)),
          kind: 'maturity',
          name: inv.name,
          amount: 0n,
          currency: inv.currency,
          days: n,
          url: `waves://investments/${inv.id}`,
        });
      }
    }
  }

  for (const tn of tenancies) {
    if (tn.status !== 'active') continue;
    const prop = properties.find((p) => p.id === tn.propertyId);
    const name = tn.unit ?? prop?.name ?? tn.tenantName;
    const rules = rulesOfTenancy(recurrings, tn.id);
    const url = `waves://rentals/${tn.propertyId}`;
    const bal = rentBalance(rentDues(rules, today), paymentsOfTenancy(txns, rules), today);
    // Dues already past and still unpaid: nudge 3 days after they fell due.
    for (const line of bal.lines) {
      if (line.status === 'paid') continue;
      const remaining = line.amount - line.paid;
      if (line.date >= today) {
        push({
          id: `rent:${tn.id}:${line.date}`,
          fireAt: at10(line.date),
          kind: 'rentDue',
          name,
          amount: remaining,
          currency: rules.find((r) => r.id === line.ruleId)?.currency ?? prop?.currency ?? 'USD',
          days: 0,
          url,
        });
      }
      push({
        id: `rentlate:${tn.id}:${line.date}`,
        fireAt: at10(addPlanDays(line.date, 3)),
        kind: 'rentLate',
        name,
        amount: remaining,
        currency: rules.find((r) => r.id === line.ruleId)?.currency ?? prop?.currency ?? 'USD',
        days: 3,
        url,
      });
    }
    const rule = currentRentRule(rules, tn.id, today);
    const due = rule ? nextDueOnOrAfter(rule, today) : null;
    if (rule && due && !bal.lines.some((l) => l.date === due)) {
      const remaining = rule.amount > bal.ahead ? rule.amount - bal.ahead : 0n;
      if (remaining > 0n)
        push({
          id: `rent:${tn.id}:${due}`,
          fireAt: at10(due),
          kind: 'rentDue',
          name,
          amount: remaining,
          currency: rule.currency,
          days: 0,
          url,
        });
      if (remaining > 0n)
        push({
          id: `rentlate:${tn.id}:${due}`,
          fireAt: at10(addPlanDays(due, 3)),
          kind: 'rentLate',
          name,
          amount: remaining,
          currency: rule.currency,
          days: 3,
          url,
        });
    }
    if (tn.endDate) {
      for (const n of [60, 30]) {
        push({
          id: `lease:${tn.id}:${n}`,
          fireAt: at10(addPlanDays(tn.endDate, -n)),
          kind: 'leaseEnd',
          name,
          amount: 0n,
          currency: prop?.currency ?? 'USD',
          days: n,
          url,
        });
      }
    }
  }

  return out.sort((a, b) => a.fireAt - b.fireAt).slice(0, input.limit ?? 40);
}

// ───────────────────────────────────────────────────────────── rentals ──

export interface PropertyView {
  readonly tenancy: PersonalTenancy | null;
  readonly rules: PersonalRecurring[];
  readonly rule: PersonalRecurring | null;
  /** A raise already booked for a later date. */
  readonly next: PersonalRecurring | null;
  readonly balance: RentBalance;
  readonly status: RentStatus | 'vacant';
}

export function propertyView(
  property: PersonalProperty,
  tenancies: readonly PersonalTenancy[],
  recurrings: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
  today: string,
): PropertyView {
  const tenancy =
    tenancies.find((t) => t.propertyId === property.id && t.status === 'active') ?? null;
  const rules = tenancy ? rulesOfTenancy(recurrings, tenancy.id) : [];
  const balance = rentBalance(rentDues(rules, today), paymentsOfTenancy(txns, rules), today);
  return {
    tenancy,
    rules,
    rule: tenancy ? currentRentRule(recurrings, tenancy.id, today) : null,
    next: tenancy ? nextRentRule(recurrings, tenancy.id, today) : null,
    balance,
    status: tenancy ? rentCardStatus(balance, today) : 'vacant',
  };
}

/** What came in this month against what fell due this month, across all tenancies. */
export function monthRent(
  views: readonly PropertyView[],
  txns: readonly PersonalTxn[],
  month: string,
): { received: bigint; expected: bigint } {
  let received = 0n;
  let expected = 0n;
  const end = dateInMonth(month, 31);
  for (const v of views) {
    if (!v.tenancy) continue;
    for (const d of rentDues(v.rules, end)) if (monthKey(d.date) === month) expected += d.amount;
    for (const p of paymentsOfTenancy(txns, v.rules)) {
      if (monthKey(p.date) === month) received += p.amount;
    }
  }
  return { received, expected };
}

/** One state per month for the last 12 months, from the tenancy's running balance. */
export function rentStrip(
  balance: RentBalance,
  today: string,
): { month: string; state: RentStatus | 'none' }[] {
  return recentMonths(monthKey(today), 12).map((month) => {
    const lines = balance.lines.filter((l) => monthKey(l.date) === month);
    if (lines.length === 0) return { month, state: 'none' as const };
    const state: RentStatus = lines.every((l) => l.status === 'paid')
      ? 'paid'
      : lines.some((l) => l.status === 'overdue')
        ? 'overdue'
        : lines.some((l) => l.paid > 0n)
          ? 'part'
          : 'due';
    return { month, state };
  });
}

/** The "This month" card: what is still due and how much of the expected rent is in (0-100). */
export function monthTotals(received: bigint, expected: bigint): { due: bigint; percent: number } {
  const due = expected > received ? expected - received : 0n;
  const percent = expected > 0n ? Math.min(100, Number((received * 100n) / expected)) : 0;
  return { due, percent };
}

/** What one month of the 12-month strip shows under its letter. */
export function stripMark(state: RentStatus | 'none'): 'dash' | 'check' | 'warn' | 'alert' {
  return state === 'none'
    ? 'dash'
    : state === 'paid'
      ? 'check'
      : state === 'part'
        ? 'warn'
        : 'alert';
}

// ───────────────────────────────────────────────── yearly rent increase ──

export interface RaisePrompt {
  /** tenancy + anniversary: what "Not now" is remembered against. */
  readonly key: string;
  readonly tenancyId: string;
  readonly propertyId: string;
  readonly pct: number;
  readonly anniversary: string;
  /** The first rent day on or after the anniversary: where the new rule starts. */
  readonly from: string;
  readonly rule: PersonalRecurring;
  readonly oldAmount: bigint;
  readonly newAmount: bigint;
}

/** The yearly increase waiting on a tenancy, or null. Apply goes through `changeRent(rule, newAmount, from)`. */
export function raisePrompt(
  tn: PersonalTenancy,
  rules: readonly PersonalRecurring[],
  today: string,
): RaisePrompt | null {
  const mine = liveRules(rulesOfTenancy(rules, tn.id));
  const rule = currentRentRule(mine, tn.id, today);
  if (tn.status !== 'active' || !rule || !tn.escalationPct) return null;
  const anniversary = pendingEscalation({
    startDate: tn.startDate,
    endDate: tn.endDate,
    escalationPct: tn.escalationPct,
    raisedFor: mine.flatMap((r) => raiseForOf(r) ?? []),
    today,
  });
  if (!anniversary) return null;
  // Walk from the anchor (nextDate may already be past it) to keep the rent day.
  let from = rule.anchorDate;
  for (let i = 0; from < anniversary && i < 800; i += 1) {
    const n = stepOccurrence(rule, from);
    if (n <= from) break;
    from = n;
  }
  if (from < anniversary || (rule.endDate !== null && from > rule.endDate)) return null;
  return {
    key: `${tn.id}:${anniversary}`,
    tenancyId: tn.id,
    propertyId: tn.propertyId,
    pct: tn.escalationPct,
    anniversary,
    from,
    rule,
    oldAmount: rule.amount,
    newAmount: raisedRent(rule.amount, tn.escalationPct, rule.currency),
  };
}

// ───────────────────────────────────────────────── rental detail hero ──

export type PropertyArtKind = 'shop' | 'house' | 'building' | 'room' | 'land';

/** Which illustration a property type gets on its detail screen. */
export function artKind(type: PropertyType): PropertyArtKind {
  switch (type) {
    case 'shop':
    case 'commercial':
      return 'shop';
    case 'apartment':
      return 'building';
    case 'room':
      return 'room';
    case 'land':
      return 'land';
    default:
      return 'house';
  }
}

/** The wording under the hero amount: the status, with "Due this month" for the plain due case. */
export function heroCaptionKey(
  status: RentStatus | 'vacant',
): 'dueThisMonthCap' | 'statusPaid' | 'statusPart' | 'statusOverdue' | 'statusVacant' {
  return status === 'due'
    ? 'dueThisMonthCap'
    : status === 'paid'
      ? 'statusPaid'
      : status === 'part'
        ? 'statusPart'
        : status === 'overdue'
          ? 'statusOverdue'
          : 'statusVacant';
}

// ───────────────────────────────────────────── tenant history and years ──

export interface TenancySpan {
  readonly start: string;
  /** Null while the tenancy is still running. */
  readonly end: string | null;
}

/**
 * When a tenancy began and ended. `startDate` and `endedOn` are the stored dates (the
 * lease `endDate` is a separate, planned date and is never used here). Old records may
 * lack them: start falls back to the first rent rule or payment, end of a closed
 * tenancy to its last rule end or payment. No migration: all derived on read.
 */
export function tenancySpan(
  tn: PersonalTenancy,
  rules: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
): TenancySpan {
  const mine = rulesOfTenancy(rules, tn.id);
  const paid = paymentsOfTenancy(txns, mine).map((p) => p.date);
  const first =
    [...mine.map((r) => r.anchorDate), ...paid].filter(Boolean).sort(byCodeUnit)[0] ?? '';
  const start = tn.startDate || first;
  if (tn.status === 'active') return { start, end: null };
  const last =
    [...mine.flatMap((r) => (r.endDate ? [r.endDate] : [])), ...paid]
      .sort(byCodeUnit)
      .reverse()[0] ?? start;
  return { start, end: tn.endedOn || last };
}

export type DepositOutcome = 'held' | 'none' | 'returned' | 'kept' | 'part';

export interface TenantRow {
  readonly tenancy: PersonalTenancy;
  readonly start: string;
  readonly end: string | null;
  readonly received: bigint;
  readonly payments: PersonalTxn[];
  readonly deposit: DepositOutcome;
}

/** The current tenant first, then past ones, newest first. */
export function tenantHistory(
  propertyId: string,
  tenancies: readonly PersonalTenancy[],
  recurrings: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
): TenantRow[] {
  return tenancies
    .filter((t) => t.propertyId === propertyId)
    .map((tenancy): TenantRow => {
      const span = tenancySpan(tenancy, recurrings, txns);
      const payments = paymentsOfTenancy(txns, rulesOfTenancy(recurrings, tenancy.id)).sort(
        (a, b) => (a.date < b.date ? 1 : -1),
      );
      const kept = tenancy.depositKept ?? 0n;
      const deposit: DepositOutcome =
        tenancy.status === 'active'
          ? 'held'
          : tenancy.depositHeld === 0n
            ? 'none'
            : kept === 0n
              ? 'returned'
              : kept >= tenancy.depositHeld
                ? 'kept'
                : 'part';
      return {
        tenancy,
        start: span.start,
        end: span.end,
        received: payments.reduce((s, p) => s + p.amount, 0n) + (tenancy.depositKept ?? 0n),
        payments,
        deposit,
      };
    })
    .sort((a, b) =>
      (a.end === null) !== (b.end === null)
        ? a.end === null
          ? -1
          : 1
        : (b.end ?? b.start).localeCompare(a.end ?? a.start),
    );
}

export type TenancyDateError = 'missing' | 'order' | 'future' | 'beforeStart' | 'overlap';

/** Dates of a tenancy being added in the past: from <= to <= today, clear of the others. */
export function checkTenancyDates(input: {
  from: string | null;
  to: string | null;
  today: string;
  others: readonly TenancySpan[];
}): TenancyDateError | null {
  const { from, to, today, others } = input;
  if (!from || !to) return 'missing';
  if (to > today) return 'future';
  if (from > to) return 'order';
  // Touching on one day is a handover, not an overlap.
  return others.some((o) => from < (o.end ?? '9999-12-31') && to > o.start) ? 'overlap' : null;
}

/** A new open-ended tenant starting on `start`: must begin on or after every other tenancy's end. */
export function checkNewTenantStart(
  start: string,
  others: readonly TenancySpan[],
): 'overlap' | null {
  return others.some((o) => start < (o.end ?? '9999-12-31')) ? 'overlap' : null;
}

/** "Tenant left" on a date: never before the tenancy began, never in the future. */
export function checkLeaveDate(
  leave: string,
  start: string,
  today: string,
): 'beforeStart' | 'future' | null {
  return leave > today ? 'future' : start && leave < start ? 'beforeStart' : null;
}

/** Every rent date from `from` to `to` for a rhythm, anchored on `from`. */
export function periodDates(freq: RentFrequency, from: string, to: string): string[] {
  const rule = { ...cadenceFor(freq), secondDay: null, anchorDate: from };
  const out: string[] = [];
  let d = from;
  for (let i = 0; d <= to && i < 600; i += 1) {
    out.push(d);
    const n = stepOccurrence(rule, d);
    if (n <= d) break;
    d = n;
  }
  return out;
}

export interface PastTenancyInput {
  readonly propertyId: string;
  readonly propertyName: string;
  readonly currency: PersonalProperty['currency'];
  readonly name: string;
  readonly rent: bigint;
  readonly frequency: RentFrequency;
  readonly from: string;
  readonly to: string;
  readonly deposit: bigint;
  readonly depositReturned: bigint;
  readonly markReceived: boolean;
}

/**
 * The records for a tenant who already left. The tenancy is closed, and its one rent rule is
 * inactive and ended on `to` with no auto-post: nothing here can remind or post going forward.
 * Payments are only listed when the owner asked for them.
 */
export function pastTenancyPlan(i: PastTenancyInput): {
  tenancy: Omit<PersonalTenancy, 'id'>;
  rule: Omit<PersonalRecurring, 'id' | 'tenancyId'>;
  paymentDates: string[];
} {
  const { returned, kept } = settleDeposit(i.deposit, i.depositReturned);
  return {
    tenancy: {
      propertyId: i.propertyId,
      unit: null,
      tenantName: i.name,
      tenantPhone: null,
      depositHeld: i.deposit,
      rentFrequency: i.frequency,
      startDate: i.from,
      endDate: null,
      escalationPct: null,
      status: 'closed',
      endedOn: i.to,
      depositReturned: returned,
      depositKept: kept,
      note: null,
    },
    rule: {
      txnKind: 'income',
      amount: i.rent,
      currency: i.currency,
      category: 'inc.rent',
      note: `Rent · ${i.propertyName}`,
      ...cadenceFor(i.frequency),
      secondDay: null,
      anchorDate: i.from,
      nextDate: i.from,
      endDate: i.to,
      autoPost: false,
      active: false,
    },
    paymentDates: i.markReceived ? periodDates(i.frequency, i.from, i.to) : [],
  };
}

export interface RentMonthRow {
  readonly month: string;
  readonly tenancyId: string;
  readonly tenant: string;
  readonly expected: bigint;
  readonly received: bigint;
}

export interface PeriodRent {
  readonly expected: bigint;
  readonly received: bigint;
  readonly pending: bigint;
  readonly expenses: bigint;
  readonly net: bigint;
  readonly months: RentMonthRow[];
}

/**
 * One property over `from`..`to` (inclusive dates), across every tenancy it had: rent
 * expected for the dues that fall in it, cash received in it, what is still unpaid on
 * those dues, and the property's own expenses. A tenant change mid-period just adds both.
 */
export function rentPeriod(
  propertyId: string,
  tenancies: readonly PersonalTenancy[],
  recurrings: readonly PersonalRecurring[],
  txns: readonly PersonalTxn[],
  from: string,
  to: string,
): PeriodRent {
  let expected = 0n;
  let received = 0n;
  let pending = 0n;
  const months: RentMonthRow[] = [];
  for (const tn of tenancies) {
    if (tn.propertyId !== propertyId) continue;
    const rules = rulesOfTenancy(recurrings, tn.id);
    const pays = paymentsOfTenancy(txns, rules);
    // Dues run to the end of the period, so the rest of this year counts as expected.
    const lines = rentBalance(rentDues(rules, to), pays, to).lines.filter((l) => l.date >= from);
    for (const l of lines) {
      expected += l.amount;
      pending += l.amount - l.paid;
      const m = monthKey(l.date);
      const row = months.find((r) => r.month === m && r.tenancyId === tn.id);
      if (row)
        months[months.indexOf(row)] = {
          ...row,
          expected: row.expected + l.amount,
          received: row.received + l.paid,
        };
      else
        months.push({
          month: m,
          tenancyId: tn.id,
          tenant: tn.tenantName,
          expected: l.amount,
          received: l.paid,
        });
    }
    for (const p of pays) if (p.date >= from && p.date <= to) received += p.amount;
    // A deposit kept is income in the month the tenancy ended, as "Tenant left" books it.
    const end = tenancySpan(tn, recurrings, txns).end;
    if (end && end >= from && end <= to) received += tn.depositKept ?? 0n;
  }
  const expenses = txns
    .filter(
      (t) => t.kind === 'expense' && t.propertyId === propertyId && t.date >= from && t.date <= to,
    )
    .reduce((s, t) => s + t.amount, 0n);
  months.sort((a, b) => a.month.localeCompare(b.month));
  return { expected, received, pending, expenses, net: received - expenses, months };
}

const csvCell = (v: string): string => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** A minor-unit amount as a plain decimal for a spreadsheet: 125000n in INR -> "1250.00". */
export function plainAmount(amount: bigint, currency: PersonalProperty['currency']): string {
  const scale = minorUnitScale(currency);
  const digits = String(scale).length - 1;
  const neg = amount < 0n;
  const abs = neg ? -amount : amount;
  const whole = abs / scale;
  const frac = digits > 0 ? `.${String(abs % scale).padStart(digits, '0')}` : '';
  return `${neg ? '-' : ''}${whole}${frac}`;
}

/** The year's rent by month and tenant for one property, then its totals, as CSV text. */
export function yearCsv(
  property: PersonalProperty,
  year: number,
  p: PeriodRent,
  labels: {
    month: string;
    tenant: string;
    expected: string;
    received: string;
    pending: string;
    expenses: string;
    net: string;
  },
): string {
  const a = (n: bigint): string => plainAmount(n, property.currency);
  const rows = [
    [labels.month, labels.tenant, labels.expected, labels.received, labels.pending],
    ...p.months.map((r) => [
      r.month,
      r.tenant,
      a(r.expected),
      a(r.received),
      a(r.expected - r.received),
    ]),
    [String(year), property.name, a(p.expected), a(p.received), a(p.pending)],
    [labels.expenses, '', a(p.expenses), '', ''],
    [labels.net, '', a(p.net), '', ''],
  ];
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}

/** All properties of one currency, one row each, then the total, as CSV text. */
export function yearTotalsCsv(
  rows: readonly { name: string; period: PeriodRent }[],
  currency: PersonalProperty['currency'],
  labels: {
    property: string;
    expected: string;
    received: string;
    pending: string;
    expenses: string;
    net: string;
    total: string;
  },
): string {
  const a = (n: bigint): string => plainAmount(n, currency);
  const line = (name: string, p: PeriodRent): string[] => [
    name,
    a(p.expected),
    a(p.received),
    a(p.pending),
    a(p.expenses),
    a(p.net),
  ];
  const sum = (k: keyof Omit<PeriodRent, 'months'>): bigint =>
    rows.reduce((t, r) => t + r.period[k], 0n);
  const total: PeriodRent = {
    expected: sum('expected'),
    received: sum('received'),
    pending: sum('pending'),
    expenses: sum('expenses'),
    net: sum('net'),
    months: [],
  };
  return [
    [
      labels.property,
      labels.expected,
      labels.received,
      labels.pending,
      labels.expenses,
      labels.net,
    ],
    ...rows.map((r) => line(r.name, r.period)),
    line(labels.total, total),
  ]
    .map((r) => r.map(csvCell).join(','))
    .join('\n');
}

/**
 * The one-screen "Add property" tenancy: only rent, cadence, increase, name and phone are asked.
 * It starts today, due on today's day of the month, no deposit, open-ended (all editable later).
 */
export function quickTenant(input: {
  name: string;
  phone: string;
  rent: bigint;
  frequency: RentFrequency;
  escalationPct: number | null;
  today: string;
  fallbackName: string;
}): NonNullable<RentalDraft['tenant']> {
  return {
    name: input.name.trim() || input.fallbackName,
    phone: input.phone,
    rent: input.rent,
    frequency: input.frequency,
    day: Number(input.today.slice(8, 10)),
    deposit: 0n,
    startDate: input.today,
    endDate: null,
    escalationPct: input.escalationPct,
  };
}

/** The rent rule's dates with the due day moved inside the same month (29-31 clamp to short months). */
export function rentDueOn(
  rule: Pick<PersonalRecurring, 'anchorDate' | 'nextDate'>,
  day: number,
): { anchorDate: string; nextDate: string } {
  return {
    anchorDate: dateInMonth(rule.anchorDate.slice(0, 7), day),
    nextDate: dateInMonth(rule.nextDate.slice(0, 7), day),
  };
}

/** The same typed number in another currency's minor units (5,000.00 INR -> 5,000 JPY). */
export function rescaleMinor(amount: bigint, from: CurrencyCode, to: CurrencyCode): bigint {
  return (amount * minorUnitScale(to)) / minorUnitScale(from);
}
