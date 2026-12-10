/**
 * Photos picked on an add form, before the record they belong to exists. They are kept in state, then
 * copied into the phone-only document store (lib/propertyDocs) under the new record's id once it is saved.
 * Nothing here is uploaded, and the synced record never mentions them.
 */

export interface PendingPhoto {
  /** Stable key for the list and for removing one. */
  readonly key: string;
  /** The picker's cache uri. */
  readonly uri: string;
  /** What the picker saved: WebP where the phone can encode it, else JPEG. */
  readonly mime?: string;
}

/** The file extension for a pending photo's bytes; they are copied as-is, so it follows the picker's format. */
export function pendingPhotoExt(photo: Pick<PendingPhoto, 'mime'>): string {
  return photo.mime === 'image/webp' ? 'webp' : 'jpg';
}

/**
 * Keep every pending photo under `ownerId`, one at a time. A photo that fails is reported and skipped:
 * the record is already saved, so a lost photo must never undo or block it. Returns how many failed.
 */
export async function keepPendingPhotos(
  ownerId: string,
  photos: readonly PendingPhoto[],
  attach: (ownerId: string, photo: PendingPhoto, n: number) => Promise<unknown>,
  report: (error: unknown) => void,
): Promise<number> {
  let failed = 0;
  for (const [i, photo] of photos.entries()) {
    try {
      await attach(ownerId, photo, i + 1);
    } catch (caught) {
      failed += 1;
      report(caught);
    }
  }
  return failed;
}
