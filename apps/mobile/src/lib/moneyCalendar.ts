/**
 * Coming up: what is due, when, and what the big, not-every-month bills add up to.
 * Pure, so Personal and couple/family homes share it; the data hook builds the sources.
 */

import {
  byCodeUnit,
  addPlanDays,
  minorUnitScale,
  type CurrencyCode,
  stepOccurrence,
  type Cadence,
  type PersonalVehicle,
  type VehicleRenewal,
} from '@waves/core';

export type DueKind = 'bill' | 'loan' | 'renewal' | 'income' | 'rent';

/** One schedule, from a personal rule or a group rule. */
export interface DueSource {
  readonly id: string;
  readonly title: string;
  readonly sub: string;
  readonly kind: DueKind;
  readonly amount: bigint;
  readonly currency: string;
  readonly cadence: Cadence;
  readonly interval: number;
  readonly secondDay: number | null;
  readonly anchorDate: string;
  readonly nextDate: string;
  readonly endDate: string | null;
  readonly autoPay: boolean;
  readonly income: boolean;
  /** The "Set aside for big bills" rule itself: a fund, never a due item. */
  readonly reserved: boolean;
  /** Where tapping the item opens its rule. */
  readonly href: string;
}

export interface DueItem {
  readonly key: string;
  readonly sourceId: string;
  readonly kind: DueKind;
  readonly title: string;
  readonly sub: string;
  readonly date: string;
  readonly amount: bigint;
  readonly currency: string;
  readonly income: boolean;
  readonly autoPay: boolean;
  readonly inDays: number;
  readonly href: string;
  /** Paid for out of the big-bills fund. */
  readonly covered?: boolean;
}

export type DueTag = 'overdue' | 'auto' | 'setAside' | 'renew' | 'inDays';
export type DueFilter = 'all' | 'bills' | 'loans' | 'renewals' | 'income';

/** Category ids are free-form strings; this is the one place they become a kind. */
export function classifyKind(category: string | null, income: boolean, rent: boolean): DueKind {
  if (income) return rent ? 'rent' : 'income';
  const c = (category ?? '').toLowerCase();
  if (c.includes('loan') || c.includes('emi')) return 'loan';
  if (c.includes('insur') || c.includes('renew') || c.includes('vehicle')) return 'renewal';
  return 'bill';
}

/** Whole units from which a one-off cost counts as big; rough, ~100 USD of purchasing power-ish per tier. shortcut: unlisted currencies use 10,000. */
const BIG_ONE_OFF_WHOLE: Record<string, bigint> = {
  USD: 200n,
  EUR: 200n,
  GBP: 150n,
  AUD: 300n,
  CAD: 300n,
  CHF: 200n,
  SGD: 300n,
  AED: 750n,
  SAR: 750n,
  QAR: 750n,
  JPY: 30000n,
};

/** The smallest one-off amount (minor units) that counts as a big bill in this currency. */
export function bigOneOffMin(currency: string): bigint {
  const whole = BIG_ONE_OFF_WHOLE[currency] ?? 10000n;
  return whole * minorUnitScale(currency as CurrencyCode);
}

const DAY = 864e5;
export const daysFrom = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

const CAP = 400;

/** Occurrences from `today` to `to`, plus the one overdue occurrence a rule is sitting on. */
export function expandDue(sources: readonly DueSource[], today: string, to: string): DueItem[] {
  const out: DueItem[] = [];
  for (const s of sources) {
    if (s.reserved || s.nextDate === '') continue;
    let d = s.nextDate;
    let first = true;
    for (let guard = 0; guard < CAP && d <= to; guard += 1) {
      if (s.endDate !== null && d > s.endDate) break;
      if (d >= today || first) {
        out.push({
          key: `${s.id}:${d}`,
          sourceId: s.id,
          kind: s.kind,
          title: s.title,
          sub: s.sub,
          date: d,
          amount: s.amount,
          currency: s.currency,
          income: s.income,
          autoPay: s.autoPay,
          inDays: daysFrom(today, d),
          href: s.href,
        });
      }
      first = false;
      const next = stepOccurrence(s, d);
      if (next <= d) break;
      d = next;
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.key.localeCompare(b.key));
}

/** What is going out in the default currency, and which other currencies are left out. */
export function summarizeDue(items: readonly DueItem[], dc: string) {
  let total = 0n;
  let count = 0;
  const others = new Set<string>();
  for (const i of items) {
    // A renewal with no price is on the calendar but is not a payment yet.
    if (i.income || i.amount <= 0n) continue;
    if (i.currency !== dc) others.add(i.currency);
    else {
      total += i.amount;
      count += 1;
    }
  }
  return { total, count, others: [...others].sort(byCodeUnit) };
}

export function dueTag(item: DueItem): DueTag {
  if (item.inDays < 0 && !item.autoPay) return 'overdue';
  if (item.autoPay) return 'auto';
  if (item.covered) return 'setAside';
  if (item.kind === 'renewal') return 'renew';
  return 'inDays';
}

/** The fund pays the soonest big bills first; a bill it cannot fully cover stays open. */
export function allocateFund(items: readonly DueItem[], fund: bigint): DueItem[] {
  let left = fund;
  return items.map((i) => {
    if (i.income || left < i.amount || i.amount <= 0n) return i;
    left -= i.amount;
    return { ...i, covered: true };
  });
}

const isBigSchedule = (s: DueSource): boolean =>
  s.cadence === 'yearly' || (s.cadence === 'monthly' && s.interval >= 3);

const isOneOff = (s: DueSource): boolean =>
  s.endDate !== null && stepOccurrence(s, s.nextDate) > s.endDate;

export interface BigBillItem {
  readonly sourceId: string;
  readonly title: string;
  readonly sub: string;
  readonly kind: DueKind;
  readonly total: bigint;
  readonly dates: readonly string[];
}

/** The next twelve months of costs that do not come every month, in the default currency. */
export function bigBills(
  sources: readonly DueSource[],
  today: string,
  dc: string,
  oneOffMin: bigint,
) {
  // Twelve calendar months from this one, end exclusive: totals and chart buckets share it.
  const startMonth = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;
  const endMonth = startMonth + 12;
  const endExclusive = `${Math.floor(endMonth / 12)}-${String((endMonth % 12) + 1).padStart(2, '0')}-01`;
  const end = addPlanDays(endExclusive, -1);
  const big = sources.filter(
    (s) =>
      !s.income &&
      s.currency === dc &&
      (isBigSchedule(s) || (isOneOff(s) && s.amount >= oneOffMin)),
  );
  const all = expandDue(big, today, end).filter((i) => i.inDays >= 0);
  const monthTotals: bigint[] = Array.from({ length: 12 }, () => 0n);
  const bySource = new Map<string, { item: BigBillItem; total: bigint }>();
  let total = 0n;
  for (const i of all) {
    const idx = Number(i.date.slice(0, 4)) * 12 + Number(i.date.slice(5, 7)) - 1 - startMonth;
    if (idx >= 0 && idx < 12) monthTotals[idx] = monthTotals[idx]! + i.amount;
    total += i.amount;
    const prev = bySource.get(i.sourceId);
    bySource.set(i.sourceId, {
      total: (prev?.total ?? 0n) + i.amount,
      item: {
        sourceId: i.sourceId,
        title: i.title,
        sub: i.sub,
        kind: i.kind,
        total: 0n,
        dates: [...(prev?.item.dates ?? []), i.date],
      },
    });
  }
  const items = [...bySource.values()]
    .map((v) => ({ ...v.item, total: v.total }))
    .sort((a, b) => (a.total > b.total ? -1 : a.total < b.total ? 1 : 0));
  return {
    items,
    occurrences: all,
    total,
    perMonth: (total + 11n) / 12n,
    monthTotals,
  };
}

/** Mark the items a fund pays for: allocated over the big-bill occurrences only, by date. */
export function applyFund(
  items: readonly DueItem[],
  bigOccurrences: readonly DueItem[],
  fund: bigint,
): DueItem[] {
  const covered = new Set(
    allocateFund(bigOccurrences, fund)
      .filter((i) => i.covered)
      .map((i) => i.key),
  );
  return items.map((i) => (covered.has(i.key) ? { ...i, covered: true } : i));
}

/** On track = what is due in the next 90 days is already covered by the fund. */
export function bigBillsStatus(
  occurrences: readonly DueItem[],
  fund: bigint,
): { onTrack: boolean; ratio: number } {
  const soon = occurrences.filter((i) => i.inDays <= 90).reduce((s, i) => s + i.amount, 0n);
  const total = occurrences.reduce((s, i) => s + i.amount, 0n);
  return {
    onTrack: fund >= soon,
    ratio: total > 0n ? Math.min(1, Number((fund * 1000n) / total) / 1000) : 0,
  };
}

// ─────────────────────────────────────────────────────────────── calendar ──

export interface DayCell {
  readonly day: number;
  readonly date: string;
  readonly kinds: readonly DueKind[];
}

/** A month grid starting on `weekStart` (0 = Sunday, default Monday): null for the leading blanks, a cell per day. */
export function monthGrid(
  month: string,
  items: readonly DueItem[],
  weekStart = 1,
): (DayCell | null)[] {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() - weekStart + 7) % 7;
  const days = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  const cells: (DayCell | null)[] = Array.from({ length: lead }, () => null);
  for (let day = 1; day <= days; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const kinds = [...new Set(items.filter((i) => i.date === date).map((i) => i.kind))];
    cells.push({ day, date, kinds });
  }
  return cells;
}

/** Whole weeks of seven, the last padded with blanks. Rows of flex:1 cells cannot wrap a column the way a % width can. */
export function gridRows<T>(cells: readonly (T | null)[]): (T | null)[][] {
  const rows: (T | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const week = cells.slice(i, i + 7);
    while (week.length < 7) week.push(null);
    rows.push(week);
  }
  return rows;
}

/** The next payment going out (default currency, priced) from `today`: its date, what falls due that day, and how many items. */
export function nextUp(
  items: readonly DueItem[],
  today: string,
  dc: string,
): { date: string; total: bigint; count: number } | null {
  const out = items.filter(
    (i) => !i.income && i.amount > 0n && i.currency === dc && i.date >= today,
  );
  const date = out[0]?.date;
  if (date === undefined) return null;
  const day = out.filter((i) => i.date === date);
  return { date, total: day.reduce((n, i) => n + i.amount, 0n), count: day.length };
}

export function filterItems(items: readonly DueItem[], filter: DueFilter): DueItem[] {
  switch (filter) {
    case 'bills':
      return items.filter((i) => i.kind === 'bill');
    case 'loans':
      return items.filter((i) => i.kind === 'loan');
    case 'renewals':
      return items.filter((i) => i.kind === 'renewal');
    case 'income':
      return items.filter((i) => i.kind === 'income' || i.kind === 'rent');
    default:
      return [...items];
  }
}

/** Money spent on the fund so far: posted entries of its rules, default currency. */
export function fundSoFar(
  txns: readonly { recurringId?: string | null; amount: bigint; currency: string }[],
  fundRuleIds: ReadonlySet<string>,
  dc: string,
): bigint {
  let sum = 0n;
  for (const t of txns)
    if (t.recurringId && fundRuleIds.has(t.recurringId) && t.currency === dc) sum += t.amount;
  return sum;
}

/** The fund rule's marker. An `inv.` category: money moved to your own fund, so Spent, Reports and Budgets skip it. */
export const FUND_CATEGORY = 'inv.bigbills';

/**
 * Vehicle renewals as one-off due items: no price yet (so no part in totals), opening the vehicle.
 * Sold vehicles and renewals more than 60 days past are left out.
 */
export function vehicleSources(
  vehicles: readonly PersonalVehicle[],
  today: string,
  dc: string,
  label: (vehicle: PersonalVehicle, renewal: VehicleRenewal) => string,
): DueSource[] {
  const floor = addPlanDays(today, -60);
  return vehicles
    .filter((v) => v.status === 'active')
    .flatMap((v) =>
      v.renewals
        .filter((r) => r.dueDate >= floor)
        .map((r): DueSource => ({
          id: `${v.id}:${r.id}`,
          title: v.name,
          sub: label(v, r),
          kind: 'renewal',
          amount: 0n,
          currency: v.currency || dc,
          cadence: 'yearly',
          interval: 1,
          secondDay: null,
          anchorDate: r.dueDate,
          nextDate: r.dueDate,
          endDate: r.dueDate,
          autoPay: false,
          income: false,
          reserved: false,
          href: `/vehicles/${v.id}`,
        })),
    );
}

/** A picture for a due item from words in its title (rent → house, power → bolt…); null keeps the kind's icon. */
// shortcut: English keywords only; add locale words when users name bills in other languages.
export function billGlyph(title: string): { icon: string; hue: string } | null {
  const t = title.toLowerCase();
  const rules: [RegExp, string, string][] = [
    [/\brent\b|house|flat|apartment/, 'home-outline', '#0A66C2'],
    [/electric|power|\beb\b/, 'flash-outline', '#E8A100'],
    [/internet|wi-?fi|broadband|fiber|fibre/, 'wifi-outline', '#7C4DCC'],
    [/water/, 'water-outline', '#0891B2'],
    [/phone|mobile|recharge/, 'phone-portrait-outline', '#0A66C2'],
    [/gas\b|lpg|cylinder/, 'flame-outline', '#EA7A1A'],
    [/insurance|policy/, 'shield-checkmark-outline', '#0A66C2'],
    [/school|\bfees?\b|tuition/, 'school-outline', '#7C4DCC'],
    [/\bcar\b|vehicle|bike|\bemi\b/, 'car-outline', '#EA7A1A'],
    [/netflix|spotify|prime|subscription|youtube/, 'play-circle-outline', '#DC2626'],
  ];
  for (const [re, icon, hue] of rules) if (re.test(t)) return { icon, hue };
  return null;
}
