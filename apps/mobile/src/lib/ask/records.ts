/**
 * Ask Waves about the things the app keeps besides spending: vehicle renewals,
 * the driving licence, loans and EMIs, subscriptions, saved dates and the
 * kids' fees. Read and answered on the phone, free, no model: the question is
 * matched by word lists (English plus common Indian phrasing and a few words
 * in Hindi, Tamil and Arabic script) and the answer is a `dated` or `total`
 * card linking to the screen that holds the record.
 *
 * Pure: the caller gathers the records (`AskRecords`) and passes `today`.
 */

import {
  withPeriod,
  type CurrencyCode,
  type PersonalLicence,
  type PersonalTxn,
  type PersonalVehicle,
  type RenewalKind,
} from '@waves/core';

import { fill } from '@/i18n';
import type { AskV2Strings } from '@/i18n/askV2';
import { compactMoney, periodPhrase, shortDate } from '@/lib/assistantAnswers';

import type { AskData } from './answer';
import { planningPath } from './links';
import type { AskCard, AskDueLine, AskRequest } from './types';

// ---------------------------------------------------------------- reading

const SPEND = /\b(?:spent|spend|spending|paid|pay for|cost me|how much did|expenses?)\b/iu;
const DUE =
  /\b(?:due|renew\w*|expir\w*|when|next|valid\w*|till|until|last date|kab|deadline|upcoming|coming up|pending)\b|कब|எப்போது|متى/iu;
const VEHICLE =
  /\b(?:car|cars|bike|bikes|scooter|scooty|vehicles?|motorcycle|two.?wheeler|four.?wheeler|truck|van|gaadi|gadi)\b|गाड़ी|வண்டி|கார்|سيارة/iu;

const RENEWAL_WORDS: readonly [RenewalKind, RegExp, 'alone' | 'due' | 'vehicle'][] = [
  // Clear on their own: nobody asks about PUC or road tax for anything but a vehicle.
  ['emission_test', /\b(?:puc|pollution|emission|smog)\b/iu, 'alone'],
  ['inspection', /\b(?:fc|fitness(?: certificate)?)\b/iu, 'alone'],
  ['road_tax', /\broad ?tax\b/iu, 'alone'],
  ['insurance', /\binsurance\b|\bpolicy\b|बीमा|இன்சூரன்ஸ்|காப்பீடு|تأمين/iu, 'due'],
  ['registration', /\b(?:rc|registration)\b/iu, 'vehicle'],
  ['service', /\bservic(?:e|ing)\b|सर्विस|சர்வீஸ்/iu, 'vehicle'],
];

const LICENCE = /\blicen[cs]e\b|\bdl\b|लाइसेंस|லைசென்ஸ்|உரிமம்|رخصة/iu;
const LOANS = /\b(?:loans?|emis?|borrowings?)\b|लोन|ईएमआई|கடன்|قرض/iu;
const SUBS =
  /\b(?:subscriptions?|memberships?|recurring (?:charges|payments)|auto.?pay|autodebits?|ott)\b|सदस्यता|சந்தா|اشتراك/iu;
const DATES =
  /\b(?:important dates?|birthdays?|anniversar(?:y|ies)|special days?)\b|जन्मदिन|सालगिरह|பிறந்தநாள்|عيد ميلاد/iu;
const KIDS =
  /\b(?:kids?|child(?:ren)?|son'?s?|daughter'?s?|school(?: fees?)?|tuition|college fees?|fees)\b|बच्च|स्कूल|फीस|குழந்தை|பள்ளி|أطفال|مدرسة/iu;

/**
 * A question about a record, or null. Spend questions ("how much did I spend
 * on insurance") are left to the spend reader; only the kids reader answers
 * them too, as kids' spending.
 */
export function readRecordQuestion(text: string): AskRequest | null {
  const said = text.trim();
  if (!said) return null;
  const spend = SPEND.test(said);
  const due = DUE.test(said);
  const vehicle = VEHICLE.test(said);

  if (LICENCE.test(said) && !spend) return { kind: 'licence' };

  if (!spend) {
    for (const [kind, re, needs] of RENEWAL_WORDS) {
      if (!re.test(said)) continue;
      if (
        needs === 'alone' ||
        (needs === 'due' && (due || vehicle)) ||
        (needs === 'vehicle' && vehicle)
      )
        return { kind: 'renewals', renewal: kind };
    }
    if (/\brenewals?\b/iu.test(said) || (vehicle && due))
      return { kind: 'renewals', renewal: null };
  }

  if (SUBS.test(said)) return { kind: 'subscriptions' };
  if (LOANS.test(said) && !spend) return { kind: 'loans' };
  if (DATES.test(said)) return { kind: 'dates' };
  if (KIDS.test(said)) return spend ? { kind: 'kids', spend: true } : { kind: 'kids' };
  return null;
}

// ---------------------------------------------------------------- data

export interface AskLoanLine {
  id: string;
  direction: 'lent' | 'borrowed';
  counterpart: string;
  outstanding: bigint;
  currency: string;
}

export interface AskRepeat {
  key: string;
  title: string;
  /** YYYY-MM-DD. */
  date: string;
  amount: bigint;
  currency: string;
  /** Monthly equivalent, for a subscription total. */
  monthly?: bigint;
}

export interface AskSavedDate {
  id: string;
  title: string;
  day: number;
  month: number;
}

export interface AskChildTerm {
  id: string;
  name: string | null;
  dueDate: string;
  amount: bigint | null;
  paidOn: string | null;
}

export interface AskChild {
  id: string;
  name: string;
  currency: string;
  items: { id: string; name: string; terms: AskChildTerm[] }[];
}

export interface AskRecords {
  vehicles: readonly PersonalVehicle[];
  licences: readonly PersonalLicence[];
  loans: readonly AskLoanLine[];
  /** Active repeating payments that look like EMIs. */
  emis: readonly AskRepeat[];
  subscriptions: readonly AskRepeat[];
  dates: readonly AskSavedDate[];
  /** Null when this build or account has no Kids records at all. */
  children: readonly AskChild[] | null;
  /** Whether the Kids screens exist in this build (links to them are dropped if not). */
  kidsScreens: boolean;
  strings: AskV2Strings;
  renewalLabel: (kind: RenewalKind) => string;
}

const DAY_MS = 86_400_000;
const isoDay = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whole days from `today` to `date` (negative when past). */
export function daysBetween(today: string, date: string): number {
  const a = isoDay.exec(today);
  const b = isoDay.exec(date);
  if (!a || !b) return 0;
  const t0 = Date.UTC(+a[1]!, +a[2]! - 1, +a[3]!);
  const t1 = Date.UTC(+b[1]!, +b[2]! - 1, +b[3]!);
  return Math.round((t1 - t0) / DAY_MS);
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** The next time a day-and-month comes round, today included. 29 Feb lands on 28 Feb in other years. */
export function nextAnnual(today: string, month: number, day: number): string {
  const m = isoDay.exec(today);
  if (!m) return today;
  const year = +m[1]!;
  const on = (y: number): string => {
    const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
    return `${y}-${pad(month)}-${pad(Math.min(day, last))}`;
  };
  const thisYear = on(year);
  return thisYear >= today ? thisYear : on(year + 1);
}

const asMinor = (v: unknown): bigint | null => {
  if (typeof v === 'string' && /^\d{1,18}$/.test(v)) return BigInt(v);
  if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0) return BigInt(v);
  return null;
};
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * A `child` record (Kids) read for the answer only: name, currency and each
 * item's terms. Total: anything malformed is skipped, never thrown. Kept here
 * rather than imported because the Kids codec may not be in this build.
 */
export function readChildRecord(id: string, data: unknown): AskChild | null {
  const d = data as Record<string, unknown> | null;
  const name = text(d?.name);
  if (!d || !name) return null;
  const currency =
    typeof d.currency === 'string' && /^[A-Z]{3}$/.test(d.currency) ? d.currency : 'INR';
  const items = (Array.isArray(d.items) ? d.items : []).flatMap((raw) => {
    const i = raw as Record<string, unknown> | null;
    const itemName = text(i?.name);
    if (!i || !itemName) return [];
    const terms = (Array.isArray(i.terms) ? i.terms : []).flatMap((t): AskChildTerm[] => {
      const r = t as Record<string, unknown> | null;
      const dueDate = typeof r?.dueDate === 'string' && isoDay.test(r.dueDate) ? r.dueDate : null;
      if (!r || !dueDate) return [];
      return [
        {
          id: typeof r.id === 'string' ? r.id : dueDate,
          name: text(r.name),
          dueDate,
          amount: asMinor(r.amount),
          paidOn: typeof r.paidOn === 'string' ? r.paidOn : null,
        },
      ];
    });
    return [{ id: typeof i.id === 'string' ? i.id : itemName, name: itemName, terms }];
  });
  return { id, name, currency, items };
}

// ---------------------------------------------------------------- answering

const DATED_LIMIT = 8;
const KIDS_AHEAD_DAYS = 180;
const KIDS_CATEGORY = /kid|child|school|educat|tuition|fees?\b|college/iu;

const href = (pathname: string, params: Record<string, string> = {}) => ({ pathname, params });

function sortRows(rows: AskDueLine[]): AskDueLine[] {
  return rows.sort((a, b) => a.inDays - b.inDays || (a.key < b.key ? -1 : 1));
}

function renewalsCard(
  renewal: RenewalKind | null,
  data: AskData,
  r: AskRecords,
  limit: number,
): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  const active = r.vehicles.filter((v) => v.status === 'active');
  const link = { label: s.openVehicles, pathname: '/vehicles', params: {} };
  if (!active.length) return { kind: 'text', text: s.noVehicles, link };
  const rows = sortRows(
    active.flatMap((v) =>
      v.renewals
        .filter((x) => renewal === null || x.kind === renewal)
        .map((x): AskDueLine => ({
          key: `${v.id}:${x.id}`,
          title: `${v.name} · ${x.label?.trim() || r.renewalLabel(x.kind)}`,
          date: x.dueDate,
          inDays: daysBetween(today, x.dueDate),
          minor: x.amount !== null && x.amount > 0 ? String(x.amount) : null,
          currency: v.currency,
          href: href('/vehicles/[id]', { id: v.id }),
        })),
    ),
  );
  if (!rows.length) return { kind: 'text', text: s.renewalsNone, link };
  const first = rows[0]!;
  const v = active.find((x) => first.key.startsWith(`${x.id}:`));
  const text =
    rows.length === 1 && v
      ? fill(s.renewalOne, {
          vehicle: v.name,
          kind: first.title.slice(v.name.length + 3),
          date: shortDate(first.date, data.answer.locale),
        })
      : fill(s.renewalsText, { n: rows.length });
  return { kind: 'dated', text, rows: rows.slice(0, limit), link };
}

function licenceCard(data: AskData, r: AskRecords): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  const link = { label: s.openLicence, pathname: '/vehicles/licence', params: {} };
  if (!r.licences.length) return { kind: 'text', text: s.licenceNone, link };
  const rows = sortRows(
    r.licences.flatMap((l): AskDueLine[] =>
      l.expiry
        ? [
            {
              key: l.id,
              title: l.holderName || s.openLicence,
              date: l.expiry,
              inDays: daysBetween(today, l.expiry),
              minor: null,
              currency: '',
              href: href('/vehicles/licence'),
            },
          ]
        : [],
    ),
  );
  if (!rows.length) return { kind: 'text', text: s.licenceNoExpiry, link };
  const text =
    rows.length === 1
      ? fill(s.licenceOne, { date: shortDate(rows[0]!.date, data.answer.locale) })
      : fill(s.licencesText, { n: rows.length });
  return { kind: 'dated', text, rows, link };
}

/** Sums per currency, biggest first. */
function sums(lines: readonly { amount: bigint; currency: string }[]): [string, bigint][] {
  const by = new Map<string, bigint>();
  for (const l of lines) by.set(l.currency, (by.get(l.currency) ?? 0n) + l.amount);
  return [...by]
    .filter(([, v]) => v !== 0n)
    .sort((a, b) => (b[1] > a[1] ? 1 : b[1] < a[1] ? -1 : 0));
}

function loansCard(data: AskData, r: AskRecords, limit: number): AskCard {
  const s = r.strings;
  const locale = data.answer.locale;
  const today = data.answer.today;
  const link = { label: s.openLoans, pathname: planningPath('loans'), params: {} };
  const open = r.loans.filter((l) => l.outstanding > 0n);
  const money = (list: [string, bigint][]): string =>
    list.map(([c, v]) => compactMoney(v, c, locale)).join(' + ');
  const owe = sums(
    open
      .filter((l) => l.direction === 'borrowed')
      .map((l) => ({ amount: l.outstanding, currency: l.currency })),
  );
  const owed = sums(
    open
      .filter((l) => l.direction === 'lent')
      .map((l) => ({ amount: l.outstanding, currency: l.currency })),
  );
  const parts = [
    ...(open.length ? [fill(s.loansText, { n: open.length })] : []),
    ...(owe.length ? [fill(s.loansOwe, { amount: money(owe) })] : []),
    ...(owed.length ? [fill(s.loansOwed, { amount: money(owed) })] : []),
  ];
  const emis = sortRows(
    r.emis.map((e) => ({
      key: e.key,
      title: e.title,
      date: e.date,
      inDays: daysBetween(today, e.date),
      minor: e.amount.toString(),
      currency: e.currency,
      href: href(planningPath('recurring')),
    })),
  );
  if (!open.length && !emis.length) return { kind: 'text', text: s.loansNone, link };
  if (emis.length) {
    const text = [...parts, fill(s.emisText, { n: emis.length })].join(' ');
    return { kind: 'dated', text, rows: emis.slice(0, limit), link };
  }
  return {
    kind: 'total',
    text: parts.join(' '),
    // What I owe shows as negative; what is owed to me as positive.
    amounts: [
      ...owe.map(([currency, v]) => ({ minor: (-v).toString(), currency })),
      ...owed.map(([currency, v]) => ({ minor: v.toString(), currency })),
    ],
    change: null,
    link,
  };
}

function subscriptionsCard(data: AskData, r: AskRecords, limit: number): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  const link = { label: s.openSubs, pathname: '/personal/subscriptions', params: {} };
  if (!r.subscriptions.length) return { kind: 'text', text: s.subsNone, link };
  const monthly = sums(
    r.subscriptions.map((x) => ({ amount: x.monthly ?? x.amount, currency: x.currency })),
  );
  const amount = monthly.map(([c, v]) => compactMoney(v, c, data.answer.locale)).join(' + ');
  const rows = sortRows(
    r.subscriptions.map((x) => ({
      key: x.key,
      title: x.title,
      date: x.date,
      inDays: daysBetween(today, x.date),
      minor: x.amount.toString(),
      currency: x.currency,
      href: href('/personal/subscriptions'),
    })),
  );
  return {
    kind: 'dated',
    text: fill(s.subsText, { n: r.subscriptions.length, amount }),
    rows: rows.slice(0, limit),
    link,
  };
}

function datesCard(data: AskData, r: AskRecords, limit: number): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  const link = { label: s.openDates, pathname: '/dates', params: {} };
  if (!r.dates.length) return { kind: 'text', text: s.datesNone, link };
  const rows = sortRows(
    r.dates.map((d) => {
      const date = nextAnnual(today, d.month, d.day);
      return {
        key: d.id,
        title: d.title,
        date,
        inDays: daysBetween(today, date),
        minor: null,
        currency: '',
        href: href('/dates/edit', { id: d.id }),
      };
    }),
  );
  return {
    kind: 'dated',
    text: fill(s.datesText, { n: rows.length }),
    rows: rows.slice(0, limit),
    link,
  };
}

/** Kids' spending this year, from entries tagged to a child or filed under a kids/school category. */
export function kidsSpendRows(
  txns: readonly PersonalTxn[],
  catalog: readonly { key: string; label: string }[],
  from: string,
  to: string,
): PersonalTxn[] {
  const keys = new Set(
    catalog
      .filter((c) => KIDS_CATEGORY.test(c.key) || KIDS_CATEGORY.test(c.label))
      .map((c) => c.key),
  );
  return txns.filter(
    (t) =>
      t.kind === 'expense' &&
      t.date >= from &&
      t.date <= to &&
      (Boolean((t as { childId?: unknown }).childId) ||
        (t.category !== null && keys.has(t.category))),
  );
}

function kidsSpendCard(data: AskData, r: AskRecords): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  // This year, built the way the chat's own chips build a period (route.ts `baseQuery`).
  const query = withPeriod(
    { metric: 'sum', period: { from: today, to: today }, periodKey: 'today', assumedPeriod: false },
    'thisYear',
    today,
  );
  const when = periodPhrase(query, data.answer);
  const rows = kidsSpendRows(
    data.answer.data.txns,
    data.answer.data.catalog,
    query.period.from,
    query.period.to,
  );
  const totals = sums(rows.map((t) => ({ amount: t.amount, currency: t.currency })));
  const link = r.kidsScreens
    ? { label: s.openKids, pathname: '/kids', params: {} }
    : { label: s.openTransactions, pathname: '/personal/transactions', params: {} };
  if (!totals.length) return { kind: 'text', text: fill(s.kidsNothing, { when }), link };
  const amount = totals
    .map(([c, v]) => compactMoney(v, c as CurrencyCode, data.answer.locale))
    .join(' + ');
  return {
    kind: 'total',
    text: fill(s.kidsSpend, { amount, when }),
    amounts: totals.map(([currency, v]) => ({ minor: v.toString(), currency })),
    change: null,
    link,
  };
}

function kidsCard(spend: boolean, data: AskData, r: AskRecords, limit: number): AskCard {
  const s = r.strings;
  const today = data.answer.today;
  const children = r.children ?? [];
  if (spend || !children.length) return kidsSpendCard(data, r);
  // A child synced from a newer app may reach a build without the Kids screens: no link then.
  const link = r.kidsScreens ? { label: s.openKids, pathname: '/kids', params: {} } : undefined;
  const rows = sortRows(
    children.flatMap((c) =>
      c.items.flatMap((item) =>
        item.terms
          .filter((t) => t.paidOn === null && daysBetween(today, t.dueDate) <= KIDS_AHEAD_DAYS)
          .map((t): AskDueLine => ({
            key: `${c.id}:${item.id}:${t.id}`,
            title: [c.name, item.name, t.name].filter(Boolean).join(' · '),
            date: t.dueDate,
            inDays: daysBetween(today, t.dueDate),
            minor: t.amount !== null ? t.amount.toString() : null,
            currency: c.currency,
            ...(r.kidsScreens ? { href: href('/kids/[id]', { id: c.id }) } : {}),
          })),
      ),
    ),
  );
  if (!rows.length) return { kind: 'text', text: s.kidsNoneDue, ...(link ? { link } : {}) };
  return {
    kind: 'dated',
    text: fill(s.kidsText, { n: rows.length }),
    rows: rows.slice(0, limit),
    ...(link ? { link } : {}),
  };
}

/**
 * The card for a record question; a plain line when the records were not
 * handed in. `limit` caps a dated list (an export asks for every row).
 */
export function recordsCard(
  request: AskRequest,
  data: AskData,
  limit: number = DATED_LIMIT,
): AskCard {
  const r = data.records;
  if (!r) return { kind: 'text', text: data.strings.noMatchBody };
  switch (request.kind) {
    case 'renewals':
      return renewalsCard(request.renewal, data, r, limit);
    case 'licence':
      return licenceCard(data, r);
    case 'loans':
      return loansCard(data, r, limit);
    case 'subscriptions':
      return subscriptionsCard(data, r, limit);
    case 'dates':
      return datesCard(data, r, limit);
    case 'kids':
      return kidsCard(request.spend === true, data, r, limit);
    default:
      return { kind: 'text', text: data.strings.noMatchBody };
  }
}
