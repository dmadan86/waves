/**
 * r2-sign — the only door between the app and Cloudflare R2 (A44).
 *
 * The client never holds an R2 credential: a leaked S3 key is the whole bucket.
 * Instead every read, write and delete is brokered here.
 *
 *   put    → authorise, check the storage ceiling, mint a presigned PUT URL.
 *   commit → after the client's PUT lands, HEAD the object for its true size and
 *            record it in the ledger (the real cap boundary; over-cap or
 *            over-size objects are deleted and refused).
 *   get    → authorise a read, then return an R2 presigned GET for objects the
 *            ledger knows, or a Supabase signed URL for anything still on the
 *            old backend (dual-read; "new uploads only" migration).
 *   delete → authorise, remove from R2, release the ledger row.
 *
 * Authorisation mirrors the Supabase Storage RLS the buckets used to carry:
 * group objects need group membership (and replacing or removing an existing
 * receipt / album photo needs its uploader or a group admin), a group photo
 * needs the paid gate to write, personal objects need to be the owner's, and an avatar is readable by
 * anyone sharing a group with its owner.
 *
 * The request handling lives here as a pure function taking its side-effecting
 * boundaries (the Supabase clients, the R2 client, the object-URL builder) as
 * injected dependencies, so it can be unit-tested without Deno, a network or a
 * real bucket. `index.ts` is the thin `Deno.serve` shell that wires the real
 * implementations in.
 */

import {
  errorResponse,
  HttpError,
  json,
  personalOnly,
  requireMembership,
  type AppSchema,
  type SupabaseClient,
} from '../_shared/auth.ts';
import { handleCompanyFile } from './companyFile.ts';
import {
  LOGICAL_BUCKETS,
  type LogicalBucket,
  MAX_THUMB_BYTES,
  RESTRICTED_BUCKETS,
  RESTRICTED_URL_TTL_SECONDS,
  thumbBase,
  thumbPathFor,
} from '../_shared/r2.ts';

/** Presigned URLs live an hour, exactly like the Supabase signed URLs they replace. */
const URL_TTL_SECONDS = 60 * 60;

/**
 * A single-object hard ceiling, the R2 equivalent of the old per-bucket
 * `file_size_limit`. Receipts got the largest budget (10 MB); nothing legitimate
 * this app uploads is bigger, so a HEAD past this is a client sending something
 * it should not and the object is dropped rather than stored.
 */
const MAX_OBJECT_BYTES = 12 * 1024 * 1024;

/**
 * The only content types a client may reserve. Every upload the app makes is an
 * image (the shrink pipeline emits webp/jpeg; the picker may hand up png/heic),
 * so this rejects a direct caller trying to park `text/html` or `image/svg+xml`
 * in an image bucket — bytes that, served back under their own content type,
 * would be a stored-XSS vector rather than a receipt. PDF only in the group
 * Photos bucket (below), the one place the app uploads a document.
 */
const ALLOWED_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

/**
 * Group Photos (`trip-photos`, docs/group-photos.md) also hold PDF bills. A PDF
 * is not script-capable when served as `application/pdf`, and nothing else
 * (video, html, svg) is added. A thumbnail is still JPEG only.
 */
const TRIP_PHOTO_CONTENT_TYPES = new Set([...ALLOWED_CONTENT_TYPES, 'application/pdf']);

/**
 * A ceiling refusal from the ledger, as a 402. The code stays `STORAGE_CAP` for
 * both ceilings so installed apps show their storage-full state; the message
 * tells a paid account (held at the paid ceiling, 20270419090000) that
 * upgrading is not the way out.
 */
export function storageCapError(message: string): HttpError {
  return new HttpError(
    402,
    'STORAGE_CAP',
    message.includes('STORAGE_CAP_PAID')
      ? 'You have reached your storage limit; free up space to add more.'
      : 'You have reached your free storage limit; upgrade to add more.',
  );
}

/** The content types a client may store in `bucket`. */
export function allowedContentTypes(bucket: LogicalBucket): ReadonlySet<string> {
  return bucket === 'trip-photos' ? TRIP_PHOTO_CONTENT_TYPES : ALLOWED_CONTENT_TYPES;
}

/**
 * The R2 client seam the handler needs: sign a request into a presigned URL and
 * fetch (HEAD/DELETE) an object. Matches the `aws4fetch` `AwsClient` surface the
 * real `r2()` returns, narrowed to what this function uses.
 */
export interface R2Client {
  sign(request: Request, options?: unknown): Promise<{ url: string }>;
  fetch(input: string, init?: { method: string }): Promise<Response>;
}

/** The side-effecting boundaries `index.ts` injects and tests mock. */
export interface R2SignDeps {
  /** Whose files: personal Waves unless `business-r2-sign` says otherwise. */
  schema?: AppSchema;
  asCaller(request: Request): SupabaseClient;
  asService(): SupabaseClient;
  r2(): { client: R2Client };
  objectUrl(bucket: LogicalBucket, path: string): string;
}

interface Body {
  action?: unknown;
  bucket?: unknown;
  path?: unknown;
  contentType?: unknown;
  contentLength?: unknown;
  groupId?: unknown;
  /**
   * For a restricted bucket, the SUBJECT the object belongs to — a settlement id
   * or an expense id — never a raw object key. The server resolves the key from
   * the party-gated row, so a caller cannot ask for a key it should not have
   * (security review threat (f)).
   */
  subjectId?: unknown;
}

/**
 * What Waves Business stores: its own evidence and files, and the business photo. A profile photo belongs to the
 * shared account, so it can be shown here but is changed through `r2-sign`.
 */
const BUSINESS_BUCKETS: ReadonlySet<LogicalBucket> = new Set([
  'company-entry-images',
  'group-photos',
  'avatars',
]);

function assertBusinessBucket(bucket: LogicalBucket, action: unknown): void {
  if (!BUSINESS_BUCKETS.has(bucket)) throw personalOnly('That kind of file');
  if (bucket === 'avatars' && action !== 'get') {
    throw new HttpError(403, 'ACCOUNT_PHOTO', 'A profile photo is changed through r2-sign');
  }
}

export function readBucket(value: unknown): LogicalBucket {
  if (typeof value !== 'string' || !LOGICAL_BUCKETS.includes(value as LogicalBucket)) {
    throw new HttpError(400, 'BAD_BUCKET', 'Unknown storage bucket');
  }
  return value as LogicalBucket;
}

/**
 * A path is opaque to the caller — it never escapes the bucket it names. `..`,
 * a leading slash or an empty segment could address another prefix once joined
 * to the key, so they are refused here, before any signing.
 */
export function readPath(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
    throw new HttpError(400, 'BAD_PATH', 'Missing object path');
  }
  const segments = value.split('/');
  if (segments.some((s) => s.length === 0 || s === '.' || s === '..')) {
    throw new HttpError(400, 'BAD_PATH', 'Malformed object path');
  }
  return value;
}

/**
 * Split a key into the object it names and the path its authorisation is
 * decided on. An ordinary key is both. A thumbnail (`<base>.thumb.jpg`) is
 * stored under its own key but authorised as its base, so it can never be read
 * or written by anybody who could not do the same to the original. A thumbnail
 * of a thumbnail is refused: nothing makes one, so a caller asking is probing.
 */
export function readObjectKey(value: unknown): {
  path: string;
  authPath: string;
  isThumb: boolean;
} {
  const path = readPath(value);
  const base = thumbBase(path);
  if (base === null) return { path, authPath: path, isThumb: false };
  const authPath = readPath(base);
  if (thumbBase(authPath) !== null) {
    throw new HttpError(400, 'BAD_PATH', 'Malformed object path');
  }
  return { path, authPath, isThumb: true };
}

/** The group an object belongs to, and whether it is a member-scoped path. */
export function locate(
  bucket: LogicalBucket,
  path: string,
): { groupId: string | null; ownerSegment: string | null } {
  const [first, second] = path.split('/');
  switch (bucket) {
    case 'receipts':
      // `<groupId>/<id>` or `personal/<uid>/<id>`.
      return first === 'personal'
        ? { groupId: null, ownerSegment: second ?? null }
        : { groupId: first ?? null, ownerSegment: null };
    case 'group-photos':
    case 'trip-photos':
      // `<groupId>/<id>` — a group object. Membership (no paid gate for the
      // album) is enforced by the generic group branch in authorize*.
      return { groupId: first ?? null, ownerSegment: null };
    case 'captures':
    case 'avatars':
      // `<ownerId>/…` — owner is the first segment for both.
      return { groupId: null, ownerSegment: first ?? null };
    case 'settlement-proofs':
    case 'expense-attachments':
    case 'company-entry-images':
      // Restricted buckets are never authorised by path — the caller names a
      // subject id and the server resolves the key from the party-gated row.
      // These cases exist only so the switch stays exhaustive.
      return { groupId: null, ownerSegment: null };
  }
}

/** The group a restricted subject (settlement / expense) belongs to. */
async function groupOfSubject(
  service: SupabaseClient,
  bucket: LogicalBucket,
  subjectId: string,
): Promise<string> {
  const table =
    bucket === 'company-entry-images'
      ? 'company_entries'
      : bucket === 'settlement-proofs'
        ? 'settlements'
        : 'expenses';
  const { data, error } = await service
    .from(table)
    .select('group_id')
    .eq('id', subjectId)
    .maybeSingle();
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  if (!data && bucket === 'company-entry-images') {
    // A vendor ledger line keeps its photos in the same bucket.
    const { data: line, error: lineError } = await service
      .from('company_vendor_entries')
      .select('group_id')
      .eq('id', subjectId)
      .maybeSingle();
    if (lineError) throw new HttpError(500, 'INTERNAL', lineError.message);
    if (line) return (line as { group_id: string }).group_id;
    // ...and so does a daily-work task.
    const { data: work, error: workError } = await service
      .from('company_work_tasks')
      .select('group_id')
      .eq('id', subjectId)
      .maybeSingle();
    if (workError) throw new HttpError(500, 'INTERNAL', workError.message);
    if (work) return (work as { group_id: string }).group_id;
  }
  if (!data) throw new HttpError(404, 'NOT_FOUND', 'No such subject');
  return (data as { group_id: string }).group_id;
}

/** The caller must be a party to the subject — repeated here even though the DB
 *  RLS enforces it, so the byte door and the row door are both party-gated. */
async function requireRestrictedParty(
  caller: SupabaseClient,
  bucket: LogicalBucket,
  subjectId: string,
): Promise<void> {
  const rpc =
    bucket === 'company-entry-images'
      ? 'waves_can_read_company_entry'
      : bucket === 'settlement-proofs'
        ? 'waves_is_settlement_party'
        : 'waves_is_expense_party';
  const arg =
    bucket === 'company-entry-images'
      ? { p_entry_id: subjectId }
      : bucket === 'settlement-proofs'
        ? { p_settlement_id: subjectId }
        : { p_expense_id: subjectId };
  const { data, error } = await caller.rpc(rpc, arg);
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  if (data === true) return;
  if (bucket === 'company-entry-images') {
    // Not a company entry the caller can read: maybe a vendor line they can.
    const { data: line, error: lineError } = await caller.rpc(
      'waves_can_read_company_vendor_entry',
      {
        p_entry_id: subjectId,
      },
    );
    if (lineError) throw new HttpError(500, 'INTERNAL', lineError.message);
    if (line === true) return;
    const { data: work, error: workError } = await caller.rpc('waves_can_read_company_work_task', {
      p_task_id: subjectId,
    });
    if (workError) throw new HttpError(500, 'INTERNAL', workError.message);
    if (work === true) return;
  }
  throw new HttpError(403, 'NOT_A_PARTY', 'Not a party to this');
}

/** True when the caller can see this entry as live: a company entry, a vendor ledger line or a work task. */
async function companyEntryIsLive(caller: SupabaseClient, entryId: string): Promise<boolean> {
  for (const table of ['company_entries', 'company_vendor_entries', 'company_work_tasks']) {
    const { data, error } = await caller
      .from(table)
      .select('id')
      .eq('id', entryId)
      .is('deleted_at', null)
      .maybeSingle();
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    if (data) return true;
  }
  return false;
}

/**
 * Verify — AS THE CALLER, so party RLS applies — that a party-visible row exists
 * for this (subject, path). The caller names both because an expense may carry
 * several attachments; a non-party sees no matching row and is refused. This is
 * forgery-proof (threat (f)): a crafted path that no party-visible row references
 * matches nothing, and a non-party sees no rows at all.
 */
async function assertRestrictedPath(
  caller: SupabaseClient,
  bucket: LogicalBucket,
  subjectId: string,
  path: string,
  deletingWith: SupabaseClient | null = null,
): Promise<void> {
  const table =
    bucket === 'company-entry-images'
      ? 'company_entry_attachments'
      : bucket === 'settlement-proofs'
        ? 'settlement_proofs'
        : 'expense_attachments';
  const subjectCol =
    bucket === 'company-entry-images'
      ? 'entry_id'
      : bucket === 'settlement-proofs'
        ? 'settlement_id'
        : 'expense_id';
  let memberId: unknown = null;
  if (deletingWith) {
    // The subject may itself be deleted by now (a removed bill), which the
    // caller can no longer see; authorizeWrite already proved the caller a party.
    const { data, error } = await caller.rpc('waves_my_member_id', {
      p_group_id: await groupOfSubject(deletingWith, bucket, subjectId),
    });
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    memberId = data;
  }
  // A company image belongs to an entry or to a vendor ledger line; only one table matches.
  const tables =
    bucket === 'company-entry-images'
      ? [table, 'company_vendor_entry_attachments', 'company_work_task_attachments']
      : [table];
  for (const name of tables) {
    let query = caller.from(name).select('id').eq(subjectCol, subjectId).eq('storage_path', path);
    query = deletingWith ? query.eq('uploader_member_id', memberId) : query.is('deleted_at', null);
    const { data, error } = await query.maybeSingle();
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    if (data) return;
  }
  throw new HttpError(403, 'NOT_VISIBLE', 'Not visible to you');
}

function readSubject(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new HttpError(400, 'BAD_SUBJECT', 'Missing subject id');
  }
  return value;
}

async function callerUserId(caller: SupabaseClient): Promise<string> {
  const { data, error } = await caller.auth.getUser();
  if (error || !data?.user) throw new HttpError(401, 'NOT_AUTHENTICATED', 'Sign in first');
  return data.user.id;
}

/** True when the two profiles share at least one live group. */
/**
 * Read as the caller: `profiles_select` shows a profile to the people who share a group with it, and skips a two-step
 * company this session has not verified, so an avatar is signed exactly when its profile is visible.
 */
async function sharesGroup(caller: SupabaseClient, a: string, b: string): Promise<boolean> {
  if (a === b) return true;
  const { data, error } = await caller.from('profiles').select('id').eq('id', b).maybeSingle();
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  return Boolean(data);
}

/** The mutating actions `authorizeWrite` guards. */
type WriteAction = 'put' | 'commit' | 'release' | 'delete';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The expense a group receipt path names, if it names one. A kept bill lives at
 * `<groupId>/<expenseId>.jpg` (`expenseReceiptPath` in the app); a scan uses a
 * fresh random id instead, which no expense carries. Only a UUID is returned,
 * so a malformed name never reaches a uuid column as a query error.
 */
export function receiptExpenseId(path: string): string | null {
  const segments = path.split('/');
  if (segments.length !== 2) return null;
  const id = (segments[1] as string).replace(/\.[^.]+$/, '');
  return UUID.test(id) ? id : null;
}

async function isGroupAdmin(caller: SupabaseClient, groupId: string): Promise<boolean> {
  // Asked as the caller: `is_group_admin` keys off the session's own profile.
  const { data, error } = await caller.rpc('is_group_admin', { p_group_id: groupId });
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  return data === true;
}

function notUploader(): HttpError {
  return new HttpError(
    403,
    'NOT_UPLOADER',
    'Only the person who added this image, or a group admin, can change it',
  );
}

/**
 * Who may write, replace or remove a group receipt / album photo, beyond plain
 * membership. A group admin always may. Otherwise:
 *
 *   1. The storage ledger recorded an owner (`owner_profile_id`, stamped at
 *      reserve/commit): only that uploader.
 *   2. No ledger row, but the path is an expense's kept bill
 *      (`<groupId>/<expenseId>.jpg`): only the member who created the expense.
 *      Expense ids are visible to the whole group, so without this anybody
 *      could plant the first "bill" on somebody else's expense and own it.
 *   3. No ledger row and no expense (a scan's or album photo's fresh random
 *      id): any member may upload; `delete` / `release` take an admin. Nothing
 *      recorded means nobody to vouch for the caller, and a delete here would
 *      still reach a legacy Supabase-Storage object from before R2.
 *
 * Group photos (the cover) are deliberately not routed here: the cover is a
 * shared group setting any member may change (`groups_update` is member-wide),
 * not one person's evidence.
 */
async function requireUploaderOrAdmin(
  caller: SupabaseClient,
  service: SupabaseClient,
  uid: string,
  memberId: string,
  bucket: LogicalBucket,
  path: string,
  groupId: string,
  action: WriteAction,
): Promise<void> {
  const { data, error } = await service
    .from('storage_objects')
    .select('owner_profile_id')
    .eq('logical_bucket', bucket)
    .eq('path', path)
    .maybeSingle();
  if (error) throw new HttpError(500, 'INTERNAL', error.message);
  if (data) {
    if ((data as { owner_profile_id: string | null }).owner_profile_id === uid) return;
    if (await isGroupAdmin(caller, groupId)) return;
    throw notUploader();
  }

  const expenseId = bucket === 'receipts' ? receiptExpenseId(path) : null;
  if (expenseId) {
    const { data: expense, error: expenseError } = await service
      .from('expenses')
      .select('created_by')
      .eq('id', expenseId)
      .eq('group_id', groupId)
      .maybeSingle();
    if (expenseError) throw new HttpError(500, 'INTERNAL', expenseError.message);
    if (expense) {
      if ((expense as { created_by: string | null }).created_by === memberId) return;
      if (await isGroupAdmin(caller, groupId)) return;
      throw notUploader();
    }
  }

  if (action === 'put' || action === 'commit') return;
  if (await isGroupAdmin(caller, groupId)) return;
  throw notUploader();
}

/**
 * Authorise a write, and return the group the bytes are charged to. Mirrors the
 * old storage INSERT policies: group membership for group objects (plus the
 * paid gate for a group photo), ownership for personal ones.
 */
async function authorizeWrite(
  caller: SupabaseClient,
  service: SupabaseClient,
  uid: string,
  bucket: LogicalBucket,
  path: string,
  subjectId: string | null,
  action: WriteAction,
): Promise<{ groupId: string | null }> {
  // A restricted object is authorised by its subject, not its path: the caller
  // must be a live member of the subject's group AND a party to it. Membership
  // alone is insufficient — that is the whole point of the tier.
  if (RESTRICTED_BUCKETS.has(bucket)) {
    if (!subjectId) throw new HttpError(400, 'BAD_SUBJECT', 'A restricted write needs a subject');
    // The object key MUST be scoped to its subject: `<subjectId>/…`. Without this
    // a party to one subject could name a path under another's prefix and
    // overwrite or delete that object — the byte-door twin of the DB's own
    // `storage_path LIKE '<subjectId>/%'` check. One canonical contract, enforced
    // at both doors.
    if (path.split('/')[0] !== subjectId) {
      throw new HttpError(400, 'BAD_PATH', 'The key must be scoped to its subject');
    }
    const groupId = await groupOfSubject(service, bucket, subjectId);
    await requireMembership(caller, groupId);
    await requireRestrictedParty(caller, bucket, subjectId);
    if (bucket === 'company-entry-images') {
      const segments = path.split('/');
      if (
        !UUID.test(subjectId) ||
        segments.length !== 3 ||
        !UUID.test(segments[1] ?? '') ||
        !UUID.test((segments[2] ?? '').replace(/\.jpg$/, '')) ||
        !path.endsWith('.jpg')
      ) {
        throw new HttpError(400, 'BAD_PATH', 'A business image needs a canonical key');
      }
      if (!(await companyEntryIsLive(caller, subjectId)))
        throw new HttpError(403, 'NOT_VISIBLE', 'Entry is not live');
      const { memberId } = await requireMembership(caller, groupId);
      await requireUploaderOrAdmin(caller, service, uid, memberId, bucket, path, groupId, action);
      // Evidence changes go through the RPC, which increments the entry version.
      let attached = false;
      for (const table of [
        'company_entry_attachments',
        'company_vendor_entry_attachments',
        'company_work_task_attachments',
      ]) {
        const { data, error: attachmentError } = await service
          .from(table)
          .select('id')
          .eq('entry_id', subjectId)
          .eq('storage_path', path)
          .maybeSingle();
        if (attachmentError) throw new HttpError(500, 'INTERNAL', attachmentError.message);
        if (data) attached = true;
      }
      if (attached && action !== 'commit')
        throw new HttpError(409, 'IMMUTABLE_OBJECT', 'Use the attachment removal RPC');
    }
    return { groupId };
  }

  const { groupId, ownerSegment } = locate(bucket, path);

  if (bucket === 'group-photos') {
    if (!groupId) throw new HttpError(400, 'BAD_PATH', 'A group photo needs a group');
    await requireMembership(caller, groupId);
    const { data: allowed, error } = await caller.rpc('waves_can_upload_group_photo', {
      p_group_id: groupId,
    });
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    if (allowed !== true) {
      throw new HttpError(403, 'PHOTO_LOCKED', 'A group photo is a paid feature');
    }
    return { groupId };
  }

  if (groupId) {
    // A group receipt or album photo: membership is enough to add one at a fresh
    // path, but replacing, deleting or releasing an object that already has a
    // recorded owner takes that uploader or a group admin. Without this, anyone
    // who joined through the reusable group link could swap or erase the bill
    // behind somebody else's (possibly disputed) expense.
    const { memberId } = await requireMembership(caller, groupId);
    if (bucket === 'receipts' || bucket === 'trip-photos') {
      const { data: company, error } = await caller.rpc('waves_is_company', {
        p_group_id: groupId,
      });
      if (error) throw new HttpError(500, 'INTERNAL', error.message);
      if (company === true) throw new HttpError(403, 'COMPANY_GROUP', 'Use business entry images');
    }
    await requireUploaderOrAdmin(caller, service, uid, memberId, bucket, path, groupId, action);
    return { groupId };
  }

  // Personal object (avatar, capture, personal receipt): the owner segment must
  // be the caller's own id.
  if (ownerSegment !== uid) {
    throw new HttpError(403, 'NOT_OWNER', 'You can only write your own files');
  }

  // A personal receipt backup (`receipts/personal/<uid>/…`) is a paid feature —
  // the Supabase insert policy gated it, so the R2 path must too.
  if (bucket === 'receipts') {
    const { data: allowed, error } = await caller.rpc('waves_can_upload_group_photo', {
      p_group_id: null,
    });
    if (error) throw new HttpError(500, 'INTERNAL', error.message);
    if (allowed !== true) {
      throw new HttpError(403, 'STORAGE_PAID_ONLY', 'Storing receipts on Waves is a paid feature');
    }
  }
  return { groupId: null };
}

/** Authorise a read. Group objects need membership; avatars need a shared group. */
async function authorizeRead(
  caller: SupabaseClient,
  service: SupabaseClient,
  uid: string,
  bucket: LogicalBucket,
  path: string,
): Promise<void> {
  const { groupId, ownerSegment } = locate(bucket, path);

  if (groupId) {
    await requireMembership(caller, groupId);
    return;
  }
  if (bucket === 'avatars') {
    if (!ownerSegment || !(await sharesGroup(caller, uid, ownerSegment))) {
      throw new HttpError(403, 'NOT_VISIBLE', 'That avatar is not visible to you');
    }
    return;
  }
  // Personal receipt / capture: owner only.
  if (ownerSegment !== uid) {
    throw new HttpError(403, 'NOT_OWNER', 'You can only read your own files');
  }
}

/** Remove an original's derived thumbnail from both backends and the ledger. */
async function removeThumbnail(
  deps: R2SignDeps,
  service: SupabaseClient,
  bucket: LogicalBucket,
  path: string,
): Promise<void> {
  const thumb = thumbPathFor(path);
  try {
    await deps.r2().client.fetch(deps.objectUrl(bucket, thumb), { method: 'DELETE' });
    if (!RESTRICTED_BUCKETS.has(bucket) && deps.schema !== 'business')
      await service.storage
        .from(bucket)
        .remove([thumb])
        .catch(() => {});
    await service.rpc('waves_storage_release', { p_logical_bucket: bucket, p_path: thumb });
  } catch {
    // Best-effort — see the caller.
  }
}

export async function handleR2Sign(request: Request, deps: R2SignDeps): Promise<Response> {
  const { objectUrl } = deps;
  try {
    if (request.method !== 'POST') {
      throw new HttpError(405, 'METHOD_NOT_ALLOWED', 'POST only');
    }
    const caller = deps.asCaller(request);
    const service = deps.asService();
    const uid = await callerUserId(caller);

    const body = (await request.json().catch(() => ({}))) as Body;
    const action = body.action;
    const bucket = readBucket(body.bucket);
    const business = deps.schema === 'business';
    if (business) assertBusinessBucket(bucket, action);
    const restricted = RESTRICTED_BUCKETS.has(bucket);
    const subjectId = restricted ? readSubject(body.subjectId) : null;
    const { path, authPath, isThumb } = readObjectKey(body.path);
    const maxBytes = isThumb ? MAX_THUMB_BYTES : MAX_OBJECT_BYTES;

    // Company Files (`cf/<groupId>/<fileId>`) have their own rules: any allow-listed type, 25 MB, owner/manager writes.
    if (bucket === 'company-entry-images' && path.startsWith('cf/')) {
      return await handleCompanyFile(deps, caller, service, uid, body, path);
    }

    // A restricted read is authorised by (SUBJECT, path): the server confirms a
    // party-visible row references that path before signing it, so a non-party
    // (who sees no row) is refused and a crafted path matches nothing (threat
    // (f)). Short TTL, and no Supabase-Storage dual-read fallback — these buckets
    // are new, so a missing object is simply gone, not "on the old backend".
    if (action === 'get' && restricted) {
      // Party first, then the path. The row check alone already refuses a
      // non-party — it runs as the caller, so RLS hides the row — but leaning on
      // a *missing* row as the whole proof means the byte door is only ever as
      // strong as one policy, and it answers "not visible" to somebody whose
      // real problem is that they are not on this expense. Asking outright is
      // one RPC and says which it is.
      //
      // Membership is deliberately NOT checked separately: `waves_is_expense_party`
      // and `waves_is_settlement_party` both join `group_members` with
      // `left_at IS NULL`, so a party is a current member by construction, and a
      // second round trip could only ever agree.
      await requireRestrictedParty(caller, bucket, subjectId as string);
      await assertRestrictedPath(caller, bucket, subjectId as string, authPath);
      if (bucket === 'company-entry-images') {
        if (!(await companyEntryIsLive(caller, subjectId as string)))
          throw new HttpError(403, 'NOT_VISIBLE', 'Entry is not live');
        const { data: object, error: objectError } = await service
          .from('storage_objects')
          .select('path')
          .eq('logical_bucket', bucket)
          .eq('path', path)
          .eq('pending', false)
          .maybeSingle();
        if (objectError) throw new HttpError(500, 'INTERNAL', objectError.message);
        if (!object) throw new HttpError(404, 'NOT_FOUND', 'No committed object');
      }
      // A thumbnail is optional — anything uploaded before thumbnails existed has
      // none — so say so plainly instead of signing a URL that would 404. The
      // client then falls back to shrinking the original itself.
      if (isThumb) {
        const { data: thumb, error: thumbError } = await service
          .from('storage_objects')
          .select('path')
          .eq('logical_bucket', bucket)
          .eq('path', path)
          .maybeSingle();
        if (thumbError) throw new HttpError(500, 'INTERNAL', thumbError.message);
        if (!thumb) throw new HttpError(404, 'NOT_FOUND', 'No such object');
      }
      const getUrl = new URL(objectUrl(bucket, path));
      getUrl.searchParams.set('X-Amz-Expires', String(RESTRICTED_URL_TTL_SECONDS));
      const signed = await deps.r2().client.sign(new Request(getUrl), { aws: { signQuery: true } });
      return json({ url: signed.url });
    }

    // ── mint a presigned PUT ──────────────────────────────────────────────
    if (action === 'put') {
      const { groupId } = await authorizeWrite(
        caller,
        service,
        uid,
        bucket,
        authPath,
        subjectId,
        'put',
      );

      const declared = Number(body.contentLength);
      if (!Number.isFinite(declared) || declared <= 0) {
        throw new HttpError(400, 'BAD_LENGTH', 'contentLength is required');
      }
      if (declared > maxBytes) {
        throw new HttpError(413, 'TOO_LARGE', 'That image is too large');
      }

      const contentType = typeof body.contentType === 'string' ? body.contentType : 'image/webp';
      if (
        !allowedContentTypes(bucket).has(contentType) ||
        (isThumb && contentType !== 'image/jpeg')
      ) {
        throw new HttpError(415, 'BAD_CONTENT_TYPE', 'That kind of file cannot be stored here');
      }

      // Reserve the space *now*, before the URL exists — a presign the client
      // never commits still holds cap until it is swept, which is what stops
      // "presign forever, commit never" from filling R2 for free. Charges the
      // client's declared length; `commit` corrects it to the true size.
      const { error } = await service.rpc('waves_storage_reserve', {
        p_profile_id: uid,
        p_group_id: groupId,
        p_logical_bucket: bucket,
        p_path: path,
        p_bytes: declared,
        p_content_type: contentType,
      });
      if (error) {
        const message = error.message ?? '';
        if (message.includes('STORAGE_CAP')) throw storageCapError(message);
        if (message.includes('STORAGE_TOO_MANY_PENDING')) {
          throw new HttpError(
            429,
            'TOO_MANY_PENDING',
            'Too many uploads in flight; finish one and try again.',
          );
        }
        throw new HttpError(500, 'INTERNAL', message);
      }

      const putUrl = new URL(objectUrl(bucket, path));
      putUrl.searchParams.set(
        'X-Amz-Expires',
        String(restricted ? RESTRICTED_URL_TTL_SECONDS : URL_TTL_SECONDS),
      );
      const uploadHeaders: Record<string, string> = { 'content-type': contentType };
      if (bucket === 'company-entry-images') uploadHeaders['if-none-match'] = '*';
      // Content-Length is signed so R2 refuses a body bigger than the bytes reserved
      // above. It is not handed back: the client's fetch sets it from the body.
      const signedHeaders = { ...uploadHeaders, 'content-length': String(declared) };
      const signed = await deps
        .r2()
        .client.sign(new Request(putUrl, { method: 'PUT', headers: signedHeaders }), {
          aws: { signQuery: true, allHeaders: true },
          headers: signedHeaders,
        });
      return json({ url: signed.url, method: 'PUT', headers: uploadHeaders });
    }

    // ── record the object once the PUT has landed ─────────────────────────
    if (action === 'commit') {
      const { groupId } = await authorizeWrite(
        caller,
        service,
        uid,
        bucket,
        authPath,
        subjectId,
        'commit',
      );
      const contentType = typeof body.contentType === 'string' ? body.contentType : 'image/webp';
      if (
        !allowedContentTypes(bucket).has(contentType) ||
        (isThumb && contentType !== 'image/jpeg')
      ) {
        throw new HttpError(415, 'BAD_CONTENT_TYPE', 'That kind of file cannot be stored here');
      }

      // A thumbnail is only worth keeping while its original exists. The client
      // uploads it right after the original, so a delete of that original can
      // land in between — and this commit would then leave a small orphan
      // counting against the cap with nothing pointing at it. Refuse it, and
      // clean up what the PUT wrote.
      if (isThumb) {
        const { data: original, error: originalError } = await service
          .from('storage_objects')
          .select('path')
          .eq('logical_bucket', bucket)
          .eq('path', authPath)
          .eq('pending', false)
          .maybeSingle();
        if (originalError) throw new HttpError(500, 'INTERNAL', originalError.message);
        if (!original) {
          try {
            await service.rpc('waves_storage_release_reservation', {
              p_logical_bucket: bucket,
              p_path: path,
            });
          } catch {
            // Best-effort — an expired reservation is swept anyway.
          }
          await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
          throw new HttpError(409, 'NO_ORIGINAL', 'The original image is gone');
        }
      }

      const head = await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'HEAD' });
      if (!head.ok) throw new HttpError(404, 'NOT_UPLOADED', 'Object was not uploaded');
      const size = Number(head.headers.get('content-length') ?? '0');
      const headType = head.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
      // What actually landed, not what was declared: checked where it matters
      // most (company evidence, and Photos, the one bucket that takes a PDF).
      const badCompanyType =
        (bucket === 'company-entry-images' || bucket === 'trip-photos') &&
        (!allowedContentTypes(bucket).has(headType) || (isThumb && headType !== 'image/jpeg'));
      if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes || badCompanyType) {
        let removeBytes = true;
        if (bucket === 'company-entry-images') {
          const { data, error } = await service.rpc('waves_company_cancel_upload', {
            p_entry_id: subjectId,
            p_path: path,
            p_profile_id: uid,
            p_pending_only: true,
          });
          if (error) throw cancelRefused(error.message);
          removeBytes = data === true;
        }
        if (removeBytes)
          await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
        throw new HttpError(
          badCompanyType ? 415 : 413,
          badCompanyType ? 'BAD_CONTENT_TYPE' : 'TOO_LARGE',
          'Invalid uploaded image',
        );
      }

      const { error } = await service.rpc('waves_storage_record', {
        p_profile_id: uid,
        p_group_id: groupId,
        p_logical_bucket: bucket,
        p_path: path,
        p_bytes: size,
        p_content_type: bucket === 'company-entry-images' ? headType : contentType,
      });
      if (error) {
        // The cap boundary — the reservation trusted a declared size, the object
        // landed larger. Release the reservation this upload holds and, only when
        // that actually removed a pending row (a brand-new upload, not a
        // replacement of an existing committed image), delete the object we just
        // wrote. A refused *replacement* leaves the committed row and its image
        // untouched — never destroy the good copy that is already there.
        let removedReservation = false;
        try {
          const { data } = await service.rpc('waves_storage_release_reservation', {
            p_logical_bucket: bucket,
            p_path: path,
          });
          removedReservation = data === true;
        } catch {
          // Best-effort — a stale pending row is swept by the expiry job anyway.
        }
        if (removedReservation) {
          await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
        }
        if (error.message.includes('STORAGE_CAP')) throw storageCapError(error.message);
        throw new HttpError(500, 'INTERNAL', error.message);
      }
      return json({ ok: true, bytes: size });
    }

    // ── resolve a readable URL (R2 if we own it, else the old backend) ─────
    if (action === 'get') {
      await authorizeRead(caller, service, uid, bucket, authPath);

      let known: unknown;
      if (business && bucket === 'avatars') {
        // The account's file, not the business's: its ledger row is personal data, so ask R2 itself.
        const head = await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'HEAD' });
        known = head.ok;
      } else {
        const { data, error: lookupError } = await service
          .from('storage_objects')
          .select('path')
          .eq('logical_bucket', bucket)
          .eq('path', path)
          .maybeSingle();
        if (lookupError) throw new HttpError(500, 'INTERNAL', lookupError.message);
        known = data;
      }

      if (known) {
        const getUrl = new URL(objectUrl(bucket, path));
        getUrl.searchParams.set('X-Amz-Expires', String(URL_TTL_SECONDS));
        const signed = await deps.r2().client.sign(new Request(getUrl), {
          aws: { signQuery: true },
        });
        return json({ url: signed.url });
      }

      // A business file was never anywhere but R2.
      if (business && bucket !== 'avatars') {
        throw new HttpError(404, 'NOT_FOUND', 'No such object');
      }

      // Not in R2 → still on Supabase Storage. Mint its signed URL with the
      // service role, so the same edge call resolves either backend.
      const { data, error } = await service.storage
        .from(bucket)
        .createSignedUrl(path, URL_TTL_SECONDS);
      if (error || !data?.signedUrl) throw new HttpError(404, 'NOT_FOUND', 'No such object');
      return json({ url: data.signedUrl });
    }

    if (bucket === 'company-entry-images' && (action === 'delete' || action === 'release')) {
      await authorizeWrite(caller, service, uid, bucket, authPath, subjectId, action);
      const { data: removed, error } = await service.rpc('waves_company_cancel_upload', {
        p_entry_id: subjectId,
        p_path: path,
        p_profile_id: uid,
        p_pending_only: action === 'release',
      });
      if (error) throw cancelRefused(error.message);
      if (removed === true) {
        // Ledger deletion queued a durable retry beyond the lifetime of late PUTs.
        await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
        if (!isThumb && action === 'delete') {
          await deps.r2().client.fetch(objectUrl(bucket, thumbPathFor(path)), { method: 'DELETE' });
        }
      }
      return json({ ok: true });
    }

    // ── release a failed upload's reservation ─────────────────────────────
    // The client calls this when its PUT to R2 did not land. It is the safe
    // counterpart to `delete`: it removes the row only while it is still a
    // pending reservation, and deletes the R2 object only if that reservation
    // was actually removed — so a failed *replacement*, which never held a
    // pending row, cannot take the committed image down with it.
    if (action === 'release') {
      await authorizeWrite(caller, service, uid, bucket, authPath, subjectId, 'release');
      const { data: removed, error } = await service.rpc('waves_storage_release_reservation', {
        p_logical_bucket: bucket,
        p_path: path,
      });
      if (error) throw new HttpError(500, 'INTERNAL', error.message);
      if (removed === true) {
        await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
      }
      return json({ ok: true });
    }

    // ── delete an object and forget it ────────────────────────────────────
    if (action === 'delete') {
      await authorizeWrite(caller, service, uid, bucket, authPath, subjectId, 'delete');
      // The uploader may remove bytes after the RPC soft-deletes their row.
      // Keep the uploader check so another party cannot erase their files.
      if (restricted && bucket !== 'company-entry-images') {
        await assertRestrictedPath(caller, bucket, subjectId as string, authPath, service);
      }
      await deps.r2().client.fetch(objectUrl(bucket, path), { method: 'DELETE' });
      // A legacy object may still live on Supabase Storage (dual-read); remove it
      // there too, or the fallback read would keep serving a deleted image.
      if (!restricted && !business)
        await service.storage
          .from(bucket)
          .remove([path])
          .catch(() => {});
      const { error } = await service.rpc('waves_storage_release', {
        p_logical_bucket: bucket,
        p_path: path,
      });
      if (error) throw new HttpError(500, 'INTERNAL', error.message);
      // The original's thumbnail goes with it, so a removed image does not
      // linger as a small copy. Best-effort: there may be none (an image from
      // before thumbnails), and a ledger row left behind is still swept.
      if (!isThumb) await removeThumbnail(deps, service, bucket, path);
      return json({ ok: true });
    }

    throw new HttpError(400, 'BAD_ACTION', 'Unknown action');
  } catch (error) {
    return errorResponse(error, { fn: 'r2-sign' });
  }
}

/** The raw database text can name tables and constraints: log it, send a fixed line. */
export function cancelRefused(detail: string): HttpError {
  console.error('r2-sign cancel refused:', detail);
  return new HttpError(409, 'CANCEL_REFUSED', 'That upload could not be cancelled');
}
