/**
 * Cloudflare R2 access for edge functions (A44).
 *
 * One physical R2 bucket holds every image, namespaced by the old Supabase
 * bucket name: the key for an object is `<logicalBucket>/<path>`. The client
 * never reaches R2 directly — `r2-sign` brokers presigned URLs — but the server
 * side (receipt OCR) still has to read a receipt image back, and it may live in
 * R2 or, for anything uploaded before the cut-over, in Supabase Storage. This
 * module is the shared seam both concerns build on.
 */

import { AwsClient } from 'npm:aws4fetch@1';

import { HttpError, type AppSchema, type SupabaseClient } from './auth.ts';

export const LOGICAL_BUCKETS = [
  'receipts',
  'group-photos',
  'avatars',
  'captures',
  'trip-photos',
  'settlement-proofs',
  'expense-attachments',
  'company-entry-images',
] as const;
export type LogicalBucket = (typeof LOGICAL_BUCKETS)[number];

/**
 * Buckets whose objects are visible to a strict sub-group (the "parties"), not
 * the whole group. They are brokered differently by `r2-sign`: the party check
 * is repeated at presign time, the read is authorised by SUBJECT id (not a
 * client-supplied key), there is NO Supabase-Storage dual-read fallback (they are
 * new, every object is in R2), and their presigned URLs are short-lived —
 * because an R2 presign cannot be revoked, so the TTL is the exposure window.
 */
export const RESTRICTED_BUCKETS = new Set<LogicalBucket>([
  'settlement-proofs',
  'expense-attachments',
  'company-entry-images',
]);

/** 60 s, not the usual hour: the window an un-revocable restricted URL survives. */
export const RESTRICTED_URL_TTL_SECONDS = 60;

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new HttpError(500, 'MISCONFIGURED', `${name} is not set`);
  return value;
}

/** True when R2 is configured at all — lets a server path fall back cleanly. */
export function r2Configured(): boolean {
  return Boolean(
    Deno.env.get('R2_ACCOUNT_ID') &&
    Deno.env.get('R2_BUCKET') &&
    Deno.env.get('R2_ACCESS_KEY_ID') &&
    Deno.env.get('R2_SECRET_ACCESS_KEY'),
  );
}

let client: AwsClient | null = null;

/** The account and its keys, without a bucket: for `business-ota`, whose bucket is its own. */
export function r2Account(): { client: AwsClient; endpoint: string } {
  const accountId = requiredEnv('R2_ACCOUNT_ID');
  if (!client) {
    client = new AwsClient({
      accessKeyId: requiredEnv('R2_ACCESS_KEY_ID'),
      secretAccessKey: requiredEnv('R2_SECRET_ACCESS_KEY'),
      service: 's3',
      region: 'auto',
    });
  }
  return { client, endpoint: `https://${accountId}.r2.cloudflarestorage.com` };
}

export function r2(): { client: AwsClient; endpoint: string; bucket: string } {
  return { ...r2Account(), bucket: requiredEnv('R2_BUCKET') };
}

/** The over-the-air update bucket: `OTA_R2_BUCKET`, else the photo bucket. */
export function otaR2(): { client: AwsClient; endpoint: string; bucket: string } {
  const bucket = Deno.env.get('OTA_R2_BUCKET') || requiredEnv('R2_BUCKET');
  return { ...r2Account(), bucket };
}

/** Every Waves Business object sits under this prefix, so no key can be shared with personal Waves. */
export const BUSINESS_KEY_PREFIX = 'business/';

/** The S3 URL for an object, each path segment percent-encoded. */
export function objectUrl(
  logicalBucket: LogicalBucket,
  path: string,
  schema: AppSchema = 'public',
): string {
  return rawObjectUrl(
    `${schema === 'business' ? BUSINESS_KEY_PREFIX : ''}${logicalBucket}/${path}`,
  );
}

/**
 * The S3 URL for a full key that is not under a logical bucket: the private
 * `import-reports/` prefix, which r2-sign never brokers (it only knows
 * LOGICAL_BUCKETS), so no client can mint a URL for one.
 */
export function rawObjectUrl(key: string): string {
  const { endpoint, bucket } = r2();
  const encoded = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${endpoint}/${bucket}/${encoded}`;
}

/**
 * Read an object's bytes for server-side use, from whichever backend holds it.
 *
 * The ledger is the source of truth for "is this in R2": a row means yes. Absent
 * a row the object predates the migration and is fetched from Supabase Storage
 * with the service role — the same dual-read `r2-sign`'s `get` performs, but
 * returning bytes rather than a URL.
 */
export async function readObjectBytes(
  service: SupabaseClient,
  logicalBucket: LogicalBucket,
  path: string,
): Promise<Uint8Array> {
  if (r2Configured()) {
    const { data, error } = await service
      .from('storage_objects')
      .select('path')
      .eq('logical_bucket', logicalBucket)
      .eq('path', path)
      .eq('pending', false)
      .maybeSingle();
    // A lookup failure is not "the object is on the old backend" — falling through
    // on error would fetch the wrong place or 404 a live R2 object. Surface it.
    if (error) throw new HttpError(500, 'LEDGER_LOOKUP_FAILED', error.message);
    if (data) {
      const response = await r2().client.fetch(objectUrl(logicalBucket, path));
      if (!response.ok) throw new HttpError(404, 'NOT_FOUND', 'Object not found in R2');
      return new Uint8Array(await response.arrayBuffer());
    }
  }

  if (RESTRICTED_BUCKETS.has(logicalBucket)) {
    throw new HttpError(404, 'NOT_FOUND', 'Restricted object not found in R2');
  }
  const { data, error } = await service.storage.from(logicalBucket).download(path);
  if (error || !data) throw new HttpError(404, 'NOT_FOUND', 'Object not found');
  return new Uint8Array(await data.arrayBuffer());
}

// ──────────────────────────────────────────────────────────── thumbnails ──

/**
 * A low-resolution copy of an image is stored beside it at `<path>.thumb.jpg`,
 * uploaded by the client that uploaded the original. The key is derived, so no
 * table needs a column for it, and every rule that guards the original guards
 * the thumbnail too: `r2-sign` authorises a thumbnail path exactly as it
 * authorises its base path. The app keeps the same constant in
 * `apps/mobile/src/lib/storage/thumbKey.ts`; the two must agree.
 */
export const THUMB_SUFFIX = '.thumb.jpg';

/** A thumbnail is ~320px JPEG, tens of KB. Anything far past that is not one. */
export const MAX_THUMB_BYTES = 512 * 1024;

/** The thumbnail key for an object path. */
export function thumbPathFor(path: string): string {
  return `${path}${THUMB_SUFFIX}`;
}

/**
 * The original's path when `path` names a thumbnail, or null when it is an
 * ordinary object. Only the base is returned, never validated here: the caller
 * runs it through the same path checks as any other key.
 */
export function thumbBase(path: string): string | null {
  if (!path.endsWith(THUMB_SUFFIX) || path.length === THUMB_SUFFIX.length) return null;
  return path.slice(0, -THUMB_SUFFIX.length);
}
