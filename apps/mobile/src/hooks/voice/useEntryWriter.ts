/**
 * Writes the entry flow's reviewed drafts where the mic was opened from, and takes a saved
 * batch back out. Reuses the same writers as every other screen: the Personal ledger, a
 * group's expense write (equal split among everyone in it), a company's own entry.
 *
 * Income is always a Personal-ledger entry, whichever space is chosen.
 */

import { COMPANY_EXPENSE_CATEGORIES, encodeTxn, guessCategory, MutationKind } from '@waves/core';

import { useAddCompanyEntry } from '@/data/companyEntries';
import { useGroup, useWriteExpense } from '@/data/hooks';
import { useDeletePersonalRecord, useUpsertPersonalRecord } from '@/data/personal';
import { activeMembers, isViewer } from '@/data/types';
import { useViewerId } from '@/lib/auth';
import { trackFeature } from '@/lib/events';
import { EQUAL } from '@/lib/voice/voicePlan';
import { defaultVoicePayerId } from '@/lib/voiceDraftPure';
import {
  draftMinor,
  writeTarget,
  type EntryDraft,
  type SavedWrite,
} from '@/lib/voiceEntry/entries';
import { voiceExpenseAmounts } from '@/lib/voiceReviewRows';
import { useVoiceAdded } from '@/lib/voiceSpaceStore';
import { useSync } from '@/sync';

export type EntrySpace =
  | { kind: 'personal' }
  | { kind: 'group'; groupId: string; name: string; currency: string; company: boolean };

export interface EntryWriter {
  /** People an equal split in the chosen group is shared among (null: not a group). */
  readonly people: number | null;
  /** Writes each draft in turn; resolves with what landed, and throws only when nothing did. */
  save(drafts: readonly EntryDraft[]): Promise<{ written: SavedWrite[]; failed: EntryDraft[] }>;
  remove(write: SavedWrite): Promise<void>;
}

export function useEntryWriter(space: EntrySpace): EntryWriter {
  const viewerId = useViewerId();
  const { mutate } = useSync();
  const groupId = space.kind === 'group' ? space.groupId : '';
  const group = useGroup(groupId);
  const members = activeMembers(group.members.data);
  const writeExpense = useWriteExpense(groupId);
  const addCompanyEntry = useAddCompanyEntry(groupId);
  const upsertPersonal = useUpsertPersonalRecord();
  const deletePersonal = useDeletePersonalRecord();
  const voiceAdded = useVoiceAdded();

  const writeOne = async (draft: EntryDraft): Promise<SavedWrite> => {
    const amount = draftMinor(draft);
    if (amount === null) throw new Error('no amount');
    const target = writeTarget(draft, {
      kind: space.kind === 'group' ? 'group' : 'personal',
      company: space.kind === 'group' && space.company,
    });
    const note = draft.note.trim();
    const done = (t: SavedWrite['target'], gid: string | null): SavedWrite => ({
      id: draft.key,
      kind: draft.kind,
      target: t,
      groupId: gid,
    });

    if (target === 'personal') {
      await upsertPersonal.mutateAsync({
        recordId: draft.key,
        recordKind: 'txn',
        data: encodeTxn({
          kind: draft.kind,
          amount,
          currency: draft.currency,
          category: draft.category ?? (draft.kind === 'expense' ? guessCategory(note) : null),
          note,
          date: draft.date,
          loanId: null,
          recurringId: null,
        }),
      });
      return done('personal', null);
    }

    if (space.kind !== 'group') throw new Error('no space');
    if (target === 'company') {
      const me = members.find((member) => isViewer(member, viewerId));
      if (!me) throw new Error('not a member of this company');
      // A currency other than the company's is never converted silently.
      if (draft.currency !== space.currency) throw new Error('company currency');
      const category = (COMPANY_EXPENSE_CATEGORIES as readonly string[]).includes(
        draft.category ?? '',
      )
        ? draft.category
        : 'other';
      await addCompanyEntry.mutateAsync({
        entryId: draft.key,
        memberId: me.id,
        entryKind: 'expense',
        data: {
          amount: amount.toString(),
          category,
          calcMode: 'typed',
          occurredOn: draft.date,
          note,
        },
      });
      voiceAdded.mark(space.groupId, [draft.key]);
      return done('company', space.groupId);
    }

    // A group: I paid, split equally among everyone in it.
    const payer = defaultVoicePayerId(members, viewerId);
    if (!payer || members.length === 0) throw new Error('no members to split among');
    const participants = members.map((member) => member.id);
    const { payers, expectedShares } = voiceExpenseAmounts({
      expenseId: draft.key,
      amount,
      currency: draft.currency,
      params: EQUAL,
      participants,
      payers: { [payer]: amount },
    });
    await writeExpense.mutateAsync({
      intentId: draft.key,
      description: note,
      category: draft.category ?? guessCategory(note),
      expenseDate: draft.date,
      currency: draft.currency,
      amount,
      splitParams: EQUAL,
      participants,
      payers,
      expectedShares,
    });
    voiceAdded.mark(space.groupId, [draft.key]);
    trackFeature('expense_voice');
    return done('group', space.groupId);
  };

  return {
    people: space.kind === 'group' && !space.company ? members.length || null : null,
    async save(drafts) {
      const written: SavedWrite[] = [];
      const failed: EntryDraft[] = [];
      let last: unknown = null;
      for (const draft of drafts) {
        try {
          written.push(await writeOne(draft));
        } catch (caught) {
          last = caught;
          failed.push(draft);
        }
      }
      if (written.length === 0 && failed.length > 0) throw last;
      return { written, failed };
    },
    async remove(write) {
      if (write.target === 'personal') await deletePersonal.mutateAsync(write.id);
      else if (write.target === 'group' && write.groupId)
        await mutate(MutationKind.ExpenseDelete, write.groupId, { expenseId: write.id });
      else if (write.groupId)
        await mutate(MutationKind.CompanyEntryVoid, write.groupId, { entryId: write.id });
      voiceAdded.forget(write.id);
    },
  };
}
