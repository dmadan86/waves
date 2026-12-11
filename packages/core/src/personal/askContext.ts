/**
 * Ask Waves v2: what the model may know besides the spending digest.
 *
 * Two pure builders and the checks that go with them:
 *
 *  - `buildRecordsDigest`: a bounded summary of the person's own personal records
 *    (vehicles and their renewals, licences, loans, recurring charges, budgets,
 *    important dates, investments, properties, kids) plus a summary of their groups.
 *  - `buildStatementDigest`: a bounded summary of one bank statement the phone parsed,
 *    sent as the chat's attachment. `parseStatementDigest` is the strict server-side
 *    reader for it.
 *
 * Every list is capped, every string trimmed. Notes, phone numbers, emails, addresses,
 * licence numbers and the person's free text never go in; a policy number is cut to its
 * last four characters. Money is a decimal string of minor units, like the spending
 * digest. Dates are 'YYYY-MM-DD' on the UTC calendar.
 *
 * `cleanAskLinks` keeps only the "Go" links the app knows how to open, with ids taken
 * from the context, and `recordsGrounding` / `statementGrounding` list the numbers and
 * dates an answer may quote (see `answerAmountsAreGrounded`).
 */

import { digestMerchant, type GroundingExtra } from './digest';
import { dayDelta } from './compute';
import {
  decodeBudget,
  decodeDate,
  decodeInvestment,
  decodeLicence,
  decodeLoan,
  decodeProperty,
  decodeRecurring,
  decodeVehicle,
  type PersonalTxn,
} from './types';

// ───────────────────────────────────────────────────────────────── limits ──

export const ASK_RECORD_CAPS = {
  vehicles: 10,
  renewalsPerVehicle: 8,
  licences: 10,
  loans: 15,
  recurring: 25,
  budgets: 20,
  dates: 25,
  investments: 15,
  properties: 10,
  kids: 6,
  itemsPerKid: 10,
  termsPerItem: 8,
  groups: 20,
} as const;
export const ASK_TEXT_MAX = 40;
/** How much of a raw string is ever looked at; record text is short, this only stops abuse. */
const ASK_TEXT_SCAN_MAX = 512;

const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;
const isDay = (v: unknown): v is string => typeof v === 'string' && YMD.test(v);
/** A real calendar day ('2026-02-30' is not). */
const isRealDay = (v: unknown): v is string => {
  if (!isDay(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};

/** Trimmed, collapsed, capped; anything that looks like contact data is dropped. */
export function askText(v: unknown, max: number = ASK_TEXT_MAX): string | null {
  if (typeof v !== 'string') return null;
  // Bounded before any regex runs, and emails/links dropped per whitespace token rather
  // than with `\S+@\S+`, which backtracks quadratically on a long run with no '@'.
  const tokens = v
    .slice(0, ASK_TEXT_SCAN_MAX)
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !t.includes('@') && !/^(https?:|www\.)/i.test(t));
  const s = tokens
    .join(' ')
    .replace(/\+?\d[\d -]{7,}\d/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
  return s ? s.slice(0, max) : null;
}

const last4 = (v: string | null): string | null => {
  const s = (v ?? '').replace(/[^0-9A-Za-z]/g, '');
  return s.length === 0 ? null : s.length <= 4 ? s : s.slice(-4);
};

const minorOf = (v: unknown): string | null => {
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'number' && Number.isSafeInteger(v)) return String(v);
  if (typeof v === 'string' && /^-?\d{1,18}$/.test(v.trim())) return BigInt(v.trim()).toString();
  return null;
};

const byDate =
  <T>(key: (t: T) => string | null) =>
  (a: T, b: T): number => {
    const x = key(a) ?? '9999-99-99';
    const y = key(b) ?? '9999-99-99';
    return x < y ? -1 : x > y ? 1 : 0;
  };

// ───────────────────────────────────────────────────────────────── records ──

export interface AskRecordInput {
  readonly id: string;
  readonly kind: string;
  readonly data: Record<string, unknown>;
}

export interface AskGroupInput {
  readonly id: string;
  readonly name: string | null;
  readonly currency: string;
  /** Your share of the group's spending in the asked range, minor units; null when unknown. */
  readonly shareMinor: string | null;
  /** Your balance per currency: positive, others owe you; negative, you owe. */
  readonly balances: readonly { readonly currency: string; readonly balanceMinor: string }[];
}

export interface RecordsDigestOptions {
  /** 'YYYY-MM-DD', the day the question is asked. */
  readonly today: string;
  /** Ledger entries already read, to work out what is left on a loan. */
  readonly txns?: readonly PersonalTxn[];
  /** The earliest date `txns` covers. A loan started before it has no computable outstanding. */
  readonly txnsFrom?: string;
}

export interface AskVehicle {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  /** The last four characters of the number plate. */
  readonly registrationLast4: string | null;
  readonly currency: string;
  readonly renewals: readonly {
    readonly kind: string;
    readonly label: string | null;
    readonly dueDate: string;
    readonly provider: string | null;
    readonly amountMinor: string | null;
    readonly policyLast4: string | null;
  }[];
}

export interface RecordsDigest {
  readonly today: string;
  readonly vehicles: readonly AskVehicle[];
  readonly licences: readonly {
    readonly id: string;
    readonly licenceClass: string | null;
    readonly expiry: string | null;
  }[];
  readonly loans: readonly {
    readonly id: string;
    readonly direction: 'borrowed' | 'lent';
    readonly counterpart: string | null;
    readonly principalMinor: string;
    /** null when the ledger read does not reach back to the loan's start. */
    readonly outstandingMinor: string | null;
    readonly currency: string;
    readonly startDate: string | null;
  }[];
  readonly recurring: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly category: string | null;
    readonly kind: 'expense' | 'income';
    readonly amountMinor: string;
    readonly currency: string;
    readonly cadence: string;
    readonly every: number;
    readonly nextDate: string | null;
  }[];
  readonly budgets: readonly {
    readonly category: string | null;
    readonly limitMinor: string;
    readonly currency: string;
  }[];
  readonly dates: readonly {
    readonly id: string;
    readonly label: string;
    readonly name: string | null;
    /** The next time it falls, on or after `today`. */
    readonly nextDate: string;
  }[];
  readonly investments: readonly {
    readonly id: string;
    readonly type: string;
    readonly name: string | null;
    readonly investedMinor: string;
    readonly valueMinor: string | null;
    readonly currency: string;
    readonly maturityDate: string | null;
  }[];
  readonly properties: readonly {
    readonly id: string;
    readonly type: string;
    readonly name: string | null;
    readonly maintenanceMinor: string | null;
    readonly currency: string;
  }[];
  readonly kids: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly currency: string;
    readonly items: readonly {
      readonly name: string | null;
      readonly terms: readonly {
        readonly name: string | null;
        readonly dueDate: string;
        readonly amountMinor: string | null;
        readonly paid: boolean;
      }[];
      readonly saving: {
        readonly targetMinor: string;
        readonly dueDate: string;
        readonly savedMinor: string;
      } | null;
    }[];
  }[];
  readonly groups: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly currency: string;
    readonly yourShareMinor: string | null;
    readonly balances: readonly { readonly currency: string; readonly balanceMinor: string }[];
  }[];
  /** How many of each kind were left out by the caps. */
  readonly omitted: Readonly<Record<string, number>>;
}

function nextAnnual(today: string, month: number, day: number): string {
  const m = YMD.exec(today);
  const y = m ? Number(m[1]) : 1970;
  const at = (year: number): string => {
    // 29 Feb in a non-leap year falls on 28 Feb.
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, last)).padStart(2, '0')}`;
  };
  const thisYear = at(y);
  return thisYear >= today ? thisYear : at(y + 1);
}

const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

/** A `child` record read defensively: the Kids codec may not be in this build. */
function readKid(id: string, data: Record<string, unknown>, today: string) {
  const items = Array.isArray(data.items) ? data.items : [];
  const out = [];
  for (const rawItem of items) {
    const item = obj(rawItem);
    if (!item) continue;
    const terms = (Array.isArray(item.terms) ? item.terms : [])
      .map(obj)
      .filter((t): t is Record<string, unknown> => t !== null && isDay(t.dueDate))
      .map((t) => ({
        name: askText(t.name),
        dueDate: t.dueDate as string,
        amountMinor: minorOf(t.amount),
        paid: isDay(t.paidOn),
      }))
      // Unpaid and upcoming first, then the rest by date.
      .sort((a, b) => {
        const ua = !a.paid && a.dueDate >= today ? 0 : !a.paid ? 1 : 2;
        const ub = !b.paid && b.dueDate >= today ? 0 : !b.paid ? 1 : 2;
        return ua - ub || byDate<{ dueDate: string }>((x) => x.dueDate)(a, b);
      })
      .slice(0, ASK_RECORD_CAPS.termsPerItem);
    const plan = obj(item.plan);
    let saving: RecordsDigest['kids'][number]['items'][number]['saving'] = null;
    const target = plan ? minorOf(plan.target) : null;
    if (plan && target && isDay(plan.dueDate)) {
      let saved = 0n;
      for (const s of Array.isArray(plan.setAside) ? plan.setAside : []) {
        const amount = minorOf(obj(s)?.amount);
        if (amount && !amount.startsWith('-')) saved += BigInt(amount);
      }
      saving = { targetMinor: target, dueDate: plan.dueDate, savedMinor: saved.toString() };
    }
    // The Kids codec keeps a nameless item when it has a preset (the app names it from the preset).
    const preset = typeof item.preset === 'string' ? item.preset.replace(/_/g, ' ') : null;
    out.push({ name: askText(item.name) ?? askText(preset), terms, saving });
    if (out.length >= ASK_RECORD_CAPS.itemsPerKid) break;
  }
  return {
    id,
    name: askText(data.name),
    currency: typeof data.currency === 'string' ? data.currency.slice(0, 3) : '',
    items: out,
  };
}

/**
 * The records digest. Unknown kinds are ignored; closed or sold things are left out
 * (they are not what someone asks "when is it due" about).
 */
export function buildRecordsDigest(
  records: readonly AskRecordInput[],
  groups: readonly AskGroupInput[],
  options: RecordsDigestOptions,
): RecordsDigest {
  const { today } = options;
  const omitted: Record<string, number> = {};
  const cap = <T>(kind: string, list: T[], max: number): T[] => {
    if (list.length > max) omitted[kind] = list.length - max;
    return list.slice(0, max);
  };

  const vehicles: AskVehicle[] = [];
  const licences: RecordsDigest['licences'][number][] = [];
  const loans: RecordsDigest['loans'][number][] = [];
  const recurring: RecordsDigest['recurring'][number][] = [];
  const budgets: RecordsDigest['budgets'][number][] = [];
  const dates: RecordsDigest['dates'][number][] = [];
  const investments: RecordsDigest['investments'][number][] = [];
  const properties: RecordsDigest['properties'][number][] = [];
  const kids: RecordsDigest['kids'][number][] = [];

  const paidOnLoan = new Map<string, bigint>();
  for (const t of options.txns ?? []) {
    if (t.loanId) paidOnLoan.set(t.loanId, (paidOnLoan.get(t.loanId) ?? 0n) + t.amount);
  }

  for (const r of records) {
    const data = r.data && typeof r.data === 'object' ? r.data : {};
    switch (r.kind) {
      case 'vehicle': {
        const v = decodeVehicle(r.id, data);
        if (v.status !== 'active') break;
        const renewals = [...v.renewals]
          .sort((a, b) => {
            // Upcoming first (soonest), then overdue (most recent).
            const fa = a.dueDate >= today ? 0 : 1;
            const fb = b.dueDate >= today ? 0 : 1;
            if (fa !== fb) return fa - fb;
            return fa === 0
              ? byDate<{ dueDate: string }>((x) => x.dueDate)(a, b)
              : byDate<{ dueDate: string }>((x) => x.dueDate)(b, a);
          })
          .slice(0, ASK_RECORD_CAPS.renewalsPerVehicle)
          .map((x) => ({
            kind: x.kind,
            label: askText(x.label),
            dueDate: x.dueDate,
            provider: askText(x.provider),
            amountMinor: x.amount === null ? null : String(x.amount),
            policyLast4: last4(x.policyNumber),
          }));
        vehicles.push({
          id: r.id,
          name: askText(v.name) ?? v.type,
          type: v.type,
          // Last four characters of the plate only, like a policy number.
          registrationLast4: last4(v.registration),
          currency: v.currency,
          renewals,
        });
        break;
      }
      case 'licence': {
        const l = decodeLicence(r.id, data);
        licences.push({
          id: r.id,
          licenceClass: askText(l.licenceClass),
          expiry: l.expiry && isDay(l.expiry) ? l.expiry : null,
        });
        break;
      }
      case 'loan': {
        const l = decodeLoan(r.id, data);
        if (l.status !== 'active') break;
        const start = isDay(l.startDate) ? l.startDate : null;
        const computable =
          options.txns !== undefined &&
          options.txnsFrom !== undefined &&
          start !== null &&
          start >= options.txnsFrom;
        loans.push({
          id: r.id,
          direction: l.direction,
          // A first name is enough to tell loans apart.
          counterpart: askText(l.counterpart)?.split(' ')[0] ?? null,
          principalMinor: l.principal.toString(),
          outstandingMinor: computable
            ? (l.principal - (paidOnLoan.get(r.id) ?? 0n)).toString()
            : null,
          currency: l.currency,
          startDate: start,
        });
        break;
      }
      case 'recurring': {
        const x = decodeRecurring(r.id, data);
        if (!x.active || (x.endDate && x.endDate < today)) break;
        recurring.push({
          id: r.id,
          // A merchant-like name, never the note as written.
          name: digestMerchant(x.note),
          category: askText(x.category),
          kind: x.txnKind,
          amountMinor: x.amount.toString(),
          currency: x.currency,
          cadence: x.cadence,
          every: x.interval,
          nextDate: isDay(x.nextDate) ? x.nextDate : null,
        });
        break;
      }
      case 'budget': {
        const b = decodeBudget(r.id, data);
        budgets.push({
          category: askText(b.category),
          limitMinor: b.limit.toString(),
          currency: b.currency,
        });
        break;
      }
      case 'date': {
        const d = decodeDate(r.id, data);
        dates.push({
          id: r.id,
          label: d.label,
          name: askText(d.name),
          nextDate: nextAnnual(today, d.month, d.day),
        });
        break;
      }
      case 'investment': {
        const i = decodeInvestment(r.id, data);
        if (i.status !== 'active') break;
        investments.push({
          id: r.id,
          type: i.type,
          name: askText(i.name),
          investedMinor: i.openingInvested.toString(),
          valueMinor: i.currentValue === null ? null : i.currentValue.toString(),
          currency: i.currency,
          maturityDate: i.maturityDate && isDay(i.maturityDate) ? i.maturityDate : null,
        });
        break;
      }
      case 'property': {
        const p = decodeProperty(r.id, data);
        if (p.status !== 'active') break;
        properties.push({
          id: r.id,
          type: p.type,
          name: askText(p.name),
          maintenanceMinor: p.maintenance == null ? null : p.maintenance.toString(),
          currency: p.currency,
        });
        break;
      }
      case 'child':
        kids.push(readKid(r.id, data, today));
        break;
      default:
        break;
    }
  }

  const soonest = (d: string | null): number =>
    d === null ? Number.MAX_SAFE_INTEGER : Math.abs(dayDelta(today, d));
  vehicles.sort(
    (a, b) =>
      soonest(a.renewals[0]?.dueDate ?? null) - soonest(b.renewals[0]?.dueDate ?? null) ||
      a.name.localeCompare(b.name),
  );
  licences.sort(byDate((l) => l.expiry));
  loans.sort((a, b) =>
    BigInt(b.principalMinor) > BigInt(a.principalMinor)
      ? 1
      : BigInt(b.principalMinor) < BigInt(a.principalMinor)
        ? -1
        : 0,
  );
  recurring.sort(byDate((x) => x.nextDate));
  dates.sort(byDate((x) => x.nextDate));
  budgets.sort((a, b) => (a.category ?? '').localeCompare(b.category ?? ''));

  return {
    today,
    vehicles: cap('vehicles', vehicles, ASK_RECORD_CAPS.vehicles),
    licences: cap('licences', licences, ASK_RECORD_CAPS.licences),
    loans: cap('loans', loans, ASK_RECORD_CAPS.loans),
    recurring: cap('recurring', recurring, ASK_RECORD_CAPS.recurring),
    budgets: cap('budgets', budgets, ASK_RECORD_CAPS.budgets),
    dates: cap('dates', dates, ASK_RECORD_CAPS.dates),
    investments: cap('investments', investments, ASK_RECORD_CAPS.investments),
    properties: cap('properties', properties, ASK_RECORD_CAPS.properties),
    kids: cap('kids', kids, ASK_RECORD_CAPS.kids),
    groups: cap(
      'groups',
      groups.map((g) => ({
        id: g.id,
        name: askText(g.name),
        currency: g.currency,
        yourShareMinor: g.shareMinor,
        balances: g.balances
          .slice(0, 5)
          .map((b) => ({ currency: b.currency, balanceMinor: b.balanceMinor })),
      })),
      ASK_RECORD_CAPS.groups,
    ),
    omitted,
  };
}

/** True when the records digest holds nothing at all. */
export function recordsDigestIsEmpty(d: RecordsDigest): boolean {
  return (
    d.vehicles.length +
      d.licences.length +
      d.loans.length +
      d.recurring.length +
      d.budgets.length +
      d.dates.length +
      d.investments.length +
      d.properties.length +
      d.kids.length +
      d.groups.length ===
    0
  );
}

/** The numbers and dates in a records digest an answer may quote. */
export function recordsGrounding(d: RecordsDigest): Required<GroundingExtra> {
  const amounts: { minor: string; currency: string }[] = [];
  const dates: string[] = [d.today];
  const numbers: string[] = [];
  const amt = (minor: string | null, currency: string): void => {
    if (minor !== null && currency) amounts.push({ minor, currency });
  };
  for (const v of d.vehicles) {
    for (const r of v.renewals) {
      amt(r.amountMinor, v.currency);
      dates.push(r.dueDate);
    }
  }
  for (const l of d.licences) if (l.expiry) dates.push(l.expiry);
  for (const l of d.loans) {
    amt(l.principalMinor, l.currency);
    amt(l.outstandingMinor, l.currency);
    if (l.principalMinor && l.outstandingMinor) {
      amt((BigInt(l.principalMinor) - BigInt(l.outstandingMinor)).toString(), l.currency);
    }
    if (l.startDate) dates.push(l.startDate);
  }
  const recurringByCurrency = new Map<string, bigint>();
  for (const r of d.recurring) {
    amt(r.amountMinor, r.currency);
    if (r.nextDate) dates.push(r.nextDate);
    numbers.push(String(r.every));
    if (r.kind === 'expense' && r.cadence === 'monthly' && r.every === 1) {
      recurringByCurrency.set(
        r.currency,
        (recurringByCurrency.get(r.currency) ?? 0n) + BigInt(r.amountMinor),
      );
    }
  }
  for (const [currency, total] of recurringByCurrency) amt(total.toString(), currency);
  for (const b of d.budgets) amt(b.limitMinor, b.currency);
  for (const x of d.dates) dates.push(x.nextDate);
  for (const i of d.investments) {
    amt(i.investedMinor, i.currency);
    amt(i.valueMinor, i.currency);
    if (i.valueMinor !== null)
      amt((BigInt(i.valueMinor) - BigInt(i.investedMinor)).toString(), i.currency);
    if (i.maturityDate) dates.push(i.maturityDate);
  }
  for (const p of d.properties) amt(p.maintenanceMinor, p.currency);
  for (const k of d.kids) {
    for (const item of k.items) {
      let due = 0n;
      for (const t of item.terms) {
        amt(t.amountMinor, k.currency);
        dates.push(t.dueDate);
        if (!t.paid && t.amountMinor) due += BigInt(t.amountMinor);
      }
      amt(due.toString(), k.currency);
      if (item.saving) {
        amt(item.saving.targetMinor, k.currency);
        amt(item.saving.savedMinor, k.currency);
        amt(
          (BigInt(item.saving.targetMinor) - BigInt(item.saving.savedMinor)).toString(),
          k.currency,
        );
        dates.push(item.saving.dueDate);
      }
    }
  }
  for (const g of d.groups) {
    amt(g.yourShareMinor, g.currency);
    for (const b of g.balances) amt(b.balanceMinor, b.currency);
  }
  for (const n of Object.values(d.omitted)) numbers.push(String(n));
  for (const [, list] of Object.entries({
    vehicles: d.vehicles,
    licences: d.licences,
    loans: d.loans,
    recurring: d.recurring,
    dates: d.dates,
    kids: d.kids,
    groups: d.groups,
  })) {
    numbers.push(String(list.length));
  }
  return { amounts, numbers, dates, percents: [] };
}

// ──────────────────────────────────────────────────────────────── statement ──

export const STATEMENT_DIGEST_MAX_BYTES = 16 * 1024;
export const STATEMENT_TOP_CATEGORIES = 12;
export const STATEMENT_TOP_MERCHANTS = 15;
export const STATEMENT_LARGEST = 10;
export const STATEMENT_MAX_MONTHS = 24;

/** One parsed statement row. `StatementRow` from the statement reader fits as is. */
export interface StatementDigestRow {
  readonly date: string | null;
  readonly description: string;
  /** Unsigned minor units, digits only. */
  readonly amount: string;
  readonly direction: 'debit' | 'credit';
  /** Optional, when the phone categorised the row. */
  readonly category?: string | null;
}

export interface StatementDigestMeta {
  /** A short name for the chip and the model ("HDFC Mar 2026"). */
  readonly name: string;
  readonly currency: string;
}

export interface StatementDigest {
  readonly name: string;
  readonly from: string | null;
  readonly to: string | null;
  readonly currency: string;
  readonly count: number;
  readonly totalOut: string;
  readonly totalIn: string;
  readonly byCategory: readonly {
    readonly category: string;
    readonly totalMinor: string;
    readonly count: number;
  }[];
  readonly topMerchants: readonly {
    readonly merchant: string;
    readonly totalMinor: string;
    readonly count: number;
  }[];
  readonly largest: readonly {
    readonly date: string | null;
    readonly amount: string;
    readonly merchant: string | null;
  }[];
  readonly monthly: readonly {
    readonly month: string;
    readonly outMinor: string;
    readonly inMinor: string;
  }[];
}

const UNCATEGORISED = 'uncategorised';

/**
 * Summarises one statement. Money out is debits, money in credits; rows with an
 * unreadable amount are skipped. Merchants are the same normalised names the
 * spending digest uses, so references, card and account numbers never go in.
 */
export function buildStatementDigest(
  rows: readonly StatementDigestRow[],
  meta: StatementDigestMeta,
): StatementDigest {
  let out = 0n;
  let inn = 0n;
  let count = 0;
  let from: string | null = null;
  let to: string | null = null;
  const cats = new Map<string, { total: bigint; count: number }>();
  const merchants = new Map<string, { total: bigint; count: number }>();
  const months = new Map<string, { out: bigint; in: bigint }>();
  const debits: { date: string | null; amount: bigint; merchant: string | null }[] = [];

  for (const r of rows) {
    if (typeof r.amount !== 'string' || !/^\d{1,18}$/.test(r.amount)) continue;
    const amount = BigInt(r.amount);
    const date = isDay(r.date) ? r.date : null;
    count += 1;
    if (date) {
      if (from === null || date < from) from = date;
      if (to === null || date > to) to = date;
    }
    const month = date ? date.slice(0, 7) : null;
    const m = month ? (months.get(month) ?? { out: 0n, in: 0n }) : null;
    if (r.direction === 'credit') {
      inn += amount;
      if (m && month) months.set(month, { ...m, in: m.in + amount });
      continue;
    }
    out += amount;
    if (m && month) months.set(month, { ...m, out: m.out + amount });
    const cat = askText(r.category ?? null, 30)?.toLowerCase() ?? UNCATEGORISED;
    const c = cats.get(cat) ?? { total: 0n, count: 0 };
    cats.set(cat, { total: c.total + amount, count: c.count + 1 });
    const merchant = digestMerchant(r.description);
    if (merchant) {
      const x = merchants.get(merchant) ?? { total: 0n, count: 0 };
      merchants.set(merchant, { total: x.total + amount, count: x.count + 1 });
    }
    debits.push({ date, amount, merchant });
  }

  const desc = <T extends { total: bigint }>(a: [string, T], b: [string, T]): number =>
    a[1].total === b[1].total ? a[0].localeCompare(b[0]) : b[1].total > a[1].total ? 1 : -1;

  return {
    name: askText(meta.name, 60) ?? 'Statement',
    from,
    to,
    currency: /^[A-Za-z]{3}$/.test(meta.currency) ? meta.currency.toUpperCase() : 'INR',
    count,
    totalOut: out.toString(),
    totalIn: inn.toString(),
    byCategory: [...cats]
      .sort(desc)
      .slice(0, STATEMENT_TOP_CATEGORIES)
      .map(([category, v]) => ({ category, totalMinor: v.total.toString(), count: v.count })),
    topMerchants: [...merchants]
      .sort(desc)
      .slice(0, STATEMENT_TOP_MERCHANTS)
      .map(([merchant, v]) => ({ merchant, totalMinor: v.total.toString(), count: v.count })),
    largest: debits
      .sort((a, b) =>
        a.amount === b.amount
          ? byDate<{ date: string | null }>((x) => x.date)(a, b)
          : b.amount > a.amount
            ? 1
            : -1,
      )
      .slice(0, STATEMENT_LARGEST)
      .map((d) => ({ date: d.date, amount: d.amount.toString(), merchant: d.merchant })),
    monthly: [...months]
      .sort((a, b) => (a[0] < b[0] ? -1 : 1))
      .slice(-STATEMENT_MAX_MONTHS)
      .map(([month, v]) => ({ month, outMinor: v.out.toString(), inMinor: v.in.toString() })),
  };
}

const DIGITS = /^\d{1,18}$/;
const MONTH = /^\d{4}-\d{2}$/;
const shortText = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= max && !/[<>\u0000-\u001f]/.test(v);

/**
 * The server's strict reader for an attachment: the exact shape `buildStatementDigest`
 * makes, within its caps and ≤ 16 KB as JSON, or null. Unknown keys refuse it.
 */
export function parseStatementDigest(raw: unknown): StatementDigest | null {
  const o = obj(raw);
  if (!o) return null;
  try {
    if (JSON.stringify(o).length > STATEMENT_DIGEST_MAX_BYTES) return null;
  } catch {
    return null;
  }
  const keys = [
    'name',
    'from',
    'to',
    'currency',
    'count',
    'totalOut',
    'totalIn',
    'byCategory',
    'topMerchants',
    'largest',
    'monthly',
  ];
  if (Object.keys(o).some((k) => !keys.includes(k))) return null;
  const dayOrNull = (v: unknown): v is string | null => v === null || isRealDay(v);
  if (!shortText(o.name, 60) || !dayOrNull(o.from) || !dayOrNull(o.to)) return null;
  if (typeof o.currency !== 'string' || !/^[A-Z]{3}$/.test(o.currency)) return null;
  if (
    typeof o.count !== 'number' ||
    !Number.isSafeInteger(o.count) ||
    o.count < 0 ||
    o.count > 1_000_000
  )
    return null;
  if (typeof o.totalOut !== 'string' || !DIGITS.test(o.totalOut)) return null;
  if (typeof o.totalIn !== 'string' || !DIGITS.test(o.totalIn)) return null;
  const list = (
    v: unknown,
    max: number,
    ok: (e: Record<string, unknown>) => boolean,
    fields: string[],
  ) =>
    Array.isArray(v) &&
    v.length <= max &&
    v.every((e) => {
      const x = obj(e);
      return x !== null && Object.keys(x).every((k) => fields.includes(k)) && ok(x);
    });
  const counted = (e: Record<string, unknown>) =>
    typeof e.totalMinor === 'string' &&
    DIGITS.test(e.totalMinor) &&
    typeof e.count === 'number' &&
    Number.isSafeInteger(e.count) &&
    e.count >= 0;
  if (
    !list(o.byCategory, STATEMENT_TOP_CATEGORIES, (e) => shortText(e.category, 30) && counted(e), [
      'category',
      'totalMinor',
      'count',
    ])
  )
    return null;
  if (
    !list(o.topMerchants, STATEMENT_TOP_MERCHANTS, (e) => shortText(e.merchant, 40) && counted(e), [
      'merchant',
      'totalMinor',
      'count',
    ])
  )
    return null;
  if (
    !list(
      o.largest,
      STATEMENT_LARGEST,
      (e) =>
        dayOrNull(e.date) &&
        typeof e.amount === 'string' &&
        DIGITS.test(e.amount) &&
        (e.merchant === null || shortText(e.merchant, 40)),
      ['date', 'amount', 'merchant'],
    )
  )
    return null;
  if (
    !list(
      o.monthly,
      STATEMENT_MAX_MONTHS,
      (e) =>
        typeof e.month === 'string' &&
        MONTH.test(e.month) &&
        typeof e.outMinor === 'string' &&
        DIGITS.test(e.outMinor) &&
        typeof e.inMinor === 'string' &&
        DIGITS.test(e.inMinor),
      ['month', 'outMinor', 'inMinor'],
    )
  )
    return null;
  // Shape is right; the text still came from the phone, so it gets the same cleaning
  // as record text (contact data and markup out, length capped).
  const d = o as unknown as StatementDigest;
  return {
    ...d,
    name: askText(d.name, 60) ?? 'Statement',
    byCategory: d.byCategory.map((c) => ({
      ...c,
      category: askText(c.category, 30) ?? UNCATEGORISED,
    })),
    topMerchants: d.topMerchants.map((m) => ({ ...m, merchant: askText(m.merchant) ?? 'unknown' })),
    largest: d.largest.map((l) => ({ ...l, merchant: askText(l.merchant) })),
    monthly: d.monthly.map((m) => ({ ...m })),
  };
}

/** The numbers and dates in a statement digest an answer may quote. */
export function statementGrounding(s: StatementDigest): Required<GroundingExtra> {
  const amounts: { minor: string; currency: string }[] = [];
  const a = (minor: string): void => {
    amounts.push({ minor, currency: s.currency });
  };
  a(s.totalOut);
  a(s.totalIn);
  a((BigInt(s.totalIn) - BigInt(s.totalOut)).toString());
  s.byCategory.forEach((c) => a(c.totalMinor));
  s.topMerchants.forEach((m) => a(m.totalMinor));
  s.largest.forEach((l) => a(l.amount));
  s.monthly.forEach((m) => {
    a(m.outMinor);
    a(m.inMinor);
  });
  const dates: string[] = [];
  if (s.from) dates.push(s.from);
  if (s.to) dates.push(s.to);
  s.largest.forEach((l) => l.date && dates.push(l.date));
  s.monthly.forEach((m) => dates.push(`${m.month}-01`));
  const numbers = [
    String(s.count),
    ...s.byCategory.map((c) => String(c.count)),
    ...s.topMerchants.map((m) => String(m.count)),
  ];
  return { amounts, numbers, dates, percents: [] };
}

/** Several grounding lists as one. */
export function mergeGrounding(...parts: readonly GroundingExtra[]): Required<GroundingExtra> {
  return {
    amounts: parts.flatMap((p) => p.amounts ?? []),
    numbers: parts.flatMap((p) => p.numbers ?? []),
    dates: parts.flatMap((p) => p.dates ?? []),
    percents: parts.flatMap((p) => p.percents ?? []),
  };
}

// ─────────────────────────────────────────────────────────────────── links ──

/** Screens the app can open from an answer without an id. */
export const ASK_LINK_STATIC = [
  'transactions',
  'upcoming',
  'vehicles',
  'loans',
  'subscriptions',
  'budgets',
  'dates',
  'kids',
] as const;
/** Screens that need an id from the context: `vehicle:<id>`, `group:<id>`, `kid:<id>`. */
export const ASK_LINK_PREFIXES = ['vehicle', 'group', 'kid'] as const;
export const ASK_MAX_LINKS = 4;

export interface AskLink {
  readonly label: string;
  readonly target: string;
}

export interface AskLinkIds {
  readonly vehicles: ReadonlySet<string>;
  readonly groups: ReadonlySet<string>;
  readonly kids: ReadonlySet<string>;
}

/** The ids a records digest offers for links. */
export function askLinkIds(d: RecordsDigest): AskLinkIds {
  return {
    vehicles: new Set(d.vehicles.map((v) => v.id)),
    groups: new Set(d.groups.map((g) => g.id)),
    kids: new Set(d.kids.map((k) => k.id)),
  };
}

/**
 * Keeps the links the app can open: a target from the closed list, or a prefixed
 * one whose id was in the context. Labels are trimmed plain text; duplicates and
 * anything past `ASK_MAX_LINKS` are dropped.
 */
export function cleanAskLinks(raw: unknown, ids: AskLinkIds): AskLink[] {
  if (!Array.isArray(raw)) return [];
  const out: AskLink[] = [];
  const seen = new Set<string>();
  for (const e of raw) {
    const x = obj(e);
    if (!x || typeof x.target !== 'string') continue;
    const label = askText(x.label, 40);
    if (!label) continue;
    const target = x.target.trim();
    let ok = (ASK_LINK_STATIC as readonly string[]).includes(target);
    if (!ok) {
      const i = target.indexOf(':');
      const prefix = i > 0 ? target.slice(0, i) : '';
      const id = target.slice(i + 1);
      ok =
        (prefix === 'vehicle' && ids.vehicles.has(id)) ||
        (prefix === 'group' && ids.groups.has(id)) ||
        (prefix === 'kid' && ids.kids.has(id));
    }
    if (!ok || seen.has(target)) continue;
    seen.add(target);
    out.push({ label, target });
    if (out.length >= ASK_MAX_LINKS) break;
  }
  return out;
}
