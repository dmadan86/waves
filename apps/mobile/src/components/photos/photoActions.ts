/**
 * The Photos tab's writes that touch more than one place (A88).
 *
 * A photo's row goes through the sync queue; its bytes live in R2 and are
 * freed by an `r2-sign` delete. The row change is sent first and the old bytes
 * are freed only once the server has it, so another member's grid never points
 * at an object that is gone while the row still names it. Offline, the bytes
 * stay until a later delete; they still count against the uploader's storage
 * meanwhile, which is the honest direction to be wrong in.
 */

import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { MutationKind, type TripPhotoContentType } from '@waves/core';

import type { RecordUpload } from '@/lib/groupPhotoUploads';
import { removeImage } from '@/lib/storage';

/** The file extension a stored picture gets. */
export function extFor(contentType: TripPhotoContentType): string {
  switch (contentType) {
    case 'image/png':
      return 'png';
    case 'image/webp':
      return 'webp';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'jpg';
  }
}

/** The stored type of a picked image (anything unknown is a JPEG). */
export function imageType(mime: string): TripPhotoContentType {
  return mime === 'image/png' || mime === 'image/webp' ? mime : 'image/jpeg';
}

type Mutate = (
  kind: MutationKind,
  groupId: string,
  payload: Record<string, unknown>,
) => Promise<string>;
type FlushGroup = (groupId: string) => Promise<boolean>;

/** Free a photo's old bytes once the group's queue has reached the server. Best effort. */
export function freeOldBytes(flushGroup: FlushGroup, groupId: string, path: string): void {
  void (async () => {
    try {
      if (await flushGroup(groupId)) await removeImage('trip-photos', path);
    } catch {
      // Left for a later clean-up; the row no longer names it.
    }
  })();
}

/** Records new photos, linked to `expenseIds` (the first rides on the add itself). */
export function recordNewPhoto(
  mutate: Mutate,
  groupId: string,
  expenseIds: readonly string[],
): RecordUpload {
  return async (upload) => {
    const [first, ...rest] = expenseIds;
    await mutate(MutationKind.TripPhotoAdd, groupId, {
      photoId: upload.id,
      storagePath: upload.path,
      contentType: upload.contentType,
      expenseId: first ?? null,
      day: null,
      caption: null,
    });
    for (const expenseId of rest) {
      await mutate(MutationKind.TripPhotoLink, groupId, { photoId: upload.id, expenseId });
    }
  };
}

/** Records a replacement, then frees the bytes it replaced. */
export function recordReplacement(
  mutate: Mutate,
  flushGroup: FlushGroup,
  groupId: string,
  oldPath: string,
): RecordUpload {
  return async (upload) => {
    if (!upload.replaces) return;
    await mutate(MutationKind.TripPhotoReplace, groupId, {
      photoId: upload.replaces,
      storagePath: upload.path,
      contentType: upload.contentType,
    });
    freeOldBytes(flushGroup, groupId, oldPath);
  };
}

/**
 * Hand a picture or PDF to the system share sheet (which also carries "Save to
 * Files" / "Save image"). A local file goes as is; a signed URL is fetched to
 * the cache first, since the sheet needs a `file://`. False when nothing could
 * be shared.
 */
export async function sharePhotoFile(
  source: string,
  contentType: string,
  name: string,
): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  let uri = source;
  let temp: FileSystem.File | null = null;
  if (!source.startsWith('file:')) {
    temp = new FileSystem.File(FileSystem.Paths.cache, name);
    if (temp.exists) temp.delete();
    const saved = await FileSystem.File.downloadFileAsync(source, temp);
    uri = saved.uri;
  }
  try {
    await Sharing.shareAsync(uri, { mimeType: contentType, dialogTitle: name });
  } finally {
    try {
      if (temp?.exists) temp.delete();
    } catch {
      // Best-effort tidy-up of the cache copy.
    }
  }
  return true;
}

/** The file name a shared picture carries: `photo-<id>.<ext>`. */
export function shareName(id: string, path: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? 'jpg';
  return `photo-${id.slice(0, 8)}.${ext}`;
}
