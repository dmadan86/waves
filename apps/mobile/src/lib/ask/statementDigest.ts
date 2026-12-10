/**
 * A bank statement attached to the Ask chat, boiled down on the phone to what a
 * question about it needs: the range, totals in and out, spend by category, the
 * top merchants, the largest rows and month by month. The rows themselves never
 * leave the phone; only this digest is sent with a model question, and it is
 * kept with the chat on this phone.
 *
 * TODO(ask-v2 PART A): `buildStatementDigest` / `StatementDigest` move to
 * packages/core (the server validates the same shape). This is a local copy of
 * that contract so the chat can ship first; switch the import to `@waves/core`
 * once PART A is on main and delete this file.
 *
 * Pure. Amounts are minor-unit strings in the statement's own currency.
 */

import {
  categoriseMerchant,
  normaliseMerchantName,
  parseNarration,
  type StatementRow,
} from '@waves/core';

export interface StatementDigestBucket {
  /** A category key, or 'other' when nothing was recognised. */
  category: string;
  amount: string;
  count: number;
}

export interface StatementDigestMerchant {
  merchant: string;
  amount: string;
  count: number;
}

export interface StatementDigestRow {
  date: string | null;
  amount: string;
  merchant: string;
}

export interface StatementDigestMonth {
  /** YYYY-MM. */
  month: string;
  out: string;
  in: string;
}

export interface StatementDigest {
  /** What the chip shows: the file's name, trimmed. */
  name: string;
  /** YYYY-MM-DD of the first and last dated row; null with no dates. */
  from: string | null;
  to: string | null;
  currency: string;
  count: number;
  totalOut: string;
  totalIn: string;
  /** Debits by category, biggest first, top 12. */
  byCategory: StatementDigestBucket[];
  /** Debits by merchant, biggest first, top 15. */
  topMerchants: StatementDigestMerchant[];
  /** The 10 largest debits. */
  largest: StatementDigestRow[];
  /** Oldest month first, at most 24. */
  monthly: StatementDigestMonth[];
}

export const DIGEST_LIMITS = {
  categories: 12,
  merchants: 15,
  largest: 10,
  months: 24,
  name: 60,
  merchant: 40,
} as const;

/** Above this the digest is not sent (the server caps the whole body). */
export const DIGEST_MAX_BYTES = 16 * 1024;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DIGITS = /^\d{1,18}$/;

/** The merchant as shown: the counterparty the narration names, tidied, digits and handles gone. */
export function digestMerchant(description: string): string {
  const parsed = parseNarration(description);
  const raw = parsed.counterparty ?? description;
  const clean = normaliseMerchantName(raw.replace(/\S+@\S+/g, ' '));
  const out = clean || normaliseMerchantName(description) || '?';
  return out.slice(0, DIGEST_LIMITS.merchant);
}

function top<T extends { amount: bigint }>(map: Map<string, T>, n: number): [string, T][] {
  return [...map]
    .sort((a, b) =>
      b[1].amount > a[1].amount ? 1 : b[1].amount < a[1].amount ? -1 : a[0] < b[0] ? -1 : 1,
    )
    .slice(0, n);
}

/**
 * The digest of a statement's rows. `country` sharpens the category guess
 * (the same vocabulary the statement import uses).
 */
export function buildStatementDigest(
  name: string,
  rows: readonly StatementRow[],
  currency: string,
  country?: string | null,
): StatementDigest {
  let totalOut = 0n;
  let totalIn = 0n;
  let from: string | null = null;
  let to: string | null = null;
  let count = 0;
  const cats = new Map<string, { amount: bigint; count: number }>();
  const merchants = new Map<string, { amount: bigint; count: number }>();
  const months = new Map<string, { out: bigint; in: bigint }>();
  const debits: { date: string | null; amount: bigint; merchant: string }[] = [];

  for (const row of rows) {
    if (!DIGITS.test(row.amount)) continue;
    const amount = BigInt(row.amount);
    if (amount <= 0n) continue;
    count += 1;
    const date = row.date && DAY.test(row.date) ? row.date : null;
    if (date) {
      if (from === null || date < from) from = date;
      if (to === null || date > to) to = date;
    }
    const month = date ? date.slice(0, 7) : null;
    const m = month ? (months.get(month) ?? { out: 0n, in: 0n }) : null;
    if (row.direction === 'credit') {
      totalIn += amount;
      if (m && month) months.set(month, { ...m, in: m.in + amount });
      continue;
    }
    totalOut += amount;
    if (m && month) months.set(month, { ...m, out: m.out + amount });
    const merchant = digestMerchant(row.description);
    const category = categoriseMerchant(row.description, country) ?? 'other';
    const c = cats.get(category) ?? { amount: 0n, count: 0 };
    cats.set(category, { amount: c.amount + amount, count: c.count + 1 });
    const mm = merchants.get(merchant) ?? { amount: 0n, count: 0 };
    merchants.set(merchant, { amount: mm.amount + amount, count: mm.count + 1 });
    debits.push({ date, amount, merchant });
  }

  debits.sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0));
  return {
    name: name.trim().slice(0, DIGEST_LIMITS.name) || 'Statement',
    from,
    to,
    currency,
    count,
    totalOut: totalOut.toString(),
    totalIn: totalIn.toString(),
    byCategory: top(cats, DIGEST_LIMITS.categories).map(([category, v]) => ({
      category,
      amount: v.amount.toString(),
      count: v.count,
    })),
    topMerchants: top(merchants, DIGEST_LIMITS.merchants).map(([merchant, v]) => ({
      merchant,
      amount: v.amount.toString(),
      count: v.count,
    })),
    largest: debits.slice(0, DIGEST_LIMITS.largest).map((d) => ({
      date: d.date,
      amount: d.amount.toString(),
      merchant: d.merchant,
    })),
    monthly: [...months]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .slice(-DIGEST_LIMITS.months)
      .map(([month, v]) => ({ month, out: v.out.toString(), in: v.in.toString() })),
  };
}

const str = (v: unknown, max: number): string | null =>
  typeof v === 'string' && v.length <= max ? v : null;
const minor = (v: unknown): string | null => (typeof v === 'string' && DIGITS.test(v) ? v : null);
const day = (v: unknown): string | null => (typeof v === 'string' && DAY.test(v) ? v : null);

/** A stored digest read back; null when it is not one (an old or damaged chat). */
export function parseStatementDigest(raw: unknown): StatementDigest | null {
  const d = raw as Partial<Record<keyof StatementDigest, unknown>> | null;
  if (!d || typeof d !== 'object') return null;
  const name = str(d.name, DIGEST_LIMITS.name);
  const currency =
    typeof d.currency === 'string' && /^[A-Z]{3}$/.test(d.currency) ? d.currency : null;
  const totalOut = minor(d.totalOut);
  const totalIn = minor(d.totalIn);
  if (!name || !currency || totalOut === null || totalIn === null) return null;
  if (typeof d.count !== 'number' || !Number.isInteger(d.count) || d.count < 0) return null;
  const list = <T>(v: unknown, n: number, f: (x: Record<string, unknown>) => T | null): T[] =>
    (Array.isArray(v) ? v : []).slice(0, n).flatMap((x) => {
      const r = x && typeof x === 'object' ? f(x as Record<string, unknown>) : null;
      return r ? [r] : [];
    });
  const n = (v: unknown): number =>
    typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : 0;
  return {
    name,
    from: day(d.from),
    to: day(d.to),
    currency,
    count: d.count,
    totalOut,
    totalIn,
    byCategory: list(d.byCategory, DIGEST_LIMITS.categories, (x) => {
      const category = str(x.category, 64);
      const amount = minor(x.amount);
      return category && amount ? { category, amount, count: n(x.count) } : null;
    }),
    topMerchants: list(d.topMerchants, DIGEST_LIMITS.merchants, (x) => {
      const merchant = str(x.merchant, DIGEST_LIMITS.merchant);
      const amount = minor(x.amount);
      return merchant && amount ? { merchant, amount, count: n(x.count) } : null;
    }),
    largest: list(d.largest, DIGEST_LIMITS.largest, (x) => {
      const merchant = str(x.merchant, DIGEST_LIMITS.merchant);
      const amount = minor(x.amount);
      return merchant && amount ? { date: day(x.date), amount, merchant } : null;
    }),
    monthly: list(d.monthly, DIGEST_LIMITS.months, (x) => {
      const month = typeof x.month === 'string' && /^\d{4}-\d{2}$/.test(x.month) ? x.month : null;
      const out = minor(x.out);
      const inn = minor(x.in);
      return month && out && inn ? { month, out, in: inn } : null;
    }),
  };
}

/** The digest as it may be sent: null when it would not fit. */
export function sendableDigest(digest: StatementDigest | null | undefined): StatementDigest | null {
  if (!digest) return null;
  return JSON.stringify(digest).length <= DIGEST_MAX_BYTES ? digest : null;
}
