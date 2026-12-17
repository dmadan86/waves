/**
 * Group Photos (TDR A88, docs/group-photos.md): the group's own photos and PDF
 * documents, and the bills each is shown on. Read local-first from the mirror,
 * written through the offline queue; who may do what is the server's call
 * (definer RPCs). `canManageGroupPhoto` only decides what to offer.
 *
 * Data only. Uploading the bytes (r2-sign, `trip-photos` bucket) and the
 * screens arrive in later PRs; bill attachments are unioned in there too.
 */

import { useMemo } from 'react';
import { useMutation } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import {
  canManageGroupPhoto,
  materialiseGroupPhotos,
  MutationKind,
  photosOnExpense,
  type MirrorGroupPhoto,
  type TripPhotoContentType,
} from '@waves/core';

import { useFamilyViewer } from '@/data/familyDependents';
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
