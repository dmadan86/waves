import { computeNetBalances } from '../balances/balances';
import {
  SettlementStatus,
  type ExpenseSnapshot,
  type NetBalances,
  type SettlementSnapshot,
} from '../balances/types';
import { simplify, type Transfer } from '../simplify/simplify';
import type { CurrencyCode } from '../money/currency';
import { compareHlc } from './hlc';
import {
  payerField,
  shareField,
  resolveClaims,
  settlementStatus,
  sharesOf,
  payersOf,
  SHARED_SCHEMA_VERSION,
} from './shared';
import type { Field, RecordState, Store } from './merge';

export interface ExpenseInput {
  readonly id: string;
  readonly description: string;
  readonly category?: string;
  readonly date: string;
  readonly currency: CurrencyCode;
  readonly amount: bigint;
  readonly splitType?: string;
  readonly splitParams?: unknown;
  readonly notes?: string;
  readonly paymentMethod?: string;
  readonly receiptKey?: string;
  readonly payers: Readonly<Record<string, bigint>>;
  readonly shares: Readonly<Record<string, bigint>>;
}

const total = (values: Readonly<Record<string, bigint>>): bigint =>
  Object.values(values).reduce((sum, value) => sum + value, 0n);

/** Flatten a server-shaped expense into fields accepted by an E2EE expense record. */
export function expenseRecordData(e: ExpenseInput): Record<string, unknown> {
  if (total(e.payers) !== e.amount || total(e.shares) !== e.amount)
    throw new RangeError('Expense payers and shares must each sum to amount');
  if ([...Object.values(e.payers), ...Object.values(e.shares)].some((n) => n < 0n))
    throw new RangeError('Expense payers and shares cannot be negative');
  const data: Record<string, unknown> = {
    v: SHARED_SCHEMA_VERSION,
    description: e.description,
    expenseDate: e.date,
    currency: e.currency,
    amount: e.amount,
  };
  for (const [key, value] of Object.entries({
    category: e.category,
    splitType: e.splitType,
    splitParams: e.splitParams,
    notes: e.notes,
    paymentMethod: e.paymentMethod,
    receiptKey: e.receiptKey,
  }))
    if (value !== undefined) data[key] = value;
  for (const [member, value] of Object.entries(e.shares))
    if (value !== 0n) data[shareField(member)] = value;
  for (const [member, value] of Object.entries(e.payers))
    if (value !== 0n) data[payerField(member)] = value;
  return data;
}

export interface SettlementInput {
  readonly from_member_id: string;
  readonly to_member_id: string;
  readonly currency: CurrencyCode;
  readonly amount: bigint;
  readonly date: string;
  readonly method?: string;
  readonly note?: string;
  readonly status?: SettlementStatus | string;
}

export function statusFlagData(status: SettlementStatus | string): Record<string, true> {
  return { [`st_${status}`]: true };
}

export function settlementRecordData(s: SettlementInput): Record<string, unknown> {
  return {
    v: SHARED_SCHEMA_VERSION,
    from_member_id: s.from_member_id,
    to_member_id: s.to_member_id,
    currency: s.currency,
    amount: s.amount,
    date: s.date,
    ...(s.method === undefined ? {} : { method: s.method }),
    ...(s.note === undefined ? {} : { note: s.note }),
    ...statusFlagData(s.status ?? SettlementStatus.Initiated),
  };
}

export function memberClaimRecordData(input: {
  ghostId: string;
  account: string;
  displayName: string;
}): Record<string, unknown> {
  return { v: SHARED_SCHEMA_VERSION, ...input };
}

const liveField = (rec: RecordState, field: Field | undefined): field is Field =>
  !!field &&
  rec.createdBy !== '' &&
  (rec.deleted === undefined || compareHlc(field[1], rec.deleted) > 0);
const value = (rec: RecordState, key: string): unknown => {
  const field = rec.fields[key];
  return liveField(rec, field) ? field[0] : undefined;
};
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
// A peer may write integer minor units as a plain number; both read the same.
const amountOf = (v: unknown): bigint | null => {
  const n = typeof v === 'number' && Number.isSafeInteger(v) ? BigInt(v) : v;
  return typeof n === 'bigint' && n >= 0n ? n : null;
};
const sumMap = (map: Map<string, bigint>, key: string, amount: bigint): void => {
  map.set(key, (map.get(key) ?? 0n) + amount);
};
const claimedMap = (
  source: Map<string, bigint>,
  who: (member: string) => string,
): Record<string, bigint> => {
  const out = new Map<string, bigint>();
  for (const [member, amount] of source) sumMap(out, who(member), amount);
  return Object.fromEntries(out);
};
const fallbackInstant = (rec: RecordState): string => {
  const wall = rec.createdHlc ? Number(rec.createdHlc.slice(0, rec.createdHlc.indexOf(':'))) : 0;
  return new Date(Number.isFinite(wall) && wall > 0 ? wall : 0).toISOString();
};

/** Read valid, live E2EE money records as server-shaped balance snapshots. */
export function storeToSnapshots(store: Store): {
  expenses: ExpenseSnapshot[];
  settlements: SettlementSnapshot[];
} {
  const claims = resolveClaims(store);
  const who = (member: string): string => claims.get(member) ?? member;
  const expenses: ExpenseSnapshot[] = [];
  const settlements: SettlementSnapshot[] = [];
  for (const rec of Object.values(store)) {
    if (rec.kind === 'expense') {
      if (!Object.values(rec.fields).some((field) => liveField(rec, field))) continue;
      const currency = value(rec, 'currency');
      const amount = amountOf(value(rec, 'amount'));
      const date = value(rec, 'expenseDate') ?? value(rec, 'date');
      const rawShares = sharesOf(rec);
      const rawPayers = payersOf(rec);
      if (typeof currency !== 'string' || amount === null || !isDate(date)) continue;
      // Avoid interpreting a malformed or partially merged peer record as money.
      if ([...rawShares.values(), ...rawPayers.values()].some((n) => n < 0n)) continue;
      // Two phones editing one bill at once can leave shares that do not add up: show no money from it
      // (as if not yet resolved) rather than invent debt; the next edit makes it whole again.
      const sum = (m: Map<string, bigint>): bigint => [...m.values()].reduce((a, b) => a + b, 0n);
      if (sum(rawShares) !== amount || sum(rawPayers) !== amount) continue;
      expenses.push({
        id: rec.id,
        currency,
        amount,
        date,
        shares: claimedMap(rawShares, who),
        payers: claimedMap(rawPayers, who),
      });
    } else if (rec.kind === 'settlement') {
      if (!Object.values(rec.fields).some((field) => liveField(rec, field))) continue;
      const from = value(rec, 'from_member_id') ?? value(rec, 'from');
      const to = value(rec, 'to_member_id') ?? value(rec, 'to');
      const currency = value(rec, 'currency');
      const amount = amountOf(value(rec, 'amount'));
      const rawDate = value(rec, 'date');
      if (
        typeof from !== 'string' ||
        typeof to !== 'string' ||
        typeof currency !== 'string' ||
        amount === null
      )
        continue;
      const status = settlementStatus(rec) as SettlementStatus;
      if (!Object.values(SettlementStatus).includes(status)) continue;
      const at =
        typeof rawDate === 'string' && !Number.isNaN(Date.parse(rawDate))
          ? new Date(rawDate).toISOString()
          : fallbackInstant(rec);
      settlements.push({ id: rec.id, from: who(from), to: who(to), currency, amount, status, at });
    }
  }
  return { expenses, settlements };
}

export function familyBalances(store: Store): NetBalances {
  const snapshots = storeToSnapshots(store);
  return computeNetBalances(snapshots.expenses, snapshots.settlements);
}

export function familySettleUp(store: Store): Transfer[] {
  return simplify(familyBalances(store));
}
