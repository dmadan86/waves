/**
 * Receipt photos of Personal ("Me") entries, kept ONLY on this phone.
 *
 * Files sit in the app's private document folder, one folder per account:
 * `personal-photos/<owner id>/<id>.<ext>`. The entry's synced blob holds only
 * `local:<id>.<ext>` (see `personalPhotosPure`), which tells another device there
 * is a photo but not where to get it: nothing is uploaded. Like rental documents
 * (`propertyDocs`), they stay through a sign-out, so signing back in to the same
 * account finds them, and go when the account is deleted.
 */

import { randomUUID } from 'expo-crypto';
import * as FileSystem from 'expo-file-system';

import { localPhotoFileName, localReceiptRef, looksLikeImage } from './personalPhotosPure';

const root = () => new FileSystem.Directory(FileSystem.Paths.document, 'personal-photos');
const ownerDir = (ownerId: string) => new FileSystem.Directory(root(), ownerId);

function safeOwner(ownerId: string): boolean {
  return /^[A-Za-z0-9-]{1,64}$/.test(ownerId);
}

function fileOf(ownerId: string, ref: string | null | undefined): FileSystem.File | null {
  const name = localPhotoFileName(ref);
  if (!name || !safeOwner(ownerId)) return null;
  return new FileSystem.File(ownerDir(ownerId), name);
}

/** The photo is a real, non-empty image file. */
async function verified(f: FileSystem.File): Promise<boolean> {
  try {
    return f.exists && f.size > 0 && looksLikeImage(await f.bytes());
  } catch {
    return false;
  }
}

/** Copy a picked photo (cache uri) into this owner's folder and return the ref the entry keeps. */
export async function savePersonalPhoto(input: {
  ownerId: string;
  uri: string;
  mimeType?: string | null;
}): Promise<string> {
  const ref = localReceiptRef(randomUUID(), input.mimeType);
  const dest = fileOf(input.ownerId, ref);
  if (!dest) throw new Error('bad owner');
  ownerDir(input.ownerId).create({ intermediates: true, idempotent: true });
  new FileSystem.File(input.uri).copy(dest);
  if (!(await verified(dest))) {
    deleteQuietly(dest);
    throw new Error('photo not saved');
  }
  return ref;
}

/**
 * Download a photo into this owner's folder and return its ref, only once the file is there, is
 * not empty and reads as an image. Throws (leaving nothing behind) otherwise.
 */
export async function downloadPersonalPhoto(ownerId: string, url: string): Promise<string> {
  const ref = localReceiptRef(randomUUID(), 'image/jpeg');
  const dest = fileOf(ownerId, ref);
  if (!dest) throw new Error('bad owner');
  const part = new FileSystem.File(ownerDir(ownerId), `${localPhotoFileName(ref)}.part`);
  ownerDir(ownerId).create({ intermediates: true, idempotent: true });
  try {
    await FileSystem.File.downloadFileAsync(url, part, { idempotent: true });
    if (!(await verified(part))) throw new Error('download is not a photo');
    part.move(dest);
    if (!(await verified(dest))) throw new Error('photo not saved');
    return ref;
  } catch (caught) {
    deleteQuietly(part);
    deleteQuietly(dest);
    throw caught;
  }
}

/** The file uri of a photo on this phone, or null when it is not here. */
export function personalPhotoUri(
  ownerId: string | null | undefined,
  ref: string | null | undefined,
): string | null {
  if (!ownerId) return null;
  const f = fileOf(ownerId, ref);
  try {
    return f && f.exists && f.size > 0 ? f.uri : null;
  } catch {
    return null;
  }
}

/** The photo as base64 (for "Move to family", which hands it to a group). Null when not here. */
export async function readPersonalPhotoBase64(
  ownerId: string | null | undefined,
  ref: string | null | undefined,
): Promise<string | null> {
  if (!ownerId) return null;
  const f = fileOf(ownerId, ref);
  if (!f || !f.exists) return null;
  return f.base64();
}

/** Delete one photo from this phone. Never throws. */
export function deletePersonalPhoto(
  ownerId: string | null | undefined,
  ref: string | null | undefined,
): void {
  if (!ownerId) return;
  const f = fileOf(ownerId, ref);
  if (f) deleteQuietly(f);
}

/** Delete every Personal photo of this account from this phone. Account deletion only; never throws. */
export function wipePersonalPhotos(ownerId: string | null | undefined): void {
  if (!ownerId || !safeOwner(ownerId)) return;
  try {
    const dir = ownerDir(ownerId);
    if (dir.exists) dir.delete();
  } catch {
    // Best effort: the account is already gone.
  }
}

function deleteQuietly(f: FileSystem.File): void {
  try {
    if (f.exists) f.delete();
  } catch {
    // Nothing points at it; it is only space.
  }
}
