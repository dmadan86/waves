/**
 * Captures and category tags in the backup body (body version 2). Pure: turns the
 * mirror's rows into backup rows, and a restore plan into the queue mutations that
 * bring them back. Restore is additive and idempotent by id, like personal records.
 */

import {
  categoryTagsScope,
  MutationKind,
  type MirrorCapture,
  type MirrorCategoryTag,
} from '@waves/core';

import type { BackupCapture, BackupTag, ExtraPlan } from './bodyV2';

/** Open captures only: an assigned one already became an expense in its group. */
export function capturesToBackup(rows: readonly MirrorCapture[]): BackupCapture[] {
  return rows
    .filter((c) => c.status === 'open')
    .map((c) => ({
      id: c.id,
      createdAt: c.created_at,
      deletedAt: c.deleted_at,
      // The capture.create payload shape, so a restore replays it as is.
      data: {
        captureId: c.id,
        description: c.description,
        category: c.category,
        categoryMeta: c.category_meta,
        expenseDate: c.expense_date,
        currency: c.currency,
        amount: c.amount,
        notes: c.notes,
        photoPath: c.photo_path,
        rawText: c.raw_text,
        parsed: c.parsed,
        paymentMethod: c.payment_method,
        targetGroupId: c.target_group_id,
        location: c.location,
      },
    }));
}

export function tagsToBackup(rows: readonly MirrorCategoryTag[]): BackupTag[] {
  return rows.map((t) => ({
    id: t.id,
    deletedAt: t.deleted_at,
    data: {
      tagId: t.id,
      builtinId: t.builtin_id,
      label: t.label,
      icon: t.icon,
      tint: t.tint,
      axis: t.axis ?? 'expense',
      packId: t.pack_id ?? null,
      sortOrder: t.sort_order,
      hidden: t.hidden,
    },
  }));
}

export interface RestoreMutation {
  readonly kind: MutationKind;
  readonly scope: string;
  readonly payload: Record<string, unknown>;
}

/** The queue writes a restore makes for captures and tags, tags first (a capture may name one). */
export function extraMutations(ownerId: string, plan: ExtraPlan): RestoreMutation[] {
  return [
    ...plan.tags.map((t) => ({
      kind: MutationKind.TagCreate,
      scope: categoryTagsScope(ownerId),
      payload: { ...t.data, tagId: t.id },
    })),
    ...plan.captures.map((c) => ({
      kind: MutationKind.CaptureCreate,
      scope: ownerId,
      payload: { ...c.data, captureId: c.id },
    })),
  ];
}
