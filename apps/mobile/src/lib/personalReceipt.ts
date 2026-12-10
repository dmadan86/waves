/**
 * Receipt photos on personal ledger entries.
 *
 * Owner rule: a Personal photo lives ONLY on the phone. A new photo is copied
 * into the app's private folder (`personalPhotos`) and the entry's encrypted
 * blob keeps `local:<id>.<ext>`; nothing is uploaded, and another device shows
 * "on another phone" instead of fetching anything.
 *
 * Older entries still hold a server key, `personal/<owner id>/<file id>.jpg` in
 * the private `receipts` bucket (signed only for the owner by `r2-sign`).
 * `PersonalPhotoMigration` moves those onto the phone once; until it has, they
 * are still read from there, and `removePersonalReceipt` still deletes them.
 *
 * Deleting the entry deletes its photo, wherever it is.
 */

import { imageUrl, removeImage } from '@/lib/storage';

import { deletePersonalPhoto, personalPhotoUri, savePersonalPhoto } from './personalPhotos';
import { isLocalReceiptRef, isOwnReceiptKey, receiptView } from './personalPhotosPure';

export { isLocalReceiptRef, isOwnReceiptKey } from './personalPhotosPure';

const BUCKET = 'receipts';

export function personalReceiptKey(ownerId: string, fileId: string): string {
  return `personal/${ownerId}/${fileId}.jpg`;
}

/** A ref this owner may delete: a photo on a phone, or one of their own server keys. */
function isOwnRef(ownerId: string | null | undefined, ref: string | null | undefined): boolean {
  return isLocalReceiptRef(ref) || isOwnReceiptKey(ownerId, ref);
}

/**
 * The stored refs a save leaves behind. The entry used to point at `saved`; it
 * will now point at `current`. Anything else the form saved in between is
 * already gone (see `PersonalReceiptRow`), so this is at most the old photo.
 */
export function staleReceiptKeys(
  ownerId: string | null | undefined,
  saved: string | null | undefined,
  current: string | null | undefined,
): string[] {
  if (!saved || saved === current) return [];
  return isOwnRef(ownerId, saved) ? [saved] : [];
}

/** Keep a picked photo on this phone and return the ref to keep on the entry. No upload. */
export function savePersonalReceipt(input: {
  ownerId: string;
  uri: string;
  mimeType?: string | null;
}): Promise<string> {
  return savePersonalPhoto(input);
}

/** Best-effort delete of one of the owner's own photos, on this phone or (older ones) the server. Never throws. */
export async function removePersonalReceipt(
  ownerId: string | null | undefined,
  key: string | null | undefined,
): Promise<void> {
  if (isLocalReceiptRef(key)) {
    deletePersonalPhoto(ownerId, key);
    return;
  }
  if (!isOwnReceiptKey(ownerId, key)) return;
  try {
    await removeImage(BUCKET, key as string);
  } catch {
    // The sweep reclaims it; a failed delete must never block a save or a delete.
  }
}

/** A signed URL for an older, server-kept photo. Null for a photo kept on a phone. */
export function personalReceiptUrl(key: string | null | undefined): Promise<string | null> {
  if (!key || isLocalReceiptRef(key)) return Promise.resolve(null);
  return imageUrl(BUCKET, key);
}

/** What a viewer can show for an entry's photo. */
export type ResolvedReceipt =
  | { readonly kind: 'image'; readonly uri: string }
  | { readonly kind: 'elsewhere' }
  | { readonly kind: 'unavailable' };

export async function resolvePersonalReceipt(
  ownerId: string | null | undefined,
  ref: string | null | undefined,
): Promise<ResolvedReceipt> {
  const uri = isLocalReceiptRef(ref) ? personalPhotoUri(ownerId, ref) : null;
  switch (receiptView(ownerId, ref, uri !== null)) {
    case 'local':
      return { kind: 'image', uri: uri as string };
    case 'elsewhere':
      return { kind: 'elsewhere' };
    case 'server': {
      const url = await personalReceiptUrl(ref).catch(() => null);
      return url ? { kind: 'image', uri: url } : { kind: 'unavailable' };
    }
    default:
      return { kind: 'unavailable' };
  }
}
