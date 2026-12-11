/**
 * Kids: one record per child (`record_kind` 'child') in the same store as vehicles and rentals,
 * Personal's private records or a couple/home space's end-to-end encrypted ones.
 *
 * A child carries the things that cost money, each one named by the parent ("School fee",
 * "Swimming", "Van"): nothing is a fixed list, the presets are only quick names and an icon. Each
 * item is split into terms the parent defines (Term 1, Q2, instalment 7), every term with its own
 * date and amount, and every term paid on its own. Paying a term records an ordinary expense
 * tagged with the child (`PersonalTxn.childId`), and the term keeps that entry's id.
 *
 * An item may carry a save-up plan: a target, a due date, the day saving starts and how often to
 * put money aside. What was put aside is logged on the plan itself (money moved to one's own
 * savings is not spending, so it is not a ledger entry).
 *
 * Same codec rules as types.ts: decoders are total, unknown fields ride in `carried`, and every
 * key the encoder writes is in KNOWN_CHILD so it is never carried twice. Kept in its own file so
 * the vehicle codecs beside it can change without touching this.
 */

import type { CurrencyCode } from '../money/currency';
import { parseAmount, serialiseAmount } from '../sync/protocol';
import { stepOccurrence } from './compute';
import { cleanCustomFields, DEFAULT_REMIND_DAYS, type CustomField } from './types';

/** Quick names with an icon. An item with no preset is the parent's own kind of thing. */
export type ChildItemPreset =
  'school_fee' | 'tuition' | 'transport' | 'books' | 'uniform' | 'activity' | 'exam';
export const CHILD_ITEM_PRESETS: readonly ChildItemPreset[] = [
  'school_fee',
  'tuition',
  'transport',
  'books',
  'uniform',
  'activity',
  'exam',
];

/**
 * What kind of cost an item is, picked on the form or from its quick name. Every id but
 * `education` is a built-in expense category (category/categories.ts), so a paid term files under
 * it in Reports; the catalog has no education category, so that one files under Other.
 */
export type ChildItemCategory =
  'education' | 'travel' | 'shopping' | 'food' | 'health' | 'entertainment' | 'home' | 'other';
export const CHILD_ITEM_CATEGORIES: readonly ChildItemCategory[] = [
  'education',
  'travel',
  'shopping',
  'food',
  'health',
  'entertainment',
  'home',
  'other',
];

/** The category a quick name suggests, when the parent has not picked one themselves. */
export const CHILD_PRESET_CATEGORY: Readonly<Record<ChildItemPreset, ChildItemCategory>> = {
  school_fee: 'education',
  tuition: 'education',
  transport: 'travel',
  books: 'education',
  uniform: 'shopping',
  activity: 'entertainment',
  exam: 'education',
};

/** The expense category a paid term is recorded under: the item's own, education and none as Other. */
export const childLedgerCategory = (category: ChildItemCategory | null | undefined): string =>
  category && category !== 'education' ? category : 'other';

export type SaveCadence = 'monthly' | 'weekly';
export const SAVE_CADENCES: readonly SaveCadence[] = ['monthly', 'weekly'];

export const MAX_ITEMS = 30;
export const MAX_TERMS = 24;
export const MAX_SET_ASIDE = 200;
export const MAX_ITEM_NAME = 60;

export interface ChildTerm {
  /** Stable within the item, so a reminder keeps its id when the date moves. */
  readonly id: string;
  /** "Term 1", "Q2", "Instalment 7"; null shows the item's name alone. */
  readonly name: string | null;
  /** YYYY-MM-DD. */
  readonly dueDate: string;
  /** Minor units of the child's currency; null when not known yet. */
  readonly amount: bigint | null;
  /** The day it was paid; null while it is still due. */
  readonly paidOn: string | null;
  /** The ledger entry paying it recorded, so un-marking can remove that entry too. */
  readonly txnId: string | null;
}

export interface SetAside {
  readonly id: string;
  /** YYYY-MM-DD. */
  readonly date: string;
  /** Minor units, always positive. */
  readonly amount: bigint;
}

export interface SavePlan {
  /** What to have by `dueDate`, in minor units. */
  readonly target: bigint;
  /** YYYY-MM-DD. */
  readonly dueDate: string;
  /** The first day to put money aside (the parent picks it, "3 months before" is a shortcut). */
  readonly startFrom: string;
  readonly cadence: SaveCadence;
  /** A reminder when saving starts and then every period until it is due. */
  readonly nudge: boolean;
  /** The term this plan saves for; null = the item as a whole. */
  readonly termId: string | null;
  readonly setAside: readonly SetAside[];
}

export interface ChildItem {
  readonly id: string;
  /** The parent's own name for it; never empty. */
  readonly name: string;
  readonly preset: ChildItemPreset | null;
  /**
   * What kind of cost it is. Absent on items saved before the field existed (and on any the
   * parent left unset), which read as Other.
   */
  readonly category?: ChildItemCategory | null;
  /** Sorted by due date. */
  readonly terms: readonly ChildTerm[];
  /** How many days before a term is due to remind. */
  readonly remindDaysBefore: number;
  readonly plan: SavePlan | null;
}

export interface PersonalChild {
  readonly id: string;
  readonly name: string;
  /** Either may be known; neither is required. */
  readonly birthYear: number | null;
  /** YYYY-MM-DD. */
  readonly birthDate: string | null;
  /** School, college or nursery. */
  readonly school: string | null;
  readonly grade: string | null;
  /** The month (1-12) the school year starts; null reports by calendar year only. */
  readonly yearStartMonth: number | null;
  readonly currency: CurrencyCode;
  readonly notes: string | null;
  readonly customFields: readonly CustomField[];
  readonly items: readonly ChildItem[];
  readonly carried?: Readonly<Record<string, unknown>>;
}

const KNOWN_CHILD = [
  'name',
  'birthYear',
  'birthDate',
  'school',
  'grade',
  'yearStartMonth',
  'currency',
  'notes',
  'customFields',
  'items',
];

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const text = (v: unknown, max: number): string | null => {
  const s = typeof v === 'string' ? v.trim().slice(0, max) : '';
  return s || null;
};
const day = (v: unknown): string | null => (typeof v === 'string' && ISO_DAY.test(v) ? v : null);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
/** A positive amount, or null: zero, negatives and anything unreadable mean "not known". */
const amountOrNull = (v: unknown): bigint | null => {
  if (v === null || v === undefined || v === '') return null;
  try {
    const n = parseAmount(String(v));
    return n > 0n ? n : null;
  } catch {
    return null;
  }
};
const wireAmount = (n: bigint | null): string | null =>
  n !== null && n > 0n ? serialiseAmount(n) : null;
const obj = (v: unknown): Record<string, unknown> | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;

function cleanTerms(v: unknown): ChildTerm[] {
  if (!Array.isArray(v)) return [];
  const out: ChildTerm[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    const r = obj(raw);
    const id = str(r?.id);
    const dueDate = day(r?.dueDate);
    if (!r || !id || !dueDate || seen.has(id)) continue;
    seen.add(id);
    const paidOn = day(r.paidOn);
    out.push({
      id,
      name: text(r.name, 40),
      dueDate,
      amount: amountOrNull(r.amount),
      paidOn,
      txnId: paidOn ? str(r.txnId) : null,
    });
    if (out.length >= MAX_TERMS) break;
  }
  return out.sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : 0));
}

function cleanPlan(v: unknown, termIds: ReadonlySet<string>): SavePlan | null {
  const r = obj(v);
  if (!r) return null;
  const target = amountOrNull(r.target);
  const dueDate = day(r.dueDate);
  if (target === null || !dueDate) return null;
  const startFrom = day(r.startFrom);
  const setAside: SetAside[] = [];
  if (Array.isArray(r.setAside))
    for (const raw of r.setAside) {
      const e = obj(raw);
      const id = str(e?.id);
      const date = day(e?.date);
      const amount = amountOrNull(e?.amount);
      if (!id || !date || amount === null) continue;
      setAside.push({ id, date, amount });
      if (setAside.length >= MAX_SET_ASIDE) break;
    }
  const termId = str(r.termId);
  return {
    target,
    dueDate,
    // Saving cannot start after the money is needed.
    startFrom: startFrom && startFrom <= dueDate ? startFrom : dueDate,
    cadence: oneOf(r.cadence, SAVE_CADENCES, 'monthly'),
    nudge: r.nudge !== false,
    termId: termId && termIds.has(termId) ? termId : null,
    setAside,
  };
}

function cleanItem(raw: unknown): ChildItem | null {
  const r = obj(raw);
  const id = str(r?.id);
  if (!r || !id) return null;
  const preset = CHILD_ITEM_PRESETS.find((p) => p === r.preset) ?? null;
  const name = text(r.name, MAX_ITEM_NAME);
  // A nameless item is unreadable in a list; one with a preset is named by the app instead.
  if (!name && !preset) return null;
  const terms = cleanTerms(r.terms);
  const days = r.remindDaysBefore;
  const category = CHILD_ITEM_CATEGORIES.find((c) => c === r.category) ?? null;
  return {
    id,
    name: name ?? '',
    preset,
    // Only when set, so an item saved before categories existed reads back exactly as it was.
    ...(category ? { category } : {}),
    terms,
    remindDaysBefore:
      typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 365
        ? days
        : DEFAULT_REMIND_DAYS,
    plan: cleanPlan(r.plan, new Set(terms.map((t) => t.id))),
  };
}

/** Well-formed items only, ids unique, at most MAX_ITEMS. Tolerant of any input. */
export function cleanItems(v: unknown): ChildItem[] {
  if (!Array.isArray(v)) return [];
  const out: ChildItem[] = [];
  const seen = new Set<string>();
  for (const raw of v) {
    const item = cleanItem(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

function carry(data: Record<string, unknown>): Readonly<Record<string, unknown>> | undefined {
  let extra: Record<string, unknown> | undefined;
  for (const key of Object.keys(data)) {
    if (KNOWN_CHILD.includes(key) || key === 'id') continue;
    extra ??= {};
    extra[key] = data[key];
  }
  return extra;
}

export function decodeChild(id: string, data: Record<string, unknown>): PersonalChild {
  const year = data.birthYear;
  const month = data.yearStartMonth;
  return {
    id,
    name: text(data.name, 80) ?? '',
    birthYear:
      typeof year === 'number' && Number.isInteger(year) && year >= 1900 && year <= 2200
        ? year
        : null,
    birthDate: day(data.birthDate),
    school: text(data.school, 120),
    grade: text(data.grade, 40),
    yearStartMonth:
      typeof month === 'number' && Number.isInteger(month) && month >= 1 && month <= 12
        ? month
        : null,
    currency: str(data.currency) ?? '',
    notes: str(data.notes),
    customFields: cleanCustomFields(data.customFields),
    items: cleanItems(data.items),
    carried: carry(data),
  };
}

const encodeItem = (i: ChildItem): Record<string, unknown> => ({
  id: i.id,
  name: i.name,
  preset: i.preset,
  category: i.category ?? null,
  terms: i.terms.map((t) => ({
    id: t.id,
    name: t.name,
    dueDate: t.dueDate,
    amount: wireAmount(t.amount),
    paidOn: t.paidOn,
    txnId: t.paidOn ? t.txnId : null,
  })),
  remindDaysBefore: i.remindDaysBefore,
  plan: i.plan
    ? {
        target: wireAmount(i.plan.target),
        dueDate: i.plan.dueDate,
        startFrom: i.plan.startFrom,
        cadence: i.plan.cadence,
        nudge: i.plan.nudge,
        termId: i.plan.termId,
        setAside: i.plan.setAside.map((e) => ({
          id: e.id,
          date: e.date,
          amount: wireAmount(e.amount),
        })),
      }
    : null,
});

export function encodeChild(c: Omit<PersonalChild, 'id'>): Record<string, unknown> {
  const encoded = {
    name: c.name,
    birthYear: c.birthYear,
    birthDate: c.birthDate,
    school: c.school,
    grade: c.grade,
    yearStartMonth: c.yearStartMonth,
    currency: c.currency,
    notes: c.notes,
    customFields: cleanCustomFields(c.customFields),
    // Through the cleaner, so a malformed item from a form never reaches the wire.
    items: cleanItems(c.items.map(encodeItem)).map(encodeItem),
  };
  // Carried first, known second: a field this version understands always wins.
  return c.carried ? { ...c.carried, ...encoded } : encoded;
}

/** Which limit a child is over, if any. The decoder keeps only that many, so a write past one would silently drop data. */
export type ChildCap = 'items' | 'terms' | 'setAside';

/**
 * The first limit `c` is past, or null when it fits. Writers refuse such a child rather than
 * let the decoder truncate it (a 25th term would push a paid one out, and its entry with it).
 */
export function childOverCap(c: Pick<PersonalChild, 'items'>): ChildCap | null {
  if (c.items.length > MAX_ITEMS) return 'items';
  for (const i of c.items) {
    if (i.terms.length > MAX_TERMS) return 'terms';
    if (i.plan && i.plan.setAside.length > MAX_SET_ASIDE) return 'setAside';
  }
  return null;
}

export type TermEvery = 'month' | 'quarter' | 'year';

/**
 * The "same amount every month / quarter / year" shortcut: `count` terms from `first`, each named
 * by `name(n)` (1-based). A term on the 31st comes back to the 31st after a short month.
 */
export function generateTerms(input: {
  first: string;
  every: TermEvery;
  count: number;
  amount: bigint | null;
  name: (n: number) => string;
  newId: () => string;
}): ChildTerm[] {
  if (!ISO_DAY.test(input.first)) return [];
  const count = Math.max(1, Math.min(MAX_TERMS, Math.floor(input.count)));
  const rule = {
    cadence: input.every === 'year' ? ('yearly' as const) : ('monthly' as const),
    interval: input.every === 'quarter' ? 3 : 1,
    secondDay: null,
    anchorDate: input.first,
  };
  const out: ChildTerm[] = [];
  let date = input.first;
  for (let n = 1; n <= count; n++) {
    out.push({
      id: input.newId(),
      name: input.name(n),
      dueDate: date,
      amount: input.amount !== null && input.amount > 0n ? input.amount : null,
      paidOn: null,
      txnId: null,
    });
    date = stepOccurrence(rule, date);
  }
  return out;
}
