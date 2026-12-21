/**
 * The private personal-finance ledger (A48), read and written local-first.
 *
 * Everything here rides the same offline mirror the rest of the app does, on the
 * personal scope (the owner's own user id, suffixed): a record made offline is
 * in the queue and shows immediately; the server is only a relay. All the sums
 * the screens show are computed from these rows by the pure helpers in
 * `@waves/core` (personal/compute), never on the server.
 */

import { useEffect, useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import {
  latestDueOccurrence,
  stepOccurrence,
} from '../../../../packages/core/src/personal/compute';

import {
  decodeBudget,
  decodeLoan,
  decodeRecurring,
  decodeTxn,
  encodeRecurring,
  encodeTxn,
  materialisePersonalRecords,
  MutationKind,
  personalScope,
  recurringOccurrenceId,
  type MirrorPersonalRecord,
  type PersonalBudget,
  type PersonalLoan,
  type PersonalRecordKind,
  type PersonalRecurring,
  type PersonalTxn,
  type PersonalTenancy,
} from '@waves/core';

import { useAuth } from '@/lib/auth';
import {
  claimOrphanDeletes,
  orphanedPersonalTxnIds,
  releaseOrphanDelete,
} from '@/lib/personalOrphans';
import { useAllE2eeRecords, useE2eeRecords } from '@/e2ee/runtime';
import type { GroupRecord } from '@/e2ee/space';
import { recurringTxnLinks } from '@/lib/recurringLinks';
import { useSync } from '@/sync';

import { dualWrite } from './personalLocal';
import { personalRuntime, usePersonalLocalMode, usePersonalShadow } from './personalLocalHooks';

/** A Date as a LOCAL YYYY-MM-DD — the calendar day the person is looking at, not
 *  the UTC one. `toISOString().slice(0,10)` shifts the day for anyone east or
 *  west of UTC (a local-midnight pick in IST reads as the day before), so the
 *  date maths must read the local parts instead. */
export function localIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Today as a LOCAL YYYY-MM-DD. Call outside render (an effect or a lazy
 *  initialiser); a bare `new Date()` in render trips the React Compiler lint. */
export function todayIso(): string {
  return localIsoDate(new Date());
}

export interface PersonalLedger {
  readonly txns: readonly PersonalTxn[];
  readonly recurrings: readonly PersonalRecurring[];
  readonly loans: readonly PersonalLoan[];
  readonly budgets: readonly PersonalBudget[];
}

const EMPTY: PersonalLedger = { txns: [], recurrings: [], loans: [], budgets: [] };
const NO_RECORDS: readonly MirrorPersonalRecord[] = [];

/**
 * The ledger's raw rows — the mirror's `personal_records` for this owner with
 * the offline queue replayed on top, before anything is decoded into a txn or
 * a loan.
 *
 * The decoded shapes below are one interpretation of the `data` blob, and a
 * lossy one: a field a future build adds does not survive today's decode. The
 * cloud backup (`lib/backup`) has to keep what it does not understand, so it
 * reads the rows instead. Empty when signed out.
 */
export function usePersonalRecords(includeDeleted = false): readonly MirrorPersonalRecord[] {
  const { mirror, queue } = useSync();
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  // Always the full set (tombstones too): the local store is seeded and compared from it.
  const all = useMemo(
    () =>
      ownerId
        ? materialisePersonalRecords(mirror, queue, { ownerId, includeDeleted: true })
        : NO_RECORDS,
    [mirror, queue, ownerId],
  );
  const server = useMemo(
    () => (includeDeleted ? all : all.filter((record) => record.deleted_at === null)),
    [all, includeDeleted],
  );
  // Flag off (the default): `usePersonalShadow` hands `server` straight back.
  return usePersonalShadow(server, all, ownerId, includeDeleted);
}

/**
 * One couple/home group's rental rows (property, tenancy, rent rule, entry). They live
 * only on the partners' phones, end to end encrypted (`e2ee/`). Empty without a group.
 */
export function useGroupRecords(groupId?: string): readonly GroupRecord[] {
  return useE2eeRecords(groupId);
}

/** Every rental record of every group this phone knows, for the document sweep. */
export function useAllGroupRecords(): readonly GroupRecord[] {
  return useAllE2eeRecords();
}

/**
 * Every personal record id this device knows about, **tombstones included**.
 *
 * Only a restore wants this. A record the person deleted here must not come
 * back because an older backup still has it, and the live rows alone cannot say
 * "deleted on purpose" apart from "never seen".
 */
export function usePersonalRecordIds(): ReadonlySet<string> {
  const { mirror, queue } = useSync();
  const { session } = useAuth();
  const ownerId = session?.user?.id ?? '';
  return useMemo(() => {
    if (!ownerId) return new Set<string>();
    const rows = materialisePersonalRecords(mirror, queue, { ownerId, includeDeleted: true });
    return new Set(rows.map((row) => row.id));
  }, [mirror, queue, ownerId]);
}

/**
 * The whole ledger, decoded by kind and read local-first. Txns come back newest
 * first. Empty (not an error) when signed out — personal finance is per-account.
 */
export function usePersonalLedger(groupId?: string): PersonalLedger {
  const personalRecords = usePersonalRecords(true);
  const groupRecords = useGroupRecords(groupId);
  const records = (groupId
    ? groupRecords
    : personalRecords) as unknown as readonly MirrorPersonalRecord[];
  const remove = useDeletePersonalRecord();
  const deleteRecord = remove.mutate;

  // Orphan clean-up is Personal's own (it deletes under the owner's scope).
  const orphanIds = useMemo(
    () => (groupId ? [] : orphanedPersonalTxnIds(records)),
    [records, groupId],
  );
  useEffect(() => {
    for (const id of claimOrphanDeletes(orphanIds)) {
      deleteRecord(id, { onError: () => releaseOrphanDelete(id) });
    }
  }, [orphanIds, deleteRecord]);

  return useMemo(() => {
    if (records.length === 0) return EMPTY;
    const txns: PersonalTxn[] = [];
    const recurrings: PersonalRecurring[] = [];
    const loans: PersonalLoan[] = [];
    const budgets: PersonalBudget[] = [];
    for (const record of records) {
      if (record.deleted_at !== null) continue;
      switch (record.record_kind) {
        case 'txn':
          txns.push(decodeTxn(record.id, record.data));
          break;
        case 'recurring':
          recurrings.push(decodeRecurring(record.id, record.data));
          break;
        case 'loan':
          loans.push(decodeLoan(record.id, record.data));
          break;
        case 'budget':
          budgets.push(decodeBudget(record.id, record.data));
          break;
        default:
          break;
      }
    }
    txns.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    return { txns, recurrings, loans, budgets };
  }, [records]);
}

export interface UpsertPersonalInput {
  /** Omit to create (a fresh id is minted); pass to edit an existing record. */
  readonly recordId?: string;
  readonly recordKind: PersonalRecordKind;
  readonly data: Record<string, unknown>;
}

/**
 * Create or edit one personal-finance record. One upsert covers every kind — the
 * caller supplies `recordKind` and the encoded `data` (see the `encode*` helpers
 * in core). Returns the record id, minted here on a create.
 */
export function useUpsertPersonalRecord() {
  const { mutate } = useSync();
  const { session } = useAuth();
  const mode = usePersonalLocalMode();
  return useMutation({
    mutationFn: async (input: UpsertPersonalInput): Promise<string> => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      const recordId = input.recordId ?? randomUUID();
      const runtime = mode === 'off' ? null : personalRuntime(ownerId);
      await dualWrite(
        mode,
        () =>
          mutate(MutationKind.PersonalUpsert, personalScope(ownerId), {
            recordId,
            recordKind: input.recordKind,
            data: input.data,
          }),
        () =>
          (runtime as NonNullable<typeof runtime>).upsert(recordId, input.recordKind, input.data),
        (side) => void runtime?.noteWriteFailure(side),
      );
      return recordId;
    },
  });
}

/** Soft-delete one personal-finance record (the tombstone rides the pull). */
export function useDeletePersonalRecord() {
  const { mutate } = useSync();
  const { session } = useAuth();
  const mode = usePersonalLocalMode();
  return useMutation({
    mutationFn: async (recordId: string): Promise<string> => {
      const ownerId = session?.user?.id;
      if (!ownerId) throw new Error('Sign in first');
      const runtime = mode === 'off' ? null : personalRuntime(ownerId);
      await dualWrite(
        mode,
        () => mutate(MutationKind.PersonalDelete, personalScope(ownerId), { recordId }),
        () => (runtime as NonNullable<typeof runtime>).remove(recordId),
        (side) => void runtime?.noteWriteFailure(side),
      );
      return recordId;
    },
    onError: (_error, recordId) => releaseOrphanDelete(recordId),
  });
}

/**
 * Post every occurrence an auto-posting recurring rule owes up to `today`, and
 * advance each rule's `nextDate`. Manual (non-auto) rules are left for the user
 * to confirm. Returns how many txns were posted. Call from an effect, not
 * render.
 *
 * Idempotent, and idempotent about the right thing: an occurrence is skipped
 * when a record already *exists* for it, matched by the deterministic
 * occurrence id — not by finding an entry dated exactly on the due date.
 *
 * That distinction is load-bearing now the timeline lets somebody record a
 * period on the day the money really arrived. Rent due on the 5th, recorded as
 * paid on the 7th for ₹24,000: matching on the date would find nothing for the
 * 5th, mint an occurrence at the rule's own ₹25,000 under the *same* id, and
 * overwrite what the person entered. Silently rewriting somebody's own figure
 * is the worst thing this function could do.
 */
export async function postDueRecurring(
  ledger: PersonalLedger,
  today: string,
  upsert: (input: UpsertPersonalInput) => Promise<string>,
  tenancies: readonly Pick<PersonalTenancy, 'id' | 'propertyId'>[] = [],
): Promise<number> {
  let posted = 0;
  for (const rule of ledger.recurrings) {
    if (!rule.autoPost || !rule.active) continue;
    // Only what is genuinely missing: `unpostedOccurrences` drops any period a
    // record already exists for, matched by id rather than by date (see its
    // note in core — matching on the date overwrites hand-entered figures).
    const date = latestDueOccurrence(rule, today);
    if (date === null) continue;
    const nextDate = stepOccurrence(rule, date);
    const dates = ledger.txns.some((txn) => txn.id === recurringOccurrenceId(rule.id, date))
      ? []
      : [date];
    for (const date of dates) {
      await upsert({
        recordId: recurringOccurrenceId(rule.id, date),
        recordKind: 'txn',
        data: encodeTxn({
          kind: rule.txnKind,
          amount: rule.amount,
          currency: rule.currency,
          category: rule.category,
          note: rule.note,
          date,
          loanId: null,
          recurringId: rule.id,
          ...recurringTxnLinks(rule, tenancies),
        }),
      });
      posted += 1;
    }
    if (nextDate !== rule.nextDate) {
      await upsert({
        recordId: rule.id,
        recordKind: 'recurring',
        data: encodeRecurring({ ...rule, nextDate }),
      });
    }
  }
  return posted;
}
