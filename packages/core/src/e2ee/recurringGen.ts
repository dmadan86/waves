import { compareHlc } from './hlc';
import { materialise, type Field, type PutOp, type RecordState, type Store } from './merge';
import { sharesOf, payersOf, shareField, payerField, SHARED_SCHEMA_VERSION } from './shared';
import { dueOccurrences, isRealDate, RECURRING_CATCH_UP_CAP } from '../group/recurring';
import type { Cadence } from '../personal/types';
import { recurringOccurrenceId, isSharedOccurrenceId } from '../personal/compute';

export function localDate(nowMs: number, tzOffsetMinutes: number): string {
  return new Date(nowMs + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

export interface FamilyRecurringRule {
  id: string;
  createdBy: string;
  description: string;
  category: string | null;
  currency: string;
  amount: bigint;
  splitType: unknown;
  splitParams: unknown;
  notes: string | null;
  cadence: Cadence;
  interval: number;
  secondDay: number | null;
  anchorDate: string;
  nextDate: string;
  endDate: string | null;
  status: 'active' | 'paused' | 'stopped';
  lastGeneratedOn: string | null;
  shares: ReadonlyMap<string, bigint>;
  payers: ReadonlyMap<string, bigint>;
}

const aliveValue = (r: RecordState, k: string): unknown => {
  const f = r.fields[k];
  return f && (!r.deleted || compareHlc(f[1], r.deleted) > 0) ? f[0] : undefined;
};
const dateOrNull = (x: unknown): x is string | null =>
  x === null || (typeof x === 'string' && isRealDate(x));
const sum = (m: ReadonlyMap<string, bigint>) => [...m.values()].reduce((a, b) => a + b, 0n);
const amountOf = (x: unknown): bigint | null =>
  typeof x === 'bigint' && x > 0n
    ? x
    : typeof x === 'number' && Number.isSafeInteger(x) && x > 0
      ? BigInt(x)
      : null;
const money = (x: bigint): number | bigint =>
  x <= BigInt(Number.MAX_SAFE_INTEGER) && x >= BigInt(Number.MIN_SAFE_INTEGER) ? Number(x) : x;

export function decodeFamilyRecurring(rec: RecordState): FamilyRecurringRule | null {
  if (rec.kind !== 'group_recurring' || !materialise(rec) || !rec.createdBy) return null;
  const v = (k: string) => aliveValue(rec, k);
  const amount = amountOf(v('amount'));
  const desc = v('description'),
    category = v('category'),
    currency = v('currency');
  const cadence = v('cadence'),
    interval = v('interval'),
    secondDay = v('secondDay');
  const anchorDate = v('anchorDate'),
    nextDate = v('nextDate'),
    endDate = v('endDate');
  const notes = v('notes'),
    splitType = v('splitType'),
    splitParams = v('splitParams');
  if (
    amount === null ||
    typeof desc !== 'string' ||
    !desc.trim() ||
    !(category === null || typeof category === 'string') ||
    typeof currency !== 'string' ||
    !currency ||
    !['daily', 'weekly', 'monthly', 'semimonthly', 'yearly'].includes(String(cadence)) ||
    typeof interval !== 'number' ||
    !Number.isInteger(interval) ||
    interval < 1 ||
    !(
      secondDay === null ||
      (typeof secondDay === 'number' &&
        Number.isInteger(secondDay) &&
        secondDay >= 1 &&
        secondDay <= 31)
    ) ||
    typeof anchorDate !== 'string' ||
    !isRealDate(anchorDate) ||
    typeof nextDate !== 'string' ||
    !isRealDate(nextDate) ||
    !dateOrNull(endDate) ||
    !(notes === null || typeof notes === 'string') ||
    splitType === undefined ||
    splitParams === undefined
  )
    return null;
  const shares = sharesOf(rec),
    payers = payersOf(rec);
  if (!shares.size || sum(shares) !== amount || sum(payers) !== amount) return null;
  const st = v('status');
  const status = st === 'active' || st === 'stopped' ? st : 'paused';
  const last = v('lastGeneratedOn');
  if (!(last === null || (typeof last === 'string' && isRealDate(last)))) return null;
  return {
    id: rec.id,
    createdBy: rec.createdBy,
    description: desc,
    category,
    currency,
    amount,
    splitType,
    splitParams,
    notes,
    cadence: cadence as Cadence,
    interval,
    secondDay,
    anchorDate,
    nextDate,
    endDate,
    status,
    lastGeneratedOn: last,
    shares,
    payers,
  };
}

/**
 * The clock every generated field carries: fixed by the occurrence date, the same on every phone.
 * Two phones therefore write byte-identical fields, and any real edit or delete (stamped with a
 * live clock) always beats a late generator, so a phone that missed a delete cannot revive it.
 */
export const occurrenceHlc = (date: string): string =>
  `${Date.parse(`${date}T00:00:00Z`)}:0:recurring`;

export function occurrenceExpenseOp(
  rule: FamilyRecurringRule,
  date: string,
  memberId: string,
): PutOp {
  const hlc = occurrenceHlc(date);
  const fields: Record<string, Field> = {
    v: [SHARED_SCHEMA_VERSION, hlc],
    description: [rule.description, hlc],
    category: [rule.category, hlc],
    currency: [rule.currency, hlc],
    amount: [money(rule.amount), hlc],
    splitType: [rule.splitType, hlc],
    splitParams: [rule.splitParams, hlc],
    notes: [rule.notes, hlc],
    expenseDate: [date, hlc],
    recurringId: [rule.id, hlc],
    occurrenceDate: [date, hlc],
  };
  for (const [id, n] of rule.shares) fields[shareField(id)] = [money(n), hlc];
  for (const [id, n] of rule.payers) fields[payerField(id)] = [money(n), hlc];
  return {
    op: 'put',
    id: recurringOccurrenceId(rule.id, date),
    kind: 'expense',
    createdBy: memberId,
    create: true,
    fields,
  };
}

export function generateDueExpenses(input: {
  store: Store;
  today: string;
  memberId: string;
  nextHlc: () => string;
  cap?: number;
}): {
  ops: PutOp[];
  generated: { ruleId: string; date: string; id: string }[];
} {
  const ops: PutOp[] = [],
    generated: { ruleId: string; date: string; id: string }[] = [];
  for (const rec of Object.values(input.store)
    .filter((r) => r.kind === 'group_recurring')
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    const rule = decodeFamilyRecurring(rec);
    if (!rule || rule.status !== 'active') continue;
    const run = dueOccurrences(rule, input.today, input.cap ?? RECURRING_CATCH_UP_CAP);
    if (!run.dates.length) continue;
    for (const date of run.dates) {
      const id = recurringOccurrenceId(rule.id, date);
      if (input.store[id] === undefined) {
        ops.push(occurrenceExpenseOp(rule, date, input.memberId));
        generated.push({ ruleId: rule.id, date, id });
      }
    }
    const last = run.dates[run.dates.length - 1]!;
    const hlc = input.nextHlc();
    const fields: Record<string, Field> = {
      nextDate: [run.nextDate, hlc],
      lastGeneratedOn: [
        rule.lastGeneratedOn && rule.lastGeneratedOn > last ? rule.lastGeneratedOn : last,
        hlc,
      ],
    };
    if (run.ended) fields.status = ['stopped', hlc];
    ops.push({
      op: 'put',
      id: rule.id,
      kind: 'group_recurring',
      createdBy: rule.createdBy,
      fields,
    });
  }
  return { ops, generated };
}

export const sharedExpenseId = (id: string, fields: Readonly<Record<string, Field>>): boolean =>
  isSharedOccurrenceId(id, fields);
