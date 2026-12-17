/**
 * Group Photos (TDR A88, docs/group-photos.md): the group's own photos and PDF
 * documents, and the bills each is shown on. Read local-first from the mirror,
 * written through the offline queue; who may do what is the server's call
 * (definer RPCs). `canManageGroupPhoto` only decides what to offer.
 *
 * `useGroupPhotoGrid` is what the Photos tab reads: these photos unioned with
 * the bill attachments and kept bills the viewer can see (`lib/groupPhotoGrid`).
 */

import { useMemo } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import {
  canManageGroupPhoto,
  materialiseExpenses,
  materialiseGroupPhotos,
  minorUnitExponent,
  MutationKind,
  photosOnExpense,
  rowsFor,
  SyncTable,
  type CurrencyCode,
  type MirrorExpense,
  type MirrorGroupPhoto,
  type TripPhotoContentType,
} from '@waves/core';

import { myStorageUsage } from '@/data/api';
import { useFamilyViewer } from '@/data/familyDependents';
import { localDayKey } from '@/lib/dates/day';
import {
  unionGroupPhotos,
  type AttachmentInput,
  type BillChoice,
  type GridPhoto,
  type ImageEventInput,
} from '@/lib/groupPhotoGrid';
import { r2Enabled } from '@/lib/storage';
import { useSync } from '@/sync';

export type { MirrorGroupPhoto } from '@waves/core';

/** The group's live photos, newest first, with anything queued on this phone. */
export function useGroupPhotos(groupId: string): MirrorGroupPhoto[] {
  const { mirror, queue } = useSync();
  const { meId } = useFamilyViewer(groupId);
  return useMemo(
    () => materialiseGroupPhotos(mirror, queue, { groupId, meId }),
    [mirror, queue, groupId, meId],
  );
}

/** The group photos shown on one bill. */
export function useExpensePhotos(groupId: string, expenseId: string): MirrorGroupPhoto[] {
  const photos = useGroupPhotos(groupId);
  return useMemo(() => photosOnExpense(photos, expenseId), [photos, expenseId]);
}

/** Whether the viewer may caption, replace or delete a given photo. */
export function useCanManageGroupPhoto(groupId: string): (photo: MirrorGroupPhoto) => boolean {
  const viewer = useFamilyViewer(groupId);
  return useMemo(() => (photo: MirrorGroupPhoto) => canManageGroupPhoto(photo, viewer), [viewer]);
}

/**
 * Record a photo whose bytes are already uploaded to `trip-photos` at
 * `storagePath`. Pass the id used in the path so a retry is the same photo.
 * Resolves to the photo id.
 */
export function useAddGroupPhoto(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (input: {
      photoId?: string;
      storagePath: string;
      contentType: TripPhotoContentType;
      expenseId?: string | null;
      day?: string | null;
      caption?: string | null;
    }): Promise<string> => {
      const photoId = input.photoId ?? randomUUID();
      await mutate(MutationKind.TripPhotoAdd, groupId, {
        photoId,
        storagePath: input.storagePath,
        contentType: input.contentType,
        expenseId: input.expenseId ?? null,
        day: input.day ?? null,
        caption: input.caption ?? null,
      });
      return photoId;
    },
  });
}

export function useSetGroupPhotoCaption(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: { photoId: string; caption: string | null }) =>
      mutate(MutationKind.TripPhotoCaption, groupId, { ...input }),
  });
}

/** Show a photo on several bills at once (each is its own queued link). */
export function useLinkGroupPhoto(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: async (input: { photoId: string; expenseIds: readonly string[] }) => {
      for (const expenseId of input.expenseIds) {
        await mutate(MutationKind.TripPhotoLink, groupId, { photoId: input.photoId, expenseId });
      }
    },
  });
}

/** Take a photo off one bill; it stays in the group's Photos. */
export function useUnlinkGroupPhoto(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: { photoId: string; expenseId: string }) =>
      mutate(MutationKind.TripPhotoUnlink, groupId, { ...input }),
  });
}

/** Point a photo at bytes already uploaded under the group. */
export function useReplaceGroupPhoto(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (input: {
      photoId: string;
      storagePath: string;
      contentType: TripPhotoContentType;
    }) => mutate(MutationKind.TripPhotoReplace, groupId, { ...input }),
  });
}

/** Delete a photo everywhere. Freeing its bytes (r2-sign `delete`) is the caller's next step. */
export function useDeleteGroupPhoto(groupId: string) {
  const { mutate } = useSync();
  return useMutation({
    mutationFn: (photoId: string) => mutate(MutationKind.TripPhotoDelete, groupId, { photoId }),
  });
}

/** One bill as the Photos tab draws it: a badge on a tile, a card in the viewer, a row in the picker. */
export interface PhotoBill extends BillChoice {
  readonly currency: string;
  readonly category: string | null;
  readonly description: string;
  /** Who paid, as member ids; one in the common case. */
  readonly payerIds: readonly string[];
  /** The viewer's share, minor units; 0n when they are not on it. */
  readonly myShareMinor: bigint;
}

function billOf(expense: MirrorExpense, meId: string | null): PhotoBill | null {
  const version = expense.currentVersion;
  if (!version || expense.deleted_at !== null) return null;
  let amountMinor = 0n;
  try {
    amountMinor = BigInt(version.amount);
  } catch {
    // A malformed amount draws as zero rather than taking the grid down.
  }
  const mine = version.shares.find((share) => share.member_id === meId)?.amount;
  let myShareMinor = 0n;
  try {
    myShareMinor = mine ? BigInt(mine) : 0n;
  } catch {
    myShareMinor = 0n;
  }
  return {
    id: expense.id,
    // The title is the screen's to word (`expenseTitle`); the raw words ride here.
    title: version.description ?? '',
    description: version.description ?? '',
    category: version.category,
    date: version.expense_date.slice(0, 10),
    amountMinor,
    minorDigits: minorUnitExponent(version.currency as CurrencyCode),
    currency: version.currency,
    payerIds: version.payers.map((payer) => payer.member_id),
    myShareMinor,
  };
}

/**
 * Everything the Photos tab needs from the mirror in one read: the grid's
 * pictures (group photos, bill attachments, kept bills — newest day first) and
 * the group's live bills by id, for badges, cards and the link picker.
 */
export function useGroupPhotoGrid(groupId: string): {
  photos: GridPhoto[];
  bills: ReadonlyMap<string, PhotoBill>;
} {
  const { mirror, queue } = useSync();
  const { meId } = useFamilyViewer(groupId);
  return useMemo(() => {
    const album = materialiseGroupPhotos(mirror, queue, { groupId, meId });
    const expenses = materialiseExpenses(mirror, queue, { groupId });
    const bills = new Map<string, PhotoBill>();
    for (const expense of expenses) {
      const bill = billOf(expense, meId);
      if (bill) bills.set(bill.id, bill);
    }
    const photos = unionGroupPhotos({
      groupId,
      album,
      attachments: rowsFor(
        mirror,
        SyncTable.ExpenseAttachments,
        groupId,
      ) as unknown as AttachmentInput[],
      imageEvents: rowsFor(
        mirror,
        SyncTable.ExpenseImageEvents,
        groupId,
      ) as unknown as ImageEventInput[],
      expenses,
      viewerId: meId,
      dayOf: (iso) => {
        const at = Date.parse(iso);
        return Number.isFinite(at) ? localDayKey(at) : '';
      },
    });
    return { photos, bills };
  }, [mirror, queue, groupId, meId]);
}

/**
 * The caller's own storage against their cap (25 MB free, 500 MB paid), shared
 * with the settings meter. Only asked where bytes are counted (R2 on).
 */
export function useStorageUsage() {
  return useQuery({
    queryKey: ['storage-usage'],
    queryFn: myStorageUsage,
    enabled: r2Enabled(),
    staleTime: 30_000,
  });
}
