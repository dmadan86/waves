/**
 * import-report — a file that would not import, sent by its owner so the team
 * can fix the reader (bank statement, group/Splitwise import, and later Money
 * Manager).
 *
 * Opt-in, per failure: the app calls this only when the person taps "Send this
 * file to help fix it" on the error. Nothing here runs on its own.
 *
 * Two callers, told apart by the body's `action`:
 *
 *  - The app (a signed-in user's JWT), no action: store one report.
 *      method -> R2 configured -> body size -> auth -> rate limit (5 a day) ->
 *      validation (source, type, size, the bytes match the type) -> redact text
 *      again -> hash -> row (deduped per person + hash) -> R2 PUT.
 *    A text file is redacted on the phone; it is redacted again here with the
 *    same pure function, so an old or buggy app still cannot store an account
 *    number. A PDF or photo cannot be, and the app says so before the tap.
 *    The file's contents are never logged.
 *
 *  - The admin console (`action: 'download' | 'delete'`), authorised by a
 *    bearer equal to `IMPORT_REPORT_ADMIN_SECRET` (>= 32 chars) or the service
 *    role key. `download` mints a 5-minute presigned GET; `delete` removes the
 *    row and the object now.
 *
 * Dependencies are injected so the whole flow can be driven in a test.
 */

import {
  IMPORT_REPORT_MAX_BYTES,
  IMPORT_REPORT_MIME_TYPES,
  IMPORT_REPORT_SOURCES,
  isRedactableMime,
  redactReportText,
  sanitiseReportFileName,
  sanitiseReportMessage,
  type ImportReportMime,
} from '../_shared/core.js';
import { HttpError, json, type SupabaseClient } from '../_shared/auth.ts';
import { safeEqual } from '../revenuecat-webhook/handler.ts';

/** base64 of 10 MB is ~13.4 MB; the rest is JSON framing and metadata. */
export const MAX_BODY_BYTES = 14 * 1024 * 1024;
/** How long an admin download link lives. An R2 presign cannot be revoked. */
export const DOWNLOAD_TTL_SECONDS = 300;

const EXTENSION: Record<ImportReportMime, string> = {
  'text/csv': 'csv',
  'text/plain': 'txt',
  'application/json': 'json',
  'application/x-ofx': 'ofx',
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface R2Handle {
  /** Signs a request (the real one is aws4fetch's AwsClient). */
  sign(request: Request, options: unknown): Promise<Request>;
  fetch(input: string, init?: RequestInit): Promise<Response>;
}

export interface Deps {
  env: (name: string) => string | undefined;
  /** The caller's client (their JWT), or null when there is no Authorization header. */
  caller: SupabaseClient | null;
  service: SupabaseClient;
  r2Configured: () => boolean;
  /** The R2 client and the S3 URL of a key in the bucket. */
  r2: () => { client: R2Handle; urlFor: (key: string) => string };
  rateLimit: (profileId: string) => Promise<void>;
}

function fail(status: number, code: string, message: string): HttpError {
  return new HttpError(status, code, message);
}

function str(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, max) : null;
}

export function decodeBase64(value: string): Uint8Array {
  const clean = value.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4 === 1) {
    throw fail(400, 'INVALID_FILE', 'The file is not valid base64');
  }
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const startsWith = (bytes: Uint8Array, head: number[], at = 0) =>
  head.every((byte, i) => bytes[at + i] === byte);

/** Do the bytes look like the type they claim? A text type must be text. */
export function matchesType(bytes: Uint8Array, mime: ImportReportMime): boolean {
  switch (mime) {
    case 'application/pdf':
      return startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]); // %PDF-
    case 'image/jpeg':
      return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp':
      return (
        startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
        startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
      );
    default: {
      // Text: no NUL bytes in the first 64 KB (a zip or a binary would have them).
      const head = bytes.subarray(0, 65536);
      for (const byte of head) if (byte === 0) return false;
      return true;
    }
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BODY_BYTES) throw fail(413, 'FILE_TOO_LARGE', 'That file is too large');
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) throw fail(413, 'FILE_TOO_LARGE', 'That file is too large');
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error();
    return parsed as Record<string, unknown>;
  } catch {
    throw fail(400, 'INVALID_REQUEST', 'Send a JSON body');
  }
}

/** The admin console's bearer: its own secret when set, else the service role key. */
export function adminAuthorised(
  authorization: string | null,
  env: (name: string) => string | undefined,
): boolean {
  const presented = authorization ?? '';
  const secret = env('IMPORT_REPORT_ADMIN_SECRET');
  if (secret && secret.length >= 32 && safeEqual(presented, `Bearer ${secret}`)) return true;
  const service = env('SUPABASE_SERVICE_ROLE_KEY');
  return Boolean(service) && safeEqual(presented, `Bearer ${service}`);
}

async function handleAdmin(
  request: Request,
  body: Record<string, unknown>,
  deps: Deps,
): Promise<Response> {
  if (!adminAuthorised(request.headers.get('Authorization'), deps.env)) {
    throw fail(401, 'NOT_AUTHORISED', 'This action is for the admin console');
  }
  const id = typeof body.id === 'string' && UUID.test(body.id) ? body.id : null;
  if (!id) throw fail(400, 'INVALID_REQUEST', 'id must be a report id');

  if (body.action === 'download') {
    const { data, error } = await deps.service.rpc('waves_admin_import_report', { p_id: id });
    if (error) throw fail(500, 'INTERNAL', error.message);
    const key = (data as { r2_key?: unknown } | null)?.r2_key;
    if (typeof key !== 'string') throw fail(404, 'NOT_FOUND', 'No such report');
    const { client, urlFor } = deps.r2();
    const url = new URL(urlFor(key));
    url.searchParams.set('X-Amz-Expires', String(DOWNLOAD_TTL_SECONDS));
    const signed = await client.sign(new Request(url), { aws: { signQuery: true } });
    return json({ url: signed.url, expiresIn: DOWNLOAD_TTL_SECONDS });
  }

  // delete: the row first (the trigger queues its key), then the object, then
  // the queue entry. If R2 refuses, the key stays queued for storage-sweep.
  const { data: key, error } = await deps.service.rpc('waves_admin_import_report_delete', {
    p_id: id,
  });
  if (error) throw fail(500, 'INTERNAL', error.message);
  if (typeof key !== 'string') return json({ deleted: false });
  const { client, urlFor } = deps.r2();
  const response = await client.fetch(urlFor(key), { method: 'DELETE' });
  if (response.ok || response.status === 404) {
    await deps.service.rpc('waves_import_report_orphan_clear', { p_r2_key: key });
  }
  return json({ deleted: true });
}

export async function handleImportReport(request: Request, deps: Deps): Promise<Response> {
  if (request.method !== 'POST') throw fail(405, 'METHOD_NOT_ALLOWED', 'Use POST');
  if (!deps.r2Configured()) {
    throw fail(503, 'IMPORT_REPORT_UNAVAILABLE', 'Sending a file is not available right now');
  }

  const body = await readBody(request);
  if (body.action === 'download' || body.action === 'delete') {
    return handleAdmin(request, body, deps);
  }
  if (body.action !== undefined) throw fail(400, 'INVALID_REQUEST', 'Unknown action');

  if (!deps.caller) throw fail(401, 'NOT_AUTHENTICATED', 'Sign in first');
  const { data: user, error: userError } = await deps.caller.auth.getUser();
  const profileId = user?.user?.id;
  if (userError || !profileId) throw fail(401, 'NOT_AUTHENTICATED', 'Sign in first');

  await deps.rateLimit(profileId);

  const source = IMPORT_REPORT_SOURCES.find((s) => s === body.source);
  if (!source) throw fail(400, 'INVALID_REQUEST', 'source is not one we know');
  const mime = IMPORT_REPORT_MIME_TYPES.find((m) => m === body.mime);
  if (!mime) throw fail(415, 'UNSUPPORTED_TYPE', 'That kind of file cannot be sent');
  if (typeof body.base64 !== 'string' || body.base64 === '') {
    throw fail(400, 'INVALID_FILE', 'The file is missing');
  }
  if (body.base64.length > Math.ceil(IMPORT_REPORT_MAX_BYTES / 3) * 4 + 4) {
    throw fail(413, 'FILE_TOO_LARGE', 'That file is too large');
  }
  let bytes = decodeBase64(body.base64);
  if (bytes.length === 0) throw fail(400, 'INVALID_FILE', 'The file is empty');
  if (bytes.length > IMPORT_REPORT_MAX_BYTES)
    throw fail(413, 'FILE_TOO_LARGE', 'That file is too large');
  if (!matchesType(bytes, mime)) {
    throw fail(415, 'UNSUPPORTED_TYPE', 'The file does not match its type');
  }

  const redactable = isRedactableMime(mime);
  if (redactable) {
    // Second line of defence; idempotent over what the phone already masked.
    const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    bytes = new TextEncoder().encode(redactReportText(text));
  }

  const fileName = sanitiseReportFileName(str(body.fileName, 300) ?? 'file');
  const errorMessage = str(body.errorMessage, 2000);
  const sha256 = await sha256Hex(bytes);

  const { data: created, error: createError } = await deps.service.rpc(
    'waves_import_report_create',
    {
      p_profile_id: profileId,
      p_source: source,
      p_file_name: fileName,
      p_mime: mime,
      p_size_bytes: bytes.length,
      p_sha256: sha256,
      p_redacted: redactable,
      p_error_stage: str(body.errorStage, 40)?.replace(/[^\w.-]/g, '') ?? null,
      p_error_code: str(body.errorCode, 60)?.replace(/[^\w.-]/g, '') ?? null,
      p_error_message: errorMessage ? sanitiseReportMessage(errorMessage) : null,
      p_app_version: str(body.appVersion, 40)?.replace(/[^\w.+-]/g, '') ?? null,
      p_platform: str(body.platform, 20)?.replace(/[^\w-]/g, '') ?? null,
      p_locale: str(body.locale, 20)?.replace(/[^\w-]/g, '') ?? null,
      p_ext: EXTENSION[mime],
    },
  );
  if (createError) throw fail(500, 'INTERNAL', createError.message);
  const row = created as { id: string; r2_key: string | null; duplicate: boolean } | null;
  if (!row?.id) throw fail(500, 'INTERNAL', 'No report row');
  if (row.duplicate || !row.r2_key) return json({ status: 'duplicate', id: row.id });

  const { client, urlFor } = deps.r2();
  let stored = false;
  try {
    const response = await client.fetch(urlFor(row.r2_key), {
      method: 'PUT',
      body: bytes,
      headers: { 'content-type': mime, 'content-length': String(bytes.length) },
    });
    stored = response.ok;
  } catch {
    stored = false;
  }
  if (!stored) {
    // Take the row back so trying again is not refused as a duplicate.
    await deps.service.rpc('waves_import_report_forget', { p_id: row.id });
    throw fail(502, 'IMPORT_REPORT_STORE_FAILED', 'The file could not be stored. Try again later.');
  }

  // Metadata only: never the file, its name, or the message.
  console.log(
    JSON.stringify({ fn: 'import-report', source, mime, size: bytes.length, redacted: redactable }),
  );
  return json({ status: 'received', id: row.id });
}
