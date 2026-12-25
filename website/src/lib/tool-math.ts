/* Pure maths for the /tools pages. Money is whole minor units (cents, paise, fils). */

import { splitEqual, splitWeighted } from './split-math.ts';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

/* ---------------------------------------------------------------- family trip */

export interface Family {
  adults: number;
  kids: number;
  /** What this family has already paid. */
  paid: number;
}

/** Each family's share of everything paid: an adult counts 100%, a child `kidPercent`. */
export function familyTrip(families: Family[], kidPercent: number) {
  const total = sum(families.map((f) => f.paid));
  const weights = families.map((f) =>
    // Hundredths of a percent, because splitWeighted needs whole weights.
    Math.round(f.adults * 10000 + f.kids * kidPercent * 100),
  );
  if (sum(weights) <= 0) return null;
  const shares = splitWeighted(total, weights);
  return { total, shares, net: families.map((f, i) => f.paid - shares[i]) };
}

/* ------------------------------------- a fixed part shared equally, the rest by use */

/** Airbnb fees and power standing charges: `fixed` is split equally, the rest by weight. Null if nobody has a weight. */
export function splitFixedAndUsage(
  total: number,
  fixed: number,
  weights: number[],
): number[] | null {
  if (fixed > total || sum(weights) <= 0) return null;
  const base = splitEqual(fixed, weights.length);
  const used = splitWeighted(total - fixed, weights);
  return base.map((b, i) => b + used[i]);
}

/* ----------------------------------------------------------------------- fuel */

export const KM_PER_MILE = 1.609344;
export const LITRES_PER_GALLON = { us: 3.785411784, uk: 4.54609 } as const;

export type Economy = 'l100km' | 'kml' | 'mpgus' | 'mpguk';
export type FuelUnit = 'litre' | 'usgal' | 'ukgal';

/** Litres burned over a distance. Null when the economy is zero. */
export function litresUsed(km: number, economy: number, unit: Economy): number | null {
  if (economy <= 0) return null;
  if (unit === 'l100km') return (km * economy) / 100;
  if (unit === 'kml') return km / economy;
  const gallon = unit === 'mpgus' ? LITRES_PER_GALLON.us : LITRES_PER_GALLON.uk;
  return (km / KM_PER_MILE / economy) * gallon;
}

/** Fuel cost in minor units, rounded once at the end. `price` is minor units per `per`. */
export function fuelCost(litres: number, price: number, per: FuelUnit): number {
  const size = per === 'litre' ? 1 : per === 'usgal' ? LITRES_PER_GALLON.us : LITRES_PER_GALLON.uk;
  return Math.round((litres / size) * price);
}

/* --------------------------------------------------------------------- couple */

/** What person 0 is owed (positive) or owes (negative) when they should carry `weights[0]` of the costs. */
export function coupleNet(paid: [number, number], weights: [number, number]): number | null {
  if (weights[0] + weights[1] <= 0) return null;
  return paid[0] - splitWeighted(paid[0] + paid[1], weights)[0];
}

/* ---------------------------------------------------------------------- debts */

export interface Debt {
  from: number;
  to: number;
  amount: number;
}

/** Net position per person from a list of "A owes B". Positive means they are owed. Sums to 0. */
export function debtNet(n: number, debts: Debt[]): number[] {
  const net = Array<number>(n).fill(0);
  for (const d of debts) {
    if (d.from === d.to || d.from >= n || d.to >= n) continue;
    net[d.from] -= d.amount;
    net[d.to] += d.amount;
  }
  return net;
}

/* ------------------------------------------------------------------- currency */

/** Units of `to` per one `from`, given rates that share a base. Null when either is missing. */
export function crossRate(rates: Record<string, number>, from: string, to: string): number | null {
  const a = rates[from];
  const b = rates[to];
  return a > 0 && b > 0 ? b / a : null;
}

/** Convert minor units between currencies with different decimals, adding a fee in basis points. */
export function convertMinor(
  minor: number,
  rate: number,
  fromDigits: number,
  toDigits: number,
  feeBp = 0,
): number {
  return Math.round(minor * rate * 10 ** (toDigits - fromDigits) * (1 + feeBp / 10000));
}

/* -------------------------------------------------------------- travel budget */

export function travelBudget(o: {
  travellers: number;
  days: number;
  nights: number;
  /** Per person: flights, trains, visas. */
  getting: number;
  /** Per night, for the whole group. */
  stay: number;
  /** Per person per day. */
  food: number;
  local: number;
  fun: number;
  bufferBp: number;
}) {
  const rows = {
    getting: o.getting * o.travellers,
    stay: o.stay * o.nights,
    food: o.food * o.travellers * o.days,
    local: o.local * o.travellers * o.days,
    fun: o.fun * o.travellers * o.days,
  };
  const subtotal = sum(Object.values(rows));
  const buffer = Math.round((subtotal * o.bufferBp) / 10000);
  const total = subtotal + buffer;
  // Round up, so that everyone saving the per-person figure covers the trip.
  return { ...rows, buffer, total, perPerson: Math.ceil(total / o.travellers) };
}

/* --------------------------------------------------------------- trip wrapped */

export interface WrappedExpense {
  what: string;
  kind: string;
  amount: number;
  paidBy: number;
}

/** The headline facts of a trip. Null when there is nothing to recap. Ties go to the first listed. */
export function tripWrapped(n: number, expenses: WrappedExpense[]) {
  const list = expenses.filter((e) => e.amount > 0 && e.paidBy < n);
  if (!list.length) return null;
  const paid = Array<number>(n).fill(0);
  const times = Array<number>(n).fill(0);
  const kinds = new Map<string, number>();
  for (const e of list) {
    paid[e.paidBy] += e.amount;
    times[e.paidBy] += 1;
    kinds.set(e.kind, (kinds.get(e.kind) ?? 0) + e.amount);
  }
  const top = (a: number[]) => a.indexOf(Math.max(...a));
  const total = sum(paid);
  return {
    total,
    count: list.length,
    perPerson: Math.round(total / n),
    biggest: list.reduce((a, b) => (b.amount > a.amount ? b : a), list[0]),
    topPayer: top(paid),
    topPaid: Math.max(...paid),
    mostOften: top(times),
    mostTimes: Math.max(...times),
    topKind: [...kinds].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0]),
  };
}
