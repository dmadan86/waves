/**
 * Money math for the free calculators. Everything is integer minor units
 * (cents, paise, fils); a decimal string is parsed digit by digit, never through
 * a float, so totals add up exactly. No imports, so a plain node test can load it.
 *
 * Leftover minor units are handed out deterministically: in the order of the
 * list, one unit each (or, for weighted splits, to the largest fractional
 * remainder first, ties by list order). Same input, same answer, every time.
 */

/**
 * Browsers drop the decimals of these currencies because the coins are rarely used. ISO 4217
 * (and the app: packages/core/src/money/currency.ts) keeps them, and so do bills and exports.
 */
const ISO_DIGITS: Record<string, number> = {
  IQD: 3,
  ...Object.fromEntries(
    'AFN ALL COP HUF IDR IRR KPW LAK LBP MGA MMK PKR SLL SOS SYP YER'
      .split(' ')
      .map((code) => [code, 2]),
  ),
};

/** Digits after the decimal point for a currency code (JPY 0, USD 2, KWD 3). Unknown codes get 2. */
export function currencyDigits(code: string): number {
  if (code in ISO_DIGITS) return ISO_DIGITS[code];
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits as number;
  } catch {
    return 2;
  }
}

/** "12.5" with 2 digits -> 1250. Null for anything that is not a plain non-negative amount. */
export function parseMinor(text: string, digits = 2): number | null {
  const s = text.trim().replace(/,/g, '');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!m || (m[1] === '' && !m[2])) return null;
  const frac = m[2] ?? '';
  if (frac.length > digits && /[1-9]/.test(frac.slice(digits))) return null; // would lose precision
  const n = Number(`${m[1] || '0'}${frac.slice(0, digits).padEnd(digits, '0')}`);
  return Number.isSafeInteger(n) ? n : null;
}

/** Sum of typed amounts. Blanks count as nothing; null if any other entry is not an amount. */
export function sumMinor(texts: string[], digits = 2): number | null {
  let sum = 0;
  for (const text of texts) {
    if (!text.trim()) continue;
    const n = parseMinor(text, digits);
    if (n === null) return null;
    sum += n;
  }
  return Number.isSafeInteger(sum) ? sum : null;
}

/** 1250 with 2 digits -> "12.50". */
export function formatMinor(minor: number, digits = 2): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  if (digits === 0) return `${sign}${abs}`;
  const p = 10 ** digits;
  return `${sign}${Math.floor(abs / p)}.${String(abs % p).padStart(digits, '0')}`;
}

/** Equal split: everyone gets the floor, the first `total % n` people get one extra unit. */
export function splitEqual(total: number, n: number, offset = 0): number[] {
  if (n <= 0) return [];
  const base = Math.floor(total / n);
  const extra = total - base * n;
  return Array.from({ length: n }, (_, i) => base + ((i - offset + n) % n < extra ? 1 : 0));
}

/**
 * Split by integer weights (shares, room sizes, basis points). Floor each exact share, then
 * give the leftover units to the largest fractional remainders, ties by list order.
 */
export function splitWeighted(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum <= 0) return weights.map(() => 0);
  const T = BigInt(total);
  const S = BigInt(sum);
  const exact = weights.map((w) => {
    const num = T * BigInt(w);
    return { floor: Number(num / S), rem: num % S };
  });
  const out = exact.map((e) => e.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, rem: e.rem }))
    .filter((e) => weights[e.i] > 0)
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) out[order[k].i] += 1;
  return out;
}

/** Everyone's exact amount: returns the shares and how far they are from the total (0 means they match). */
export function splitExact(total: number, amounts: number[]): { shares: number[]; diff: number } {
  return { shares: amounts, diff: total - amounts.reduce((a, b) => a + b, 0) };
}

/** Percent text ("33.33") -> basis points (3333). Two decimals at most. */
export function parsePercent(text: string): number | null {
  return parseMinor(text, 2);
}

/** Percentages as basis points (10000 = 100%). Null unless they sum to exactly 100%. */
export function splitPercent(total: number, basisPoints: number[]): number[] | null {
  return basisPoints.reduce((a, b) => a + b, 0) === 10000
    ? splitWeighted(total, basisPoints)
    : null;
}

/** Item-wise: each item is split equally among the people who shared it; leftover rotates by item. */
export function splitItems(n: number, items: { amount: number; people: number[] }[]): number[] {
  const out = Array<number>(n).fill(0);
  items.forEach((item, k) => {
    const people = item.people.filter((p) => p >= 0 && p < n);
    splitEqual(item.amount, people.length, k).forEach((v, j) => (out[people[j]] += v));
  });
  return out;
}

/** amount x basisPoints / 10000, rounded half up. */
export function percentOf(amount: number, basisPoints: number): number {
  return Number((BigInt(amount) * BigInt(basisPoints) + 5000n) / 10000n);
}

/** Tax and tip on a bill. The tip is on the pre-tax subtotal unless `tipOnTotal`. */
export function restaurantTotals(opts: {
  subtotal: number;
  taxBp: number;
  tipBp: number;
  tipOnTotal?: boolean;
  /** A tax amount printed on the receipt; wins over `taxBp`. */
  taxMinor?: number;
}) {
  const tax = opts.taxMinor ?? percentOf(opts.subtotal, opts.taxBp);
  const tip = percentOf(opts.tipOnTotal ? opts.subtotal + tax : opts.subtotal, opts.tipBp);
  return { tax, tip, total: opts.subtotal + tax + tip };
}

/** Tax and tip follow each person's own food; the leftover unit goes to the largest remainder. */
export function restaurantSplitByFood(foods: number[], extras: number): number[] {
  const share = splitWeighted(extras, foods);
  return foods.map((f, i) => f + share[i]);
}

export interface TripExpense {
  paidBy: number;
  amount: number;
  /** Indexes of the people who share it. */
  among: number[];
}

/** Net position per person in minor units: paid minus owed. Positive means they are owed money. Sums to 0. */
export function tripNet(n: number, expenses: TripExpense[]): number[] {
  const net = Array<number>(n).fill(0);
  expenses.forEach((e, k) => {
    const among = e.among.filter((p) => p >= 0 && p < n);
    if (!among.length || e.paidBy < 0 || e.paidBy >= n) return;
    net[e.paidBy] += e.amount;
    splitEqual(e.amount, among.length, k).forEach((v, j) => (net[among[j]] -= v));
  });
  return net;
}

export interface Payment {
  from: number;
  to: number;
  amount: number;
}

/**
 * Greedy matching: the person who owes most pays the person owed most, repeat. It settles
 * everyone with at most n-1 payments and keeps the list short, but is not guaranteed minimal.
 * Same rule as the settle-up in packages/core (ties by list order).
 */
export function settle(net: number[]): Payment[] {
  const debtors = net.map((v, i) => ({ i, v: -v })).filter((d) => d.v > 0);
  const creditors = net.map((v, i) => ({ i, v })).filter((c) => c.v > 0);
  const byAmount = (a: { i: number; v: number }, b: { i: number; v: number }) =>
    b.v - a.v || a.i - b.i;
  const out: Payment[] = [];
  while (debtors.length && creditors.length) {
    debtors.sort(byAmount);
    creditors.sort(byAmount);
    const d = debtors[0];
    const c = creditors[0];
    const amount = Math.min(d.v, c.v);
    out.push({ from: d.i, to: c.i, amount });
    d.v -= amount;
    c.v -= amount;
    if (d.v === 0) debtors.shift();
    if (c.v === 0) creditors.shift();
  }
  return out;
}
