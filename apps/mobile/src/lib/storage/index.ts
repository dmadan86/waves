/**
 * One seam for every image the app stores (A44).
 *
 * Historically each uploader called `backend.storage.from(bucket)…` inline.
 * Storage now has two backends — Cloudflare R2 for everything uploaded since the
 * cut-over, Supabase Storage for anything before it — and the client must not
 * care which. Every read, write and delete goes through here.
 *
 * When R2 is switched on (`EXPO_PUBLIC_R2_ENABLED`), writes are brokered by the
 * `r2-sign` edge function: the client holds no R2 credential, so it asks for a
 * presigned PUT, uploads straight to R2, then asks the function to record the
 * object (which is where the free-tier storage ceiling is enforced). Reads ask
 * the same function for a URL and it resolves whichever backend holds the object.
 *
 * With R2 off, this is exactly the old behaviour — a direct Supabase Storage
 * call — so the seam is safe to ship before any R2 secret exists.
 */

import { decode } from 'base64-arraybuffer';

import { backend } from '@/lib/backend';
import { SIGNED_URL_ABSENT, signedUrlKey, signedUrls, type MintResult } from '@/lib/signedUrlCache';

import { wantsThumbnail } from './thumbKey';

/** The four private buckets. Values match the R2 namespace and the old bucket. */
export type LogicalBucket =
  | 'receipts'
  | 'group-photos'
  // Group Photos tab (docs/group-photos.md): `<groupId>/<photoId>.<ext>`.
  | 'trip-photos'
  | 'avatars'
  | 'captures'
  | 'settlement-proofs'
  | 'expense-attachments'
  | 'company-entry-images';

/**
 * Buckets whose objects are party-only. Their read is by SUBJECT id (the server
 * resolves the key from the party-gated row), their URLs are short-lived, and
 * they only exist on R2 — so these helpers require R2 to be enabled.
 */
const RESTRICTED_BUCKETS: ReadonlySet<LogicalBucket> = new Set([
  'settlement-proofs',
  'expense-attachments',
  'company-entry-images',
]);

/**
 * The free-tier storage ceiling was hit. Thrown so a caller can show the upgrade
 * prompt instead of a generic failure — the one refusal the person can act on.
 */
export class StorageCapError extends Error {
  constructor(message = 'You have reached your free storage limit.') {
    super(message);
    this.name = 'StorageCapError';
  }
}

/**
 * `r2-sign` refused to replace or remove a group receipt / album photo because
 * the caller neither uploaded it nor administers the group (NOT_UPLOADER).
 * Retrying cannot help, so a caller should say so and stop, not loop.
 */
export class NotUploaderError extends Error {
  constructor(message = 'Only the person who added this image, or a group admin, can change it.') {
    super(message);
    this.name = 'NotUploaderError';
  }
}

/**
 * `r2-sign` refused a personal receipt write because keeping receipts on Waves
 * is a paid feature (STORAGE_PAID_ONLY). The caller offers the upgrade.
 */
export class StoragePaidOnlyError extends Error {
  constructor(message = 'Storing receipts on Waves is a paid feature') {
    super(message);
    this.name = 'StoragePaidOnlyError';
  }
}

/** `r2-sign` answered 404 NOT_FOUND: the object does not exist (yet). */
export class ObjectNotFoundError extends Error {
  constructor(message = 'No such object') {
    super(message);
    this.name = 'ObjectNotFoundError';
  }
}

export function r2Enabled(): boolean {
  return process.env.EXPO_PUBLIC_R2_ENABLED === 'true';
}

/** Cap on one presigned upload, so a stalled connection fails and retries later. */
const PUT_TIMEOUT_MS = 120_000;

const SIGNED_URL_TTL_SECONDS = 60 * 60;

/**
 * Turn a failed `r2-sign` invocation into either a `StorageCapError` (a 402 the
 * caller handles) or a plain Error. supabase-js hands back the raw `Response` on
 * a non-2xx, so the JSON `code` is read from there.
 */
async function asStorageError(error: unknown): Promise<Error> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === 'function') {
    try {
      const parsed = (await context.clone().json()) as { code?: string; message?: string };
      if (parsed.code === 'STORAGE_CAP') return new StorageCapError(parsed.message);
      if (parsed.code === 'NOT_FOUND') return new ObjectNotFoundError(parsed.message);
      if (parsed.code === 'NOT_UPLOADER') return new NotUploaderError(parsed.message);
      if (parsed.code === 'STORAGE_PAID_ONLY') return new StoragePaidOnlyError(parsed.message);
      if (parsed.message) return new Error(parsed.message);
    } catch {
      // Not JSON — fall through to the generic message below.
    }
  }
  return error instanceof Error ? error : new Error('Storage request failed');
}

async function signCall(
  body: Record<string, unknown>,
): Promise<{ url?: string; headers?: Record<string, string> }> {
  const { data, error } = await backend.functions.invoke('r2-sign', { body });
  if (error) throw await asStorageError(error);
  return (data ?? {}) as { url?: string; headers?: Record<string, string> };
}

export interface PutImageInput {
  bucket: LogicalBucket;
  /** Object path within the bucket, e.g. `<groupId>/cover.webp`. */
  path: string;
  base64: string;
  contentType: string;
  /** The group the bytes are charged to, for the storage-cap rule. */
  groupId?: string | null;
  /**
   * For a restricted bucket, the subject (settlement id / expense id) the object
   * belongs to. `r2-sign` re-checks the caller is a party to it before signing.
   */
  subjectId?: string | null;
}

/**
 * Store an image and return its path (unchanged — the path is what the owning
 * row keeps, so nothing downstream has to learn a new value).
 *
 * @throws {StorageCapError} when a free account is out of storage.
 */
export async function putImage(input: PutImageInput): Promise<string> {
  // Covers and avatars are overwritten in place at the same path, so a URL
  // minted for the old bytes must not be handed out again — expo-image would
  // show them from its cache. Dropped again once the upload settles, in case a
  // reader minted in between.
  signedUrls.invalidate(signedUrlKey(input.bucket, input.path));
  let stored: string;
  try {
    stored = await uploadImage(input);
  } finally {
    signedUrls.invalidate(signedUrlKey(input.bucket, input.path));
  }
  // A group image gets a small copy beside it (`thumbKey.ts`), so every member's
  // phone can keep it offline without downloading the original. Not awaited:
  // the original is what the caller is waiting for, and an image with no
  // thumbnail still works — other phones shrink the original themselves. Loaded
  // lazily so this seam does not pull the image pipeline into every importer.
  if (wantsThumbnail(input.bucket, input.path)) {
    void import('./thumbUpload')
      .then(({ uploadThumbnailFor }) => uploadThumbnailFor(input, decode(input.base64)))
      .catch(() => {});
  }
  return stored;
}

async function uploadImage(input: PutImageInput): Promise<string> {
  const bytes = decode(input.base64);

  if (RESTRICTED_BUCKETS.has(input.bucket)) {
    // Party-only buckets live only on R2 and are brokered by subject, never a
    // raw path on the old backend. Without R2 there is nowhere safe to put them.
    if (!r2Enabled()) throw new Error('Private attachments need cloud storage enabled');
    if (!input.subjectId) throw new Error('A private attachment needs its subject');
  }

  if (!r2Enabled()) {
    const { error } = await backend.storage
      .from(input.bucket)
      .upload(input.path, bytes, { contentType: input.contentType, upsert: true });
    if (error) throw new Error(error.message);
    return input.path;
  }

  const { url, headers } = await signCall({
    action: 'put',
    bucket: input.bucket,
    path: input.path,
    contentType: input.contentType,
    contentLength: bytes.byteLength,
    groupId: input.groupId ?? null,
    subjectId: input.subjectId ?? null,
  });
  if (!url) throw new Error('Could not start the upload');

  // Straight to R2 with the presigned URL. The same ArrayBuffer the Supabase
  // SDK uploads today, PUT by hand.
  // A stalled connection must fail (and retry later) rather than hang the queue forever.
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PUT_TIMEOUT_MS);
  const put = await fetch(url, {
    method: 'PUT',
    // Exactly the headers the URL was signed with (company images are write-once).
    headers: { 'content-type': input.contentType, ...headers },
    body: bytes,
    signal: abort.signal,
  })
    .finally(() => clearTimeout(timer))
    .catch(async (cause) => {
      // The PUT never reached R2 (offline, DNS, aborted). `put` already reserved
      // this path's bytes, so release the reservation here too — the same cleanup
      // the non-2xx branch below does — or a network failure leaks cap until the
      // sweep. `release` only clears a pending reservation, never a committed image.
      await signCall({
        action: 'release',
        bucket: input.bucket,
        path: input.path,
        subjectId: input.subjectId ?? null,
      }).catch(() => {});
      throw new Error(`Upload failed: ${cause instanceof Error ? cause.message : 'network error'}`);
    });
  if (!put.ok) {
    // `put` already reserved this path's bytes against the cap. The upload did
    // not land, so release the reservation rather than leave it holding cap until
    // the 30-minute sweep. `release` (not `delete`) only clears a pending
    // reservation, so a failed *replacement* never touches the committed image
    // that is already there. Best-effort: the sweep is the backstop either way.
    await signCall({
      action: 'release',
      bucket: input.bucket,
      path: input.path,
      subjectId: input.subjectId ?? null,
    }).catch(() => {});
    throw new Error(`Upload failed (${put.status})`);
  }

  // Record it — and hit the real cap boundary, which can still refuse here.
  await signCall({
    action: 'commit',
    bucket: input.bucket,
    path: input.path,
    contentType: input.contentType,
    groupId: input.groupId ?? null,
    subjectId: input.subjectId ?? null,
  });
  return input.path;
}

/**
 * Upload one company file (any accepted type, up to 25 MB) at `cf/<groupId>/<fileId>`. The same three steps as an image
 * (reserve + presigned PUT, then commit at the true size), but from raw bytes. Returns the key the file row keeps.
 *
 * @throws {StorageCapError} when the company is out of storage.
 */
export async function putCompanyFile(input: {
  groupId: string;
  fileId: string;
  bytes: Uint8Array;
  contentType: string;
}): Promise<string> {
  if (!r2Enabled()) throw new Error('Files need cloud storage enabled');
  const path = `cf/${input.groupId}/${input.fileId}`;
  const ids = { bucket: 'company-entry-images', path, subjectId: input.fileId };
  const { url, headers } = await signCall({
    action: 'put',
    ...ids,
    contentType: input.contentType,
    contentLength: input.bytes.byteLength,
    groupId: input.groupId,
  });
  if (!url) throw new Error('Could not start the upload');
  const put = await fetch(url, {
    method: 'PUT',
    headers: { 'content-type': input.contentType, ...headers },
    // A copy trimmed to exactly the file's bytes (the picker's buffer may be a larger view).
    body: input.bytes.slice().buffer as ArrayBuffer,
  }).catch(() => null);
  if (!put?.ok) {
    await signCall({ action: 'release', ...ids }).catch(() => {});
    throw new Error(put ? `Upload failed (${put.status})` : 'Upload failed');
  }
  await signCall({
    action: 'commit',
    ...ids,
    contentType: input.contentType,
    groupId: input.groupId,
  });
  return path;
}

/**
 * Resolve a restricted object to a short-lived URL — by SUBJECT, never a path.
 * The server looks up the party-gated row and signs its stored key, so a
 * non-party (who cannot see the row) gets nothing. Null when not visible or not
 * yet uploaded — a blank, never a thrown screen.
 */
export async function restrictedImageUrl(
  bucket: LogicalBucket,
  subjectId: string | null,
  path: string | null,
): Promise<string | null> {
  if (!subjectId || !path || !r2Enabled()) return null;
  try {
    const { url } = await signCall({ action: 'get', bucket, subjectId, path });
    return url ?? null;
  } catch {
    return null;
  }
}

/** Delete a restricted object. The party check is by subject; the path is the
 *  key to remove (freeing the bytes early, so a rotated/removed proof's cached
 *  URL 404s within its 60s TTL). Best-effort. */
export async function removeRestrictedImage(
  bucket: LogicalBucket,
  subjectId: string,
  path: string,
): Promise<void> {
  if (!r2Enabled()) return;
  await signCall({ action: 'delete', bucket, subjectId, path }).catch(() => {});
}

/**
 * Resolve an object path to a displayable URL, or null when it cannot be
 * resolved — a missing image is a blank, never a thrown screen.
 */
export async function imageUrl(bucket: LogicalBucket, path: string | null): Promise<string | null> {
  if (!path) return null;
  // One URL per object, shared by every reader until it nears expiry (see
  // `signedUrlCache`) — so a list of avatars is one request per person, not per
  // row per mount, and the same URL keeps expo-image's cache warm.
  return signedUrls.get(signedUrlKey(bucket, path), () => mintImageUrl(bucket, path));
}

async function mintImageUrl(bucket: LogicalBucket, path: string): Promise<MintResult> {
  if (!r2Enabled()) {
    const { data, error } = await backend.storage
      .from(bucket)
      .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
    if (error) return null;
    return data?.signedUrl ?? null;
  }

  try {
    const { url } = await signCall({ action: 'get', bucket, path });
    return url ?? null;
  } catch (caught) {
    // A 404 is an answer, not a hiccup: remember it so the next focus does not
    // ask again. Anything else (offline, 5xx) stays uncached and retries.
    return caught instanceof ObjectNotFoundError ? SIGNED_URL_ABSENT : null;
  }
}

/**
 * Delete an object from whichever backend holds it. Throws when the delete
 * fails, so a caller does not record a removal (or clear its UI) for bytes that
 * are still there — the R2 path already threw; this makes the Supabase path
 * match instead of swallowing the error.
 */
export async function removeImage(bucket: LogicalBucket, path: string | null): Promise<void> {
  if (!path) return;
  signedUrls.invalidate(signedUrlKey(bucket, path));

  if (!r2Enabled()) {
    const { error } = await backend.storage.from(bucket).remove([path]);
    if (error) throw new Error(error.message);
    return;
  }
  await signCall({ action: 'delete', bucket, path });
}
