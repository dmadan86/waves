/**
 * The private personal-finance ledger (A48): the shapes the app works in, and
 * the codecs between them and the opaque `data` blob a `personal_records` row
 * carries on the wire.
 *
 * Four record kinds share one table (see PersonalRecord in the schema): a `txn`
 * (an expense or income line), a `recurring` rule that mints txns, a `loan` owed
 * either way, and a monthly `budget` cap. Money is a `bigint` of minor units in
 * the app and a decimal string on the wire, like everywhere else; the decoders
 * are defensive so a malformed blob degrades to a sane default rather than
 * throwing in a list render.
 *
 * FORWARD COMPATIBILITY, AND WHY `carried` EXISTS.
 *
 * These decoders are *total*: every field has a fallback, so a blob written by
 * an older app always reads, and a field added later simply defaults. That is
 * what makes adding a field a one-line change with no migration script.
 *
 * The hazard is the way back out. A decode that keeps only the fields it knows
 * about, followed by an encode, is lossy — and in an app where the same ledger
 * is open on two phones, that is silent data loss caused by nothing worse than
 * one of them being a version behind:
 *
 *     new phone writes  { amount, kind: 'subscription' }
 *     old phone decodes { amount }                       ← `kind` dropped here
 *     old phone edits the note and writes back
 *     → `kind` is now gone, on both phones, for good
 *
 * So each decoder keeps whatever it did not recognise in `carried`, and each
 * encoder writes it back out first — known fields are spread after it, so a
 * carried value can never shadow one this version actually understands. An old
 * app now round-trips a new field instead of deleting it.
 *
 * The rule for anyone adding a field: add it to the interface, to the decoder,
 * to the encoder, AND to that kind's `KNOWN_*` set. Miss the last one and the
 * field is written twice — once by the encoder and once out of `carried` —
 * which still round-trips correctly but keeps a stale copy alive forever.
 */

import type { CurrencyCode } from '../money/currency';
import type { InterestType, LoanEvent, LoanFrequency, LoanKind } from './loanTerms';
import { parseAmount, serialiseAmount, type PersonalRecordKind } from '../sync/protocol';

export type { PersonalRecordKind };

// Stored records without currency were written when the app defaulted to INR.
const LEGACY_CURRENCY = 'INR';

/** An expense leaves the wallet; income comes into it. */
export type TxnKind = 'expense' | 'income';
/**
 * How often a recurring rule fires. Interval multiplies it ("every 2 weeks"),
 * which is what makes fortnightly, quarterly and half-yearly reachable without
 * a case each: `weekly × 2`, `monthly × 3`, `monthly × 6`.
 *
 * `semimonthly` is the exception that earns its own case. Twice a month is not
 * "every N of anything" — the 1st and the 16th are fifteen days apart one way
 * and thirteen to sixteen the other, and a fortnightly rule drifts off the
 * calendar within a year (26 payments, not 24). It is two days of the month, so
 * it is stored as two days of the month: `anchorDate`'s day and `secondDay`.
 */
export type Cadence = 'weekly' | 'semimonthly' | 'monthly' | 'yearly';
/** `borrowed` = money you owe; `lent` = money owed to you. */
export type LoanDirection = 'borrowed' | 'lent';

export interface PersonalTxn {
  readonly id: string;
  readonly kind: TxnKind;
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  readonly category: string | null;
  readonly note: string | null;
  /** YYYY-MM-DD. */
  readonly date: string;
  /** Set when this txn is a repayment on a loan; links the two. */
  readonly loanId: string | null;
  /** Set when a recurring rule minted this txn (idempotency: rule id + date). */
  readonly recurringId: string | null;
  /** Due date used to derive a shared recurring occurrence id. */
  readonly occurrenceDate?: string | null;
  /** How it was paid or received — 'cash', 'instant_transfer' (or the older 'upi'), 'card', 'bank', 'wallet' or
   *  'other'. Absent on entries written before the field existed, and on ones
   *  where nobody said; the ledger's arithmetic never reads it. */
  readonly paymentMethod?: string | null;
  /** Where it happened, as a name ("Phoenix Mall"). Set by the voice agent's
   *  follow-up question; absent otherwise. Never part of any total. */
  readonly place?: string | null;
  /** A work spend to claim back. Never changes a total; it only marks the entry. */
  readonly reimbursable?: boolean;
  /** When the entry was first captured (ISO instant), for a work claim's evidence. Lives in the
   *  blob, so it needs no migration; absent on older entries. Never part of any total. */
  readonly capturedAt?: string | null;
  /** The object key of a receipt photo kept for this entry, in the private
   *  `receipts` bucket under `personal/<owner id>/…`. Only the owner can be
   *  signed a URL for it (r2-sign). Absent when there is none. Lives in the
   *  blob, not a column, so it needs no migration and the server never sees
   *  which entries have one. */
  readonly receiptKey?: string | null;
  /** The investment this entry puts money into (or takes out of). */
  readonly investmentId?: string | null;
  /** The rental property this repair, tax or rent entry belongs to. */
  readonly propertyId?: string | null;
  /** The vehicle this fuel, service, insurance or other vehicle entry belongs to. */
  readonly vehicleId?: string | null;
  /** What sort of vehicle cost it is (fuel, service, ...). Only meaningful with `vehicleId`. */
  readonly vehicleKind?: VehicleExpenseKind | null;
  /** The vehicle's name when this was recorded, so the entry still reads right after the vehicle moves away. */
  readonly vehicleName?: string | null;
  /** The child (Kids) this fee, uniform or class is for. */
  readonly childId?: string | null;
  /** The child's name when this was recorded, so the entry still reads right after the child is removed. */
  readonly childName?: string | null;
  /** What it was for, in the parent's own words ("School fee"): the Kids report groups by it. */
  readonly childFor?: string | null;
  /** Fields from the stored blob this version of the app did not recognise,
   *  kept so that editing a record here never deletes something a newer
   *  version wrote. Re-emitted by the encoder; see the note at the top. */
  readonly carried?: Readonly<Record<string, unknown>>;
}

export interface PersonalRecurring {
  readonly id: string;
  readonly txnKind: TxnKind;
  readonly amount: bigint;
  readonly currency: CurrencyCode;
  readonly category: string | null;
  readonly note: string | null;
  readonly cadence: Cadence;
  /** Every `interval` cadence units (1 = every week/month/year). Ignored by
   *  `semimonthly`, which is twice a month by definition. */
  readonly interval: number;
  /** The month day of the *second* occurrence when `cadence` is `semimonthly`
   *  (the first is `anchorDate`'s day); null for every other cadence. A day past
   *  the end of a short month lands on that month's last day. */
  readonly secondDay: number | null;
  /** First occurrence. */
  readonly anchorDate: string;
  /** The next date this rule is due to fire. Advanced as occurrences post. */
  readonly nextDate: string;
  /** Stop firing after this date; null runs forever. */
  readonly endDate: string | null;
  /** True → mint the txn automatically when due; false → only remind. */
  readonly autoPost: boolean;
  readonly active: boolean;
  /** The investment this rule feeds (an SIP), if any. */
  readonly investmentId?: string | null;
  /** The tenancy this rent rule belongs to, if any. */
  readonly tenancyId?: string | null;
  /** Where this bill is really paid: an http(s) page or a `upi:` link. Opened
   *  by the Bills screen's Pay; the app never moves money itself. */
  readonly payLink?: string | null;
  /** Fields from the stored blob this version of the app did not recognise,
   *  kept so that editing a record here never deletes something a newer
   *  version wrote. Re-emitted by the encoder; see the note at the top. */
  readonly carried?: Readonly<Record<string, unknown>>;
}

/**
 * The group-side half of a loan shared with the other person: the 1:1 group,
 * the one expense that books the debt there, and the two member rows. The loan
 * and that expense are linked by these ids so nothing is counted twice and
 * either side can be found from the other (see `syncedLoan.ts`).
 */
export interface SyncedLoanLink {
  readonly groupId: string;
  readonly expenseId: string;
  readonly myMemberId: string;
  readonly otherMemberId: string;
}

export interface PersonalLoan {
  readonly id: string;
  readonly direction: LoanDirection;
  /** Who the loan is with — a free-text name, not a member id. */
  readonly counterpart: string;
  readonly principal: bigint;
  readonly currency: CurrencyCode;
  readonly note: string | null;
  readonly startDate: string;
  readonly status: 'active' | 'closed';
  /** Set once the loan is shared with the other person as a debt in a 1:1 group. */
  readonly synced?: SyncedLoanLink | null;
  /** How many times the loan has been unshared. Each share books its debt under
   *  an expense id derived from this, because an unshared expense is soft-deleted
   *  and a later write to the same id would not bring it back. Absent means 0. */
  readonly shareSeq?: number;
  /** 'bank' loans carry the terms below; 'friend' loans (the default, and every
   *  loan saved before this existed) are the plain borrowed/lent ledger. */
  readonly kind?: 'friend' | 'bank';
  readonly loanType?: LoanKind;
  readonly lender?: string;
  readonly interestType?: InterestType;
  /** Free text: where the instalment is debited from. */
  readonly autoDebit?: string;
  /** Days before each instalment to remind (0 = on the day). Absent = no reminder. */
  readonly remindDays?: number;
  /** When a one-time (friend) loan is due back. */
  readonly dueDate?: string;
  /** 'atEnd' = no instalments: principal and interest fall due at the end (gold loans). */
  readonly repayment?: 'emi' | 'atEnd';
  /** Prepayments and rate changes, recorded on the loan's timeline. */
  readonly events?: readonly LoanEvent[];
  /** Who else owes this loan, and their share in percent. The forecast counts only mine. */
  readonly coBorrower?: {
    readonly name: string;
    readonly memberId?: string;
    readonly sharePct: number;
  };
  /** Interest per year in basis points (900 = 9%). */
  readonly rateBps?: number;
  readonly tenureMonths?: number;
  readonly frequency?: LoanFrequency;
  /** Fields from the stored blob this version of the app did not recognise,
   *  kept so that editing a record here never deletes something a newer
   *  version wrote. Re-emitted by the encoder; see the note at the top. */
  readonly carried?: Readonly<Record<string, unknown>>;
}

export interface PersonalBudget {
  readonly id: string;
  /** The category this caps, or null for an overall monthly cap. */
  readonly category: string | null;
  readonly limit: bigint;
  readonly currency: CurrencyCode;
  /** Fields from the stored blob this version of the app did not recognise,
   *  kept so that editing a record here never deletes something a newer
   *  version wrote. Re-emitted by the encoder; see the note at the top. */
  readonly carried?: Readonly<Record<string, unknown>>;
}

/** What a private date is about. */
export type DateLabelKind =
  'my_birthday' | 'anniversary' | 'work_anniversary' | 'family_birthday' | 'other';

export const DATE_LABEL_KINDS: readonly DateLabelKind[] = [
  'my_birthday',
  'anniversary',
  'work_anniversary',
  'family_birthday',
  'other',
];

/** A private date: day + month, never a year — except `year` on a work
 *  anniversary, the year the job started, so "N years" can be said. Only the
 *  owner's own devices ever see it. */
export interface PersonalDate {
  readonly id: string;
  readonly label: DateLabelKind;
  /** Whose / what it is; empty for my_birthday and anniversary. */
  readonly name: string;
  readonly day: number;
  readonly month: number;
  readonly year: number | null;
  readonly carried?: Readonly<Record<string, unknown>>;
}

/** Neutral categories. Region examples (SIP, 401(k), ISA, Super, chit fund) are
 *  display hints chosen by country, never part of the stored value. */
export type InvestmentType =
  | 'fund'
  | 'stocks'
  | 'deposit'
  | 'retirement'
  | 'metals'
  | 'bonds'
  | 'insurance_linked'
  | 'crypto'
  | 'savings_group'
  | 'property'
  | 'other';
export const INVESTMENT_TYPES: readonly InvestmentType[] = [
  'fund',
  'stocks',
  'deposit',
  'retirement',
  'metals',
  'bonds',
  'insurance_linked',
  'crypto',
  'savings_group',
  'property',
  'other',
];
export type WealthStatus = 'active' | 'closed';

/** A holding the person tracks. `currentValue` is their own entered figure,
 *  never a computed or advised one. */
export interface PersonalInvestment {
  readonly id: string;
  readonly type: InvestmentType;
  readonly name: string;
  readonly currency: CurrencyCode;
  /** What was already invested before this app tracked it. */
  readonly openingInvested: bigint;
  readonly openingAsOf: string | null;
  readonly currentValue: bigint | null;
  readonly valueAsOf: string | null;
  readonly maturityDate: string | null;
  /** Held in a tax-advantaged account. A label only; nothing is computed from it. */
  readonly taxWrapper?: boolean;
  readonly status: WealthStatus;
  readonly note: string | null;
  readonly carried?: Readonly<Record<string, unknown>>;
}

/** "Flat" and "PG" are display hints for `apartment` and `room`. */
export type PropertyType =
  'house' | 'apartment' | 'room' | 'shop' | 'commercial' | 'land' | 'other';
export const PROPERTY_TYPES: readonly PropertyType[] = [
  'house',
  'apartment',
  'room',
  'shop',
  'commercial',
  'land',
  'other',
];

export type RentFrequency =
  'weekly' | 'fortnightly' | 'monthly' | 'quarterly' | 'yearly' | 'custom';
export const RENT_FREQUENCIES: readonly RentFrequency[] = [
  'weekly',
  'fortnightly',
  'monthly',
  'quarterly',
  'yearly',
  'custom',
];
export const MAINTENANCE_FREQUENCIES = ['monthly', 'quarterly', 'yearly'] as const;
export const CONTACTS_MAX = 10;
export const OCCUPANTS_MAX = 50;
export const CUSTOM_FIELDS_MAX = 30;
export const CUSTOM_KEY_MAX = 40;
export const CUSTOM_VALUE_MAX = 500;
export type MaintenanceFrequency = (typeof MAINTENANCE_FREQUENCIES)[number];

export interface PersonalProperty {
  readonly id: string;
  readonly type: PropertyType;
  readonly name: string;
  readonly locality: string | null;
  readonly currency: CurrencyCode;
  readonly status: WealthStatus;
  readonly note: string | null;
  /** Street address; the older `locality` stays as it was. */
  readonly address?: string | null;
  readonly maintenance?: bigint | null;
  readonly maintenanceFrequency?: MaintenanceFrequency;
  readonly customFields?: readonly { key: string; value: string }[];
  readonly carried?: Readonly<Record<string, unknown>>;
}

/** Who rents a property. Only a name and a phone are kept: no ID numbers. The
 *  advance is a field here, never a txn: it is held money, not income. */
export interface PersonalTenancy {
  readonly id: string;
  readonly propertyId: string;
  readonly unit: string | null;
  readonly tenantName: string;
  readonly tenantPhone: string | null;
  /** The deposit held ("Advance", "Bond", "Security deposit" are display hints). */
  readonly depositHeld: bigint;
  readonly rentFrequency: RentFrequency;
  readonly startDate: string;
  /** Null is open-ended. */
  readonly endDate: string | null;
  readonly escalationPct: number | null;
  readonly status: WealthStatus;
  readonly endedOn: string | null;
  readonly depositReturned: bigint | null;
  /** The part of the advance the landlord kept; counts as income. */
  readonly depositKept: bigint | null;
  readonly note: string | null;
  readonly contacts?: readonly { label: string; phone: string }[];
  readonly occupants?: number | null;
  readonly carried?: Readonly<Record<string, unknown>>;
}

// ───────────────────────────────────────────────── defensive readers ──

const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);
const bool = (v: unknown): boolean => v === true;
const int = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
const money = (v: unknown): bigint => {
  try {
    return parseAmount(String(v ?? '0'));
  } catch {
    return 0n;
  }
};
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const dayOfMonth = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 31 ? v : null;

// ──────────────────────────────────────────────── forward compatibility ──

/** Every key each kind's encoder writes. A key here is understood by this
 *  version and must NOT be carried; a key absent from it is the future's, and
 *  is. Kept beside the codecs so the three move together. */
const KNOWN_TXN = [
  'kind',
  'amount',
  'currency',
  'category',
  'note',
  'date',
  'loanId',
  'recurringId',
  'occurrenceDate',
  'paymentMethod',
  'place',
  'reimbursable',
  'capturedAt',
  'receiptKey',
  'investmentId',
  'propertyId',
  'vehicleId',
  'vehicleKind',
  'vehicleName',
  'childId',
  'childName',
  'childFor',
];
const KNOWN_RECURRING = [
  'txnKind',
  'amount',
  'currency',
  'category',
  'note',
  'cadence',
  'interval',
  'secondDay',
  'anchorDate',
  'nextDate',
  'endDate',
  'autoPost',
  'active',
  'investmentId',
  'tenancyId',
  'payLink',
];
const KNOWN_LOAN = [
  'direction',
  'counterpart',
  'principal',
  'currency',
  'note',
  'startDate',
  'status',
  'synced',
  'shareSeq',
  'kind',
  'loanType',
  'interestType',
  'autoDebit',
  'remindDays',
  'dueDate',
  'repayment',
  'events',
  'coBorrower',
  'lender',
  'rateBps',
  'tenureMonths',
  'frequency',
];
const KNOWN_BUDGET = ['category', 'limit', 'currency'];
const KNOWN_DATE = ['label', 'name', 'day', 'month', 'year'];
const KNOWN_INVESTMENT = [
  'type',
  'name',
  'currency',
  'openingInvested',
  'openingAsOf',
  'currentValue',
  'valueAsOf',
  'maturityDate',
  'taxWrapper',
  'status',
  'note',
];
const KNOWN_PROPERTY = [
  'type',
  'name',
  'locality',
  'currency',
  'status',
  'note',
  'address',
  'maintenance',
  'maintenanceFrequency',
  'customFields',
];
const KNOWN_TENANCY = [
  'propertyId',
  'unit',
  'tenantName',
  'tenantPhone',
  'depositHeld',
  'rentFrequency',
  'startDate',
  'endDate',
  'escalationPct',
  'status',
  'endedOn',
  'depositReturned',
  'depositKept',
  'note',
  'contacts',
  'occupants',
];

export function normaliseContacts(list: unknown): { label: string; phone: string }[] {
  if (!Array.isArray(list)) return [];
  const out: { label: string; phone: string }[] = [];
  for (const item of list) {
    if (out.length >= CONTACTS_MAX) break;
    if (!item || typeof item !== 'object') continue;
    const { label, phone } = item as Record<string, unknown>;
    if (typeof label !== 'string' || typeof phone !== 'string') continue;
    const l = label.trim(),
      p = phone.trim();
    if (!p || l.length > 60 || p.length > 30) continue;
    out.push({ label: l, phone: p });
  }
  return out;
}
export function normaliseCustomFields(list: unknown): { key: string; value: string }[] {
  if (!Array.isArray(list)) return [];
  const out: { key: string; value: string }[] = [];
  for (const item of list) {
    if (out.length >= CUSTOM_FIELDS_MAX) break;
    if (!item || typeof item !== 'object') continue;
    const { key, value } = item as Record<string, unknown>;
    if (typeof key !== 'string' || typeof value !== 'string') continue;
    const k = key.trim(),
      v = value.trim();
    if (!k || k.length > CUSTOM_KEY_MAX || v.length > CUSTOM_VALUE_MAX) continue;
    out.push({ key: k, value: v });
  }
  return out;
}
export function tenancyContacts(t: {
  tenantName: string;
  tenantPhone: string | null;
  contacts?: readonly { label: string; phone: string }[];
}): { label: string; phone: string }[] {
  const contacts = normaliseContacts(t.contacts);
  return contacts.length
    ? contacts
    : t.tenantPhone
      ? [{ label: t.tenantName, phone: t.tenantPhone }]
      : [];
}

/**
 * Whatever the blob holds that this version has no field for.
 *
 * Undefined rather than `{}` when there is nothing, so the common case adds no
 * key to the decoded record and nothing downstream has to special-case an empty
 * object.
 */
function carry(
  data: Record<string, unknown>,
  known: readonly string[],
): Readonly<Record<string, unknown>> | undefined {
  let extra: Record<string, unknown> | undefined;
  for (const key of Object.keys(data)) {
    if (known.includes(key)) continue;
    // `id` is the row's, not the blob's — the decoders take it as an argument.
    // Carrying it would write a second, shadow copy into the payload.
    if (key === 'id') continue;
    extra ??= {};
    extra[key] = data[key];
  }
  return extra;
}

/**
 * The encoded blob, with the unrecognised fields put back.
 *
 * Carried first and known second, so a field this version understands always
 * wins. The alternative — carried last — would let a stale value from a blob
 * overwrite the edit the person just made, which is the bug this whole
 * mechanism exists to prevent, arriving from the other direction.
 */
function withCarried(
  encoded: Record<string, unknown>,
  carried: Readonly<Record<string, unknown>> | undefined,
): Record<string, unknown> {
  return carried ? { ...carried, ...encoded } : encoded;
}

// ─────────────────────────────────────────────────────────── decoders ──

export function decodeTxn(id: string, data: Record<string, unknown>): PersonalTxn {
  const paymentMethod = str(data.paymentMethod);
  const place = str(data.place);
  const reimbursable = data.reimbursable === true;
  const receiptKey = str(data.receiptKey);
  const capturedAt = str(data.capturedAt);
  const investmentId = str(data.investmentId);
  const propertyId = str(data.propertyId);
  const occurrenceDate = str(data.occurrenceDate);
  const vehicleId = str(data.vehicleId);
  const vehicleKind = vehicleId ? oneOf(data.vehicleKind, VEHICLE_EXPENSE_KINDS, 'other') : null;
  const vehicleName = vehicleId ? str(data.vehicleName) : null;
  const childId = str(data.childId);
  const childName = childId ? str(data.childName) : null;
  const childFor = childId ? str(data.childFor) : null;
  return {
    id,
    kind: oneOf(data.kind, ['expense', 'income'] as const, 'expense'),
    amount: money(data.amount),
    currency: str(data.currency) ?? LEGACY_CURRENCY,
    category: str(data.category),
    note: str(data.note),
    date: str(data.date) ?? '',
    loanId: str(data.loanId),
    recurringId: str(data.recurringId),
    ...(occurrenceDate !== null ? { occurrenceDate } : {}),
    // Only when the blob has one, so an entry without it decodes exactly as it
    // did before the field existed.
    ...(paymentMethod !== null ? { paymentMethod } : {}),
    ...(place !== null ? { place } : {}),
    ...(reimbursable ? { reimbursable } : {}),
    ...(capturedAt !== null ? { capturedAt } : {}),
    ...(receiptKey !== null ? { receiptKey } : {}),
    ...(investmentId !== null ? { investmentId } : {}),
    ...(propertyId !== null ? { propertyId } : {}),
    ...(vehicleId !== null
      ? { vehicleId, vehicleKind, ...(vehicleName ? { vehicleName } : {}) }
      : {}),
    ...(childId !== null
      ? { childId, ...(childName ? { childName } : {}), ...(childFor ? { childFor } : {}) }
      : {}),
    carried: carry(data, KNOWN_TXN),
  };
}

export function decodeRecurring(id: string, data: Record<string, unknown>): PersonalRecurring {
  const anchor = str(data.anchorDate) ?? '';
  return {
    id,
    txnKind: oneOf(data.txnKind, ['expense', 'income'] as const, 'expense'),
    amount: money(data.amount),
    currency: str(data.currency) ?? LEGACY_CURRENCY,
    category: str(data.category),
    note: str(data.note),
    cadence: oneOf(
      data.cadence,
      ['weekly', 'semimonthly', 'monthly', 'yearly'] as const,
      'monthly',
    ),
    interval: int(data.interval, 1),
    // A day outside 1–31 is not a day of any month, so it degrades to "no
    // second day" and the rule reads as an ordinary monthly one rather than
    // firing on a date that cannot exist.
    secondDay: dayOfMonth(data.secondDay),
    anchorDate: anchor,
    nextDate: str(data.nextDate) ?? anchor,
    endDate: str(data.endDate),
    autoPost: bool(data.autoPost),
    active: data.active === undefined ? true : bool(data.active),
    ...(str(data.investmentId) !== null ? { investmentId: str(data.investmentId) } : {}),
    ...(str(data.tenancyId) !== null ? { tenancyId: str(data.tenancyId) } : {}),
    ...(str(data.payLink) !== null ? { payLink: str(data.payLink) } : {}),
    carried: carry(data, KNOWN_RECURRING),
  };
}

/** The link, or null unless all four ids are present strings (a half link is no link). */
function decodeSyncedLink(raw: unknown): SyncedLoanLink | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const link = raw as Record<string, unknown>;
  const { groupId, expenseId, myMemberId, otherMemberId } = link;
  if (
    typeof groupId !== 'string' ||
    typeof expenseId !== 'string' ||
    typeof myMemberId !== 'string' ||
    typeof otherMemberId !== 'string' ||
    !groupId ||
    !expenseId ||
    !myMemberId ||
    !otherMemberId
  ) {
    return null;
  }
  return { groupId, expenseId, myMemberId, otherMemberId };
}

export function decodeLoan(id: string, data: Record<string, unknown>): PersonalLoan {
  const synced = decodeSyncedLink(data.synced);
  // A `synced` value this version cannot read (a newer shape) is kept verbatim.
  const unread = synced === null && data.synced != null ? { synced: data.synced } : null;
  const carried = carry(data, KNOWN_LOAN);
  return {
    id,
    direction: oneOf(data.direction, ['borrowed', 'lent'] as const, 'borrowed'),
    counterpart: str(data.counterpart) ?? '',
    principal: money(data.principal),
    currency: str(data.currency) ?? LEGACY_CURRENCY,
    note: str(data.note),
    startDate: str(data.startDate) ?? '',
    status: oneOf(data.status, ['active', 'closed'] as const, 'active'),
    synced,
    ...(typeof data.shareSeq === 'number' && Number.isInteger(data.shareSeq) && data.shareSeq > 0
      ? { shareSeq: data.shareSeq }
      : {}),
    ...decodeLoanTerms(data),
    carried: unread ? { ...carried, ...unread } : carried,
  };
}

const LOAN_KIND_VALUES = [
  'home',
  'personal',
  'vehicle',
  'education',
  'gold',
  'business',
  'other',
] as const;
const LOAN_FREQUENCY_VALUES = ['monthly', 'quarterly', 'halfyearly', 'yearly'] as const;

function decodeLoanExtras(data: Record<string, unknown>): Partial<PersonalLoan> {
  const events: LoanEvent[] = [];
  for (const e of Array.isArray(data.events) ? data.events : []) {
    const r = (e ?? {}) as Record<string, unknown>;
    const id = str(r.id);
    const date = str(r.date);
    if (!id || !date) continue;
    if (r.type === 'prepay')
      events.push({
        id,
        date,
        type: 'prepay',
        amount: money(r.amount),
        mode: oneOf(r.mode, ['tenure', 'emi'] as const, 'tenure'),
      });
    else if (r.type === 'rate' && typeof r.rateBps === 'number' && r.rateBps >= 0)
      events.push({
        id,
        date,
        type: 'rate',
        rateBps: r.rateBps,
        mode: oneOf(r.mode, ['emi', 'tenure'] as const, 'emi'),
      });
  }
  const co = (data.coBorrower ?? {}) as Record<string, unknown>;
  const coName = str(co.name);
  const sharePct = typeof co.sharePct === 'number' ? co.sharePct : NaN;
  return {
    ...(events.length ? { events } : {}),
    ...(coName && sharePct >= 0 && sharePct <= 100
      ? {
          coBorrower: {
            name: coName,
            ...(str(co.memberId) ? { memberId: str(co.memberId) as string } : {}),
            sharePct,
          },
        }
      : {}),
  };
}

function decodeLoanTerms(data: Record<string, unknown>): Partial<PersonalLoan> {
  const whole = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : undefined;
  const loanType = oneOf(data.loanType, LOAN_KIND_VALUES, undefined as never);
  const interestType = oneOf(data.interestType, ['reducing', 'flat'] as const, undefined as never);
  const autoDebit = str(data.autoDebit) ?? undefined;
  const frequency = oneOf(data.frequency, LOAN_FREQUENCY_VALUES, undefined as never);
  const rateBps =
    typeof data.rateBps === 'number' && data.rateBps >= 0 && Number.isInteger(data.rateBps)
      ? data.rateBps
      : undefined;
  const tenureMonths = whole(data.tenureMonths);
  const lender = str(data.lender) ?? undefined;
  return {
    kind: data.kind === 'bank' ? ('bank' as const) : ('friend' as const),
    ...(loanType ? { loanType } : {}),
    ...(interestType ? { interestType } : {}),
    ...(autoDebit ? { autoDebit } : {}),
    ...(typeof data.remindDays === 'number' &&
    Number.isInteger(data.remindDays) &&
    data.remindDays >= 0
      ? { remindDays: data.remindDays }
      : {}),
    ...(str(data.dueDate) ? { dueDate: str(data.dueDate) as string } : {}),
    ...(data.repayment === 'atEnd' ? { repayment: 'atEnd' as const } : {}),
    ...decodeLoanExtras(data),
    ...(frequency ? { frequency } : {}),
    ...(rateBps !== undefined ? { rateBps } : {}),
    ...(tenureMonths ? { tenureMonths } : {}),
    ...(lender ? { lender } : {}),
  };
}

export function decodeBudget(id: string, data: Record<string, unknown>): PersonalBudget {
  return {
    id,
    category: str(data.category),
    limit: money(data.limit),
    currency: str(data.currency) ?? LEGACY_CURRENCY,
    carried: carry(data, KNOWN_BUDGET),
  };
}

/** Total like the rest: an impossible day/month reads as 1 Jan rather than throwing. */
export function decodeDate(id: string, data: Record<string, unknown>): PersonalDate {
  const month =
    typeof data.month === 'number' && data.month >= 1 && data.month <= 12
      ? Math.floor(data.month)
      : 1;
  const day = dayOfMonth(data.day) ?? 1;
  return {
    id,
    label: oneOf(data.label, DATE_LABEL_KINDS, 'other'),
    name: str(data.name) ?? '',
    day,
    month,
    year:
      typeof data.year === 'number' && Number.isInteger(data.year) && data.year > 1900
        ? data.year
        : null,
    carried: carry(data, KNOWN_DATE),
  };
}

const moneyOrNull = (v: unknown): bigint | null => (v == null || v === '' ? null : money(v));

export function decodeInvestment(id: string, data: Record<string, unknown>): PersonalInvestment {
  return {
    id,
    type: oneOf(data.type, INVESTMENT_TYPES, 'other'),
    name: str(data.name) ?? '',
    // No country default: the screen falls back to the profile currency.
    currency: str(data.currency) ?? '',
    openingInvested: money(data.openingInvested),
    openingAsOf: str(data.openingAsOf),
    currentValue: moneyOrNull(data.currentValue),
    valueAsOf: str(data.valueAsOf),
    maturityDate: str(data.maturityDate),
    ...(data.taxWrapper === true ? { taxWrapper: true } : {}),
    status: oneOf(data.status, ['active', 'closed'] as const, 'active'),
    note: str(data.note),
    carried: carry(data, KNOWN_INVESTMENT),
  };
}

export function decodeProperty(id: string, data: Record<string, unknown>): PersonalProperty {
  return {
    id,
    type: oneOf(data.type, PROPERTY_TYPES, 'other'),
    name: str(data.name) ?? '',
    locality: str(data.locality),
    currency: str(data.currency) ?? '',
    status: oneOf(data.status, ['active', 'closed'] as const, 'active'),
    note: str(data.note),
    address: str(data.address),
    maintenance: moneyOrNull(data.maintenance),
    maintenanceFrequency: oneOf(data.maintenanceFrequency, MAINTENANCE_FREQUENCIES, 'monthly'),
    customFields: normaliseCustomFields(data.customFields),
    carried: carry(data, KNOWN_PROPERTY),
  };
}

export function decodeTenancy(id: string, data: Record<string, unknown>): PersonalTenancy {
  const pct = data.escalationPct;
  return {
    id,
    propertyId: str(data.propertyId) ?? '',
    unit: str(data.unit),
    tenantName: str(data.tenantName) ?? '',
    tenantPhone: str(data.tenantPhone),
    depositHeld: money(data.depositHeld),
    rentFrequency: oneOf(data.rentFrequency, RENT_FREQUENCIES, 'monthly'),
    startDate: str(data.startDate) ?? '',
    endDate: str(data.endDate),
    escalationPct: typeof pct === 'number' && Number.isFinite(pct) && pct > 0 ? pct : null,
    status: oneOf(data.status, ['active', 'closed'] as const, 'active'),
    endedOn: str(data.endedOn),
    depositReturned: moneyOrNull(data.depositReturned),
    depositKept: moneyOrNull(data.depositKept),
    note: str(data.note),
    contacts: normaliseContacts(data.contacts),
    occupants:
      typeof data.occupants === 'number' &&
      Number.isInteger(data.occupants) &&
      data.occupants >= 0 &&
      data.occupants <= OCCUPANTS_MAX
        ? data.occupants
        : null,
    carried: carry(data, KNOWN_TENANCY),
  };
}

// ─────────────────────────────────────────────────────────── encoders ──
// The `data` blob for an upsert payload. Money is serialised to a decimal
// string; nulls are kept explicit so an edit that clears a field really clears
// it in the mirror overlay.

export function encodeTxn(txn: Omit<PersonalTxn, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      kind: txn.kind,
      amount: serialiseAmount(txn.amount),
      currency: txn.currency,
      category: txn.category,
      note: txn.note,
      date: txn.date,
      loanId: txn.loanId,
      recurringId: txn.recurringId,
      ...(txn.occurrenceDate ? { occurrenceDate: txn.occurrenceDate } : {}),
      // Written only when set, so an entry that never had one stays byte-for-byte
      // the blob it always was.
      paymentMethod: txn.paymentMethod ?? null,
      place: txn.place ?? null,
      reimbursable: !!txn.reimbursable,
      receiptKey: txn.receiptKey ?? null,
      // Only when set, so an entry that never had one stays byte-for-byte the blob it was.
      ...(txn.capturedAt ? { capturedAt: txn.capturedAt } : {}),
      ...(txn.investmentId ? { investmentId: txn.investmentId } : {}),
      ...(txn.propertyId ? { propertyId: txn.propertyId } : {}),
      ...(txn.vehicleId
        ? {
            vehicleId: txn.vehicleId,
            vehicleKind: txn.vehicleKind ?? 'other',
            ...(txn.vehicleName ? { vehicleName: txn.vehicleName } : {}),
          }
        : {}),
      ...(txn.childId
        ? {
            childId: txn.childId,
            ...(txn.childName ? { childName: txn.childName } : {}),
            ...(txn.childFor ? { childFor: txn.childFor } : {}),
          }
        : {}),
    },
    txn.carried,
  );
}

export function encodeRecurring(rule: Omit<PersonalRecurring, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      txnKind: rule.txnKind,
      amount: serialiseAmount(rule.amount),
      currency: rule.currency,
      category: rule.category,
      note: rule.note,
      cadence: rule.cadence,
      interval: rule.interval,
      secondDay: rule.secondDay,
      anchorDate: rule.anchorDate,
      nextDate: rule.nextDate,
      endDate: rule.endDate,
      autoPost: rule.autoPost,
      active: rule.active,
      ...(rule.investmentId ? { investmentId: rule.investmentId } : {}),
      ...(rule.tenancyId ? { tenancyId: rule.tenancyId } : {}),
      ...(rule.payLink ? { payLink: rule.payLink } : {}),
    },
    rule.carried,
  );
}

export function encodeLoan(loan: Omit<PersonalLoan, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      direction: loan.direction,
      counterpart: loan.counterpart,
      principal: serialiseAmount(loan.principal),
      currency: loan.currency,
      note: loan.note,
      startDate: loan.startDate,
      status: loan.status,
      ...(loan.synced ? { synced: loan.synced } : {}),
      ...(loan.shareSeq ? { shareSeq: loan.shareSeq } : {}),
      ...(loan.kind === 'bank' ? { kind: 'bank' } : {}),
      ...(loan.loanType ? { loanType: loan.loanType } : {}),
      ...(loan.interestType ? { interestType: loan.interestType } : {}),
      ...(loan.autoDebit ? { autoDebit: loan.autoDebit } : {}),
      ...(loan.remindDays !== undefined ? { remindDays: loan.remindDays } : {}),
      ...(loan.dueDate ? { dueDate: loan.dueDate } : {}),
      ...(loan.repayment === 'atEnd' ? { repayment: 'atEnd' } : {}),
      ...(loan.events?.length
        ? {
            events: loan.events.map((e) =>
              e.type === 'prepay' ? { ...e, amount: serialiseAmount(e.amount) } : e,
            ),
          }
        : {}),
      ...(loan.coBorrower ? { coBorrower: loan.coBorrower } : {}),
      ...(loan.lender ? { lender: loan.lender } : {}),
      ...(loan.rateBps !== undefined ? { rateBps: loan.rateBps } : {}),
      ...(loan.tenureMonths ? { tenureMonths: loan.tenureMonths } : {}),
      ...(loan.frequency ? { frequency: loan.frequency } : {}),
    },
    loan.carried,
  );
}

export function encodeBudget(budget: Omit<PersonalBudget, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      category: budget.category,
      limit: serialiseAmount(budget.limit),
      currency: budget.currency,
    },
    budget.carried,
  );
}

export function encodeDate(d: Omit<PersonalDate, 'id'>): Record<string, unknown> {
  return withCarried(
    { label: d.label, name: d.name, day: d.day, month: d.month, year: d.year },
    d.carried,
  );
}

const serialiseOrNull = (v: bigint | null): string | null =>
  v === null ? null : serialiseAmount(v);

export function encodeInvestment(i: Omit<PersonalInvestment, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      type: i.type,
      name: i.name,
      currency: i.currency,
      openingInvested: serialiseAmount(i.openingInvested),
      openingAsOf: i.openingAsOf,
      currentValue: serialiseOrNull(i.currentValue),
      valueAsOf: i.valueAsOf,
      maturityDate: i.maturityDate,
      ...(i.taxWrapper ? { taxWrapper: true } : {}),
      status: i.status,
      note: i.note,
    },
    i.carried,
  );
}

export function encodeProperty(p: Omit<PersonalProperty, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      type: p.type,
      name: p.name,
      locality: p.locality,
      currency: p.currency,
      status: p.status,
      note: p.note,
      ...(p.address ? { address: p.address } : {}),
      maintenance: p.maintenance ? serialiseAmount(p.maintenance) : null,
      maintenanceFrequency: p.maintenanceFrequency ?? 'monthly',
      customFields: normaliseCustomFields(p.customFields),
    },
    p.carried,
  );
}

export function encodeTenancy(t: Omit<PersonalTenancy, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      propertyId: t.propertyId,
      unit: t.unit,
      tenantName: t.tenantName,
      tenantPhone: t.contacts?.length
        ? (normaliseContacts(t.contacts)[0]?.phone ?? t.tenantPhone)
        : t.tenantPhone,
      contacts: normaliseContacts(t.contacts),
      occupants: t.occupants ?? null,
      depositHeld: serialiseAmount(t.depositHeld),
      rentFrequency: t.rentFrequency,
      startDate: t.startDate,
      endDate: t.endDate,
      escalationPct: t.escalationPct,
      status: t.status,
      endedOn: t.endedOn,
      depositReturned: serialiseOrNull(t.depositReturned),
      depositKept: serialiseOrNull(t.depositKept),
      note: t.note,
    },
    t.carried,
  );
}

// ─────────────────────────────────────────────────────────── vehicles ──
// Generic names throughout: regional words (PUC, MOT, rego) are display hints
// chosen by country in the app, never stored.

export type VehicleType = 'car' | 'bike' | 'scooter' | 'three_wheeler' | 'truck' | 'other';
export const VEHICLE_TYPES: readonly VehicleType[] = [
  'car',
  'bike',
  'scooter',
  'three_wheeler',
  'truck',
  'other',
];
export type FuelType = 'petrol' | 'diesel' | 'cng' | 'electric' | 'hybrid' | 'other';
export const FUEL_TYPES: readonly FuelType[] = [
  'petrol',
  'diesel',
  'cng',
  'electric',
  'hybrid',
  'other',
];
export type RenewalKind =
  | 'insurance'
  | 'emission_test'
  | 'service'
  | 'road_tax'
  | 'registration'
  | 'inspection'
  | 'permit'
  | 'other';
export const RENEWAL_KINDS: readonly RenewalKind[] = [
  'insurance',
  'emission_test',
  'service',
  'road_tax',
  'registration',
  'inspection',
  'permit',
  'other',
];
export type VehicleExpenseKind =
  'fuel' | 'service' | 'insurance' | 'tax' | 'toll_parking' | 'repair' | 'other';
export const VEHICLE_EXPENSE_KINDS: readonly VehicleExpenseKind[] = [
  'fuel',
  'service',
  'insurance',
  'tax',
  'toll_parking',
  'repair',
  'other',
];

export const DEFAULT_REMIND_DAYS = 15;
export const MAX_CUSTOM_FIELDS = 20;
export const MAX_CUSTOM_KEY = 40;
export const MAX_CUSTOM_VALUE = 200;
export const MAX_RENEWALS = 30;

export interface CustomField {
  readonly key: string;
  readonly value: string;
}

/** Trimmed, length-capped, blank keys dropped, at most MAX_CUSTOM_FIELDS. Tolerant of any input. */
export function cleanCustomFields(v: unknown): CustomField[] {
  if (!Array.isArray(v)) return [];
  const out: CustomField[] = [];
  for (const f of v as Record<string, unknown>[]) {
    const key = typeof f?.key === 'string' ? f.key.trim().slice(0, MAX_CUSTOM_KEY) : '';
    const value = typeof f?.value === 'string' ? f.value.trim().slice(0, MAX_CUSTOM_VALUE) : '';
    if (key) out.push({ key, value });
    if (out.length >= MAX_CUSTOM_FIELDS) break;
  }
  return out;
}

export interface VehicleRenewal {
  /** Stable within the vehicle, so a reminder keeps its id when the date moves. */
  readonly id: string;
  readonly kind: RenewalKind;
  readonly label: string | null;
  /** YYYY-MM-DD. */
  readonly dueDate: string;
  readonly remindDaysBefore: number;
  readonly policyNumber: string | null;
  readonly provider: string | null;
  /**
   * What it costs (an insurance premium, a service bill), in minor units (paise, cents) of the
   * vehicle's currency. Optional: rows written before this field existed read back as null.
   */
  readonly amount: number | null;
}

/** A non-negative whole number of minor units, or null: anything else (a string, a fraction, NaN) is dropped. */
const renewalAmount = (v: unknown): number | null =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const cleanRenewals = (v: unknown): VehicleRenewal[] => {
  if (!Array.isArray(v)) return [];
  const out: VehicleRenewal[] = [];
  for (const r of v as Record<string, unknown>[]) {
    const id = str(r?.id);
    const dueDate = str(r?.dueDate);
    if (!id || !dueDate || !ISO_DAY.test(dueDate)) continue;
    const days = r.remindDaysBefore;
    out.push({
      id,
      kind: oneOf(r.kind, RENEWAL_KINDS, 'other'),
      label: str(r.label)?.slice(0, 60) ?? null,
      dueDate,
      remindDaysBefore:
        typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 365
          ? days
          : DEFAULT_REMIND_DAYS,
      policyNumber: str(r.policyNumber)?.slice(0, 60) ?? null,
      provider: str(r.provider)?.slice(0, 60) ?? null,
      amount: renewalAmount(r.amount),
    });
    if (out.length >= MAX_RENEWALS) break;
  }
  return out;
};

export interface PersonalVehicle {
  readonly id: string;
  readonly type: VehicleType;
  readonly name: string;
  readonly registration: string | null;
  readonly makeModel: string | null;
  readonly year: number | null;
  readonly fuel: FuelType;
  readonly currency: CurrencyCode;
  readonly status: 'active' | 'sold';
  /** In the person's own unit (km or miles); never converted. */
  readonly odometer: number | null;
  readonly notes: string | null;
  readonly customFields: readonly CustomField[];
  readonly renewals: readonly VehicleRenewal[];
  /** Where it was before it moved here ("Personal" or a space name), so the page can say where earlier expenses are. */
  readonly movedFrom?: string | null;
  readonly carried?: Readonly<Record<string, unknown>>;
}

/** A driving licence belongs to the person, not to a vehicle; it may list the vehicles it covers. */
export interface PersonalLicence {
  readonly id: string;
  readonly holderName: string;
  readonly number: string | null;
  readonly licenceClass: string | null;
  /** YYYY-MM-DD. */
  readonly expiry: string | null;
  readonly remindDaysBefore: number;
  readonly vehicleIds: readonly string[];
  readonly carried?: Readonly<Record<string, unknown>>;
}

const KNOWN_VEHICLE = [
  'type',
  'name',
  'registration',
  'makeModel',
  'year',
  'fuel',
  'currency',
  'status',
  'odometer',
  'notes',
  'customFields',
  'renewals',
  'movedFrom',
];
const KNOWN_LICENCE = [
  'holderName',
  'number',
  'licenceClass',
  'expiry',
  'remindDaysBefore',
  'vehicleIds',
];

const nonNegInt = (v: unknown): number | null =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;

export function decodeVehicle(id: string, data: Record<string, unknown>): PersonalVehicle {
  const year = nonNegInt(data.year);
  return {
    id,
    type: oneOf(data.type, VEHICLE_TYPES, 'other'),
    name: str(data.name) ?? '',
    registration: str(data.registration),
    makeModel: str(data.makeModel),
    year: year !== null && year >= 1900 && year <= 2200 ? year : null,
    fuel: oneOf(data.fuel, FUEL_TYPES, 'other'),
    currency: str(data.currency) ?? '',
    status: oneOf(data.status, ['active', 'sold'] as const, 'active'),
    odometer: nonNegInt(data.odometer),
    notes: str(data.notes),
    customFields: cleanCustomFields(data.customFields),
    renewals: cleanRenewals(data.renewals),
    ...(str(data.movedFrom) ? { movedFrom: str(data.movedFrom)?.slice(0, 80) } : {}),
    carried: carry(data, KNOWN_VEHICLE),
  };
}

export function encodeVehicle(v: Omit<PersonalVehicle, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      type: v.type,
      name: v.name,
      registration: v.registration,
      makeModel: v.makeModel,
      year: v.year,
      fuel: v.fuel,
      currency: v.currency,
      status: v.status,
      odometer: v.odometer,
      notes: v.notes,
      customFields: cleanCustomFields(v.customFields),
      renewals: cleanRenewals(v.renewals),
      ...(v.movedFrom ? { movedFrom: v.movedFrom } : {}),
    },
    v.carried,
  );
}

export function decodeLicence(id: string, data: Record<string, unknown>): PersonalLicence {
  const expiry = str(data.expiry);
  const days = data.remindDaysBefore;
  return {
    id,
    holderName: str(data.holderName) ?? '',
    number: str(data.number),
    licenceClass: str(data.licenceClass),
    expiry: expiry && ISO_DAY.test(expiry) ? expiry : null,
    remindDaysBefore:
      typeof days === 'number' && Number.isInteger(days) && days >= 0 && days <= 365
        ? days
        : DEFAULT_REMIND_DAYS,
    vehicleIds: Array.isArray(data.vehicleIds)
      ? (data.vehicleIds as unknown[]).filter((x): x is string => typeof x === 'string' && !!x)
      : [],
    carried: carry(data, KNOWN_LICENCE),
  };
}

export function encodeLicence(l: Omit<PersonalLicence, 'id'>): Record<string, unknown> {
  return withCarried(
    {
      holderName: l.holderName,
      number: l.number,
      licenceClass: l.licenceClass,
      expiry: l.expiry,
      remindDaysBefore: l.remindDaysBefore,
      vehicleIds: [...l.vehicleIds],
    },
    l.carried,
  );
}
