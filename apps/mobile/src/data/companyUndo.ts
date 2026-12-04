/**
 * Final settlement and undo for company money (online RPCs; the server decides who may and what depends on what).
 * After each call the group is pulled so the statement shows the new state at once.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';

import { backend } from '@/lib/backend';
import { useSync } from '@/sync';
import { invalidateGroup } from '@/data/hooks';
import type { CompanyEntry } from '@waves/core';

export type LeavingReason =
  'resigned' | 'job_over' | 'removed' | 'absconded' | 'deceased' | 'other';
export const LEAVING_REASONS: readonly LeavingReason[] = [
  'resigned',
  'job_over',
  'removed',
  'absconded',
  'deceased',
  'other',
];

export type UndoTarget =
  | { kind: 'reimbursement'; entryId: string }
  | { kind: 'wage'; runId: string; memberId: string }
  | { kind: 'bill'; docId: string; paymentId: string };

/** The payment entries an owner (or its author, for a day) can take back: a bulk reimbursement or a wage line. */
export function undoTargetOf(entry: CompanyEntry): UndoTarget | null {
  if (entry.deleted) return null;
  if (entry.kind === 'reimbursement' && entry.coversClaims)
    return { kind: 'reimbursement', entryId: entry.id };
  if (entry.kind === 'wage_payment' && entry.wageRunId)
    return { kind: 'wage', runId: entry.wageRunId, memberId: entry.memberId };
  return null;
}

/** Whether to offer the button; the server still decides (the owner, or the author within 24 hours). */
export function canOfferUndo(
  entry: CompanyEntry,
  viewer: { isOwner: boolean; meId: string | null },
  now: number = Date.now(),
): boolean {
  if (!undoTargetOf(entry)) return false;
  if (viewer.isOwner) return true;
  const made = Date.parse(entry.createdAt);
  return (
    viewer.meId !== null &&
    entry.createdBy === viewer.meId &&
    Number.isFinite(made) &&
    now - made < 24 * 3600 * 1000
  );
}

type UndoErrorKey =
  'undoLaterDepends' | 'undoNotAllowed' | 'undoReasonRequired' | 'writeoffTooHigh' | 'undoFailed';

/** A specific message for each refusal the server gives; never a generic "refused". */
export function undoErrorKey(error: unknown): UndoErrorKey {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('UNDO_LATER_DEPENDS')) return 'undoLaterDepends';
  if (message.includes('REASON_REQUIRED')) return 'undoReasonRequired';
  if (message.includes('WRITEOFF_TOO_HIGH')) return 'writeoffTooHigh';
  if (message.includes('NOT_ALLOWED') || message.includes('ADMIN_ONLY')) return 'undoNotAllowed';
  return 'undoFailed';
}

export function useCompanyLeaving(groupId: string) {
  const queryClient = useQueryClient();
  const { flushGroup } = useSync();
  const after = async (): Promise<void> => {
    await flushGroup(groupId).catch(() => false);
    void queryClient.invalidateQueries({ queryKey: ['company-people', groupId] });
    invalidateGroup(queryClient, groupId);
  };
  const undo = useMutation({
    mutationFn: async (input: { target: UndoTarget; reason: string }) => {
      const reason = input.reason.trim();
      const t = input.target;
      const { error } =
        t.kind === 'reimbursement'
          ? await backend.rpc('waves_company_reimburse_undo', {
              p_reimbursement_id: t.entryId,
              p_reason: reason,
            })
          : t.kind === 'wage'
            ? await backend.rpc('waves_company_wage_undo', {
                p_run_id: t.runId,
                p_member_id: t.memberId,
                p_reason: reason,
              })
            : await backend.rpc('waves_company_doc_payment_void', {
                p_doc_id: t.docId,
                p_payment_id: t.paymentId,
                p_reason: reason,
              });
      if (error) throw new Error(error.message);
      await after();
    },
  });
  const writeOff = useMutation({
    mutationFn: async (input: { memberId: string; amountMinor: bigint; reason: string }) => {
      const { error } = await backend.rpc('waves_company_advance_writeoff', {
        p_group_id: groupId,
        p_entry_id: randomUUID(),
        p_member_id: input.memberId,
        p_amount: input.amountMinor.toString(),
        p_reason: input.reason.trim().slice(0, 200),
      });
      if (error) throw new Error(error.message);
      await after();
    },
  });
  return { undo, writeOff };
}
