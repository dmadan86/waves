'use client';

/** Undo for company money and the write-off of an advance: online RPCs; the server decides who may and what depends on what. */
import type { CompanyEntry } from '@waves/core';

import { useSync } from '@/lib/sync';
import { supabase } from '@/lib/waves';

export const LEAVING_REASONS = [
  'resigned',
  'job_over',
  'removed',
  'absconded',
  'deceased',
  'other',
] as const;
export type LeavingReason = (typeof LEAVING_REASONS)[number];

export type UndoTarget =
  | { kind: 'reimbursement'; entryId: string }
  | { kind: 'wage'; runId: string; memberId: string }
  | { kind: 'bill'; docId: string; paymentId: string };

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

export function undoErrorKey(
  error: unknown,
): 'undoLaterDepends' | 'undoNotAllowed' | 'undoReasonRequired' | 'writeoffTooHigh' | 'undoFailed' {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('UNDO_LATER_DEPENDS')) return 'undoLaterDepends';
  if (message.includes('REASON_REQUIRED')) return 'undoReasonRequired';
  if (message.includes('WRITEOFF_TOO_HIGH')) return 'writeoffTooHigh';
  if (message.includes('NOT_ALLOWED') || message.includes('ADMIN_ONLY')) return 'undoNotAllowed';
  return 'undoFailed';
}

export function useCompanyUndo(groupId: string) {
  const { refresh } = useSync();
  return {
    undo: async (target: UndoTarget, reason: string): Promise<void> => {
      const p_reason = reason.trim();
      const { error } =
        target.kind === 'reimbursement'
          ? await supabase.rpc('waves_company_reimburse_undo', {
              p_reimbursement_id: target.entryId,
              p_reason,
            })
          : target.kind === 'wage'
            ? await supabase.rpc('waves_company_wage_undo', {
                p_run_id: target.runId,
                p_member_id: target.memberId,
                p_reason,
              })
            : await supabase.rpc('waves_company_doc_payment_void', {
                p_doc_id: target.docId,
                p_payment_id: target.paymentId,
                p_reason,
              });
      if (error) throw new Error(error.message);
      await refresh();
    },
    writeOff: async (memberId: string, amountMinor: bigint, reason: string): Promise<void> => {
      const { error } = await supabase.rpc('waves_company_advance_writeoff', {
        p_group_id: groupId,
        p_entry_id: crypto.randomUUID(),
        p_member_id: memberId,
        p_amount: amountMinor.toString(),
        p_reason: reason.trim().slice(0, 200),
      });
      if (error) throw new Error(error.message);
      await refresh();
    },
  };
}
