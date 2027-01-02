/**
 * Every read and write the app performs, in one file.
 *
 * Reads go straight to PostgREST — RLS decides what comes back, so there is no
 * "am I allowed?" check in the client (ADR-013). Writes that touch money go
 * through the `expense-write` edge function or a SECURITY DEFINER RPC, because
 * the server must own share computation and authorization (TDR §4).
 */

import { withoutCoMemberEmail } from '@/lib/personPrivacy';
import { trackFeature } from '@/lib/events';
import {
  parseClaimOutcome,
  parseMyReferral,
  type ClaimOutcome,
  type MyReferral,
} from '@/lib/referral';
import { randomUUID } from 'expo-crypto';
import {
  buildExpenseWriteBody,
  DEFAULT_NOTIFICATION_PREFS,
  IMPORT_CHUNK_SIZE,
  normaliseEmail,
  normalisePhone,
  serialiseSplitParams,
  type CategoryMeta,
  type CurrencyCode,
  type DeviceLimitStatus,
  type DeviceSession,
  type ExpenseLocation,
  type FxRecord,
  type GroupUnits,
  type NotificationPrefs,
  type ParsedReceipt,
  type PaymentMethod,
  type ReceiptCheck,
  type SpendingRow,
  type SplitParams,
  fallbackCurrency,
} from '@waves/core';

import { isDemoGroupId, isDemoId } from '@/demo/ids';
import { activeStrings, withDialCode } from '@/i18n';
import type { DeviceIdentity } from '@/lib/device';
import { normaliseContactPhone } from '@/lib/phone';
import { safeBig } from '@/lib/safeBig';
import { attachPhoneCode, sendPhoneCode } from '@/lib/phoneAuth';
import { readFxReply, StaleFxRateError } from '@/lib/fxStale';
import { imageUrl, putImage, removeImage } from '@/lib/storage';
import { authedMyProfile, authedRpc, backend } from '@/lib/backend';
import type { PastPersonRow } from '@/lib/companyPastPeople';
import type { BalanceRow, GroupRow, GroupType, MemberRow, SettlementMethod } from './types';

const GROUP_SELECT = `
  id, name, description, type, country_code, default_currency, simplify_debts, cover_emoji,
  photo_path, start_date, end_date, time_zone, remind_daily, remind_morning_at,
  remind_evening_at, archived_at, deleted_at, created_at
`;

// profiles is embedded by its FK column (profile_id): ghost_merges references
// both group_members and profiles, so PostgREST sees two group_members↔profiles
// relationships and an unqualified embed fails ("more than one relationship").
const MEMBER_SELECT = `
  id, group_id, profile_id, ghost_name, role, vpa, payment_rail, payment_handle, left_at, employment_ended_on, employment_note,
  profile:profiles!profile_id ( id, display_name, avatar_url, default_vpa, payment_rail, payment_handle )
`;

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('No data returned');
  return result.data;
}

// ───────────────────────────────────────────────────────────── groups ──

export async function fetchGroups(): Promise<GroupRow[]> {
  return unwrap(
    await backend
      .from('groups')
      .select(GROUP_SELECT)
      .is('archived_at', null)
      // A deleted group (A49) is a tombstone, not an archive — it never shows,
      // so it is excluded here as well as from the archived list.
      .is('deleted_at', null)
      .order('created_at', { ascending: false }),
  );
}

export async function fetchMembers(groupId: string): Promise<MemberRow[]> {
  if (isDemoGroupId(groupId)) return [];
  return unwrap(
    await backend
      .from('group_members')
      .select(MEMBER_SELECT)
      .eq('group_id', groupId)
      .is('left_at', null)
      .order('created_at', { ascending: true }),
  ) as unknown as MemberRow[];
}

/**
 * The server's own balances. The client recomputes the same numbers from the
 * expense rows with @waves/core and compares — a mismatch means something is
 * wrong and the user is told, rather than shown a plausible wrong number.
 */
export async function fetchBalances(groupId: string): Promise<BalanceRow[]> {
  if (isDemoGroupId(groupId)) return [];
  return unwrap(
    await backend
      .from('group_balances')
      .select('group_id, member_id, currency, balance')
      .eq('group_id', groupId),
  );
}

/**
 * How much has actually changed hands through this person, per currency.
 *
 * Both directions count. This is not a balance and must never be shown as one:
 * money paid and money received are the same fact here — that a debt was
 * closed — so it carries no sign and no owed/owe colour.
 *
 * Only settled settlements count. `initiated` means somebody says they paid and
 * nobody has agreed yet (ADR-007), and a number that goes up the moment you
 * claim something is a number that flatters rather than reports.
 *
 * Kept per currency because there is no rate that makes rupees and euros one
 * total, and inventing one here would be the only place in Waves that guesses
 * at money.
 */
export async function fetchSettledTotals(profileId: string): Promise<Map<CurrencyCode, bigint>> {
  const rows = unwrap(
    await backend
      .from('settlements')
      .select(
        `currency, amount,
         from:group_members!settlements_from_member_id_fkey ( profile_id ),
         to:group_members!settlements_to_member_id_fkey ( profile_id )`,
      )
      .in('status', ['confirmed', 'auto_confirmed']),
  ) as unknown as {
    currency: CurrencyCode;
    amount: string | number;
    from: { profile_id: string | null } | null;
    to: { profile_id: string | null } | null;
  }[];

  const totals = new Map<CurrencyCode, bigint>();
  for (const row of rows) {
    // Row-level security already limits this to groups I am in; it does not
    // limit it to settlements I am *part of*, and the two are not the same.
    if (row.from?.profile_id !== profileId && row.to?.profile_id !== profileId) continue;
    const amount = safeBig(row.amount);
    if (amount === null) continue;
    totals.set(row.currency, (totals.get(row.currency) ?? 0n) + amount);
  }
  return totals;
}

// ──────────────────────────────────────────────────────────── writes ──

export async function createGroup(input: {
  /** Optional. A group with no name is labelled by who is in it. */
  name?: string | null;
  type: GroupType;
  currency: string;
  emoji?: string | null;
  simplify?: boolean;
  groupId?: string;
  photoPath?: string | null;
  /**
   * ISO-3166 alpha-2. Decides which payment rails the group is offered. Null
   * falls back to the creator's own country server-side, and then to nothing —
   * which is a supported state, not a broken one.
   */
  country?: string | null;
  /**
   * The creator's own membership id, chosen by the client so an expense created
   * in the same breath (an offline IOU) can name it before the server assigns
   * one. Omitted, the server mints it as before.
   */
  creatorMemberId?: string;
}): Promise<string> {
  const { data, error } = await backend.rpc('waves_create_group', {
    p_name: input.name?.trim() || null,
    p_type: input.type,
    p_currency: input.currency,
    p_emoji: input.emoji ?? null,
    p_simplify: input.simplify ?? true,
    p_group_id: input.groupId ?? null,
    p_photo_path: input.photoPath ?? null,
    p_country: input.country ?? null,
    p_creator_member_id: input.creatorMemberId ?? null,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// ────────────────────────────────────────── group photos (Storage) ──

const PHOTO_BUCKET = 'group-photos';

/**
 * Upload a cover photo for a group.
 *
 * The path is always `<groupId>/cover.<ext>`, which is what the storage
 * policies key off: only members of that group can read or write under it.
 * `upsert` because replacing the photo is the common case and a second object
 * per change would quietly eat the free tier (ADR-011).
 */
/**
 * A new name for every upload of a replaceable picture (cover, logo, avatar).
 * Overwriting `<group>/logo.jpg` in place left the row unchanged, so no other
 * phone could tell the picture had changed and each kept its cached copy; a new
 * path changes the row, which syncs to every member like any other edit.
 */
function imageVersion(): string {
  return Date.now().toString(36);
}

export async function uploadGroupPhoto(input: {
  groupId: string;
  base64: string;
  mimeType?: string | null;
  /** A company logo is stored as `logo.*` so it draws fitted on white (GroupPhoto). */
  kind?: 'cover' | 'logo';
}): Promise<string> {
  const mime = normaliseImageMime(input.mimeType);
  const path = `${input.groupId}/${input.kind ?? 'cover'}-${imageVersion()}.${imageExt(mime)}`;

  await putImage({
    bucket: PHOTO_BUCKET,
    path,
    base64: input.base64,
    contentType: mime,
    groupId: input.groupId,
  });

  const { error: linkError } = await backend
    .from('groups')
    .update({ photo_path: path })
    .eq('id', input.groupId);
  if (linkError) throw new Error(linkError.message);

  return path;
}

/** Signed because the bucket is private — a group photo is not public data. */
export async function groupPhotoUrl(path: string | null): Promise<string | null> {
  return imageUrl(PHOTO_BUCKET, path);
}

export async function removeGroupPhoto(groupId: string, path: string | null): Promise<void> {
  await removeImage(PHOTO_BUCKET, path);
  const { error } = await backend.from('groups').update({ photo_path: null }).eq('id', groupId);
  if (error) throw new Error(error.message);
}

/**
 * May a real photo be set on this group — or, with no group yet, on the group
 * the caller is about to create? A group photo is a paid feature; a cover emoji
 * stays free. True when anyone in the group is paid (or the group holds a pass);
 * for a new group that is just "is the creator paid".
 *
 * Answered by a SECURITY DEFINER RPC because a member cannot read another
 * member's subscription under RLS — the server returns only the boolean, never
 * whose subscription it was. Pass `null` for the new-group case.
 */
export async function canUploadGroupPhoto(groupId: string | null): Promise<boolean> {
  if (isDemoGroupId(groupId)) return false;
  const { data, error } = await backend.rpc('waves_can_upload_group_photo', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/** Per foreign currency: live bills still without a rate into the group
 *  currency, and settlements recorded in that currency (ADR-003 amendment). */
export interface CurrencyReadinessRow {
  currency: string;
  missing_rates: number;
  foreign_settlements: number;
}

/**
 * What stands between a group and settling in its own currency. Empty means
 * ready. Answered by the server because a bill's rate has to be the one the
 * server will convert with, not the one this device happens to hold.
 */
export async function fetchGroupCurrencyReadiness(
  groupId: string,
): Promise<CurrencyReadinessRow[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_group_currency_readiness', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return ((data ?? []) as CurrencyReadinessRow[]).map((row) => ({
    currency: String(row.currency).trim(),
    missing_rates: Number(row.missing_rates),
    foreign_settlements: Number(row.foreign_settlements),
  }));
}

/** Turn settling in the group currency on or off. Admin-only; refused with
 *  NOT_READY until the group is ready, and CONVERT_LOCKED off once settled. */
export async function setGroupConvert(groupId: string, on: boolean): Promise<void> {
  const { error } = await backend.rpc('waves_set_group_convert', {
    p_group_id: groupId,
    p_on: on,
  });
  if (error) throw new Error(error.message);
}

/**
 * Whether this group may take one more receipt.
 *
 * A group holds a set number of receipts for free (the number is an admin knob,
 * `app_config.receipt_cap_per_group`); past it, somebody has to pay or add
 * storage. A paid group has no cap. Answered by a SECURITY DEFINER RPC — a
 * member cannot count another's entitlement under RLS — which returns only the
 * boolean. The server enforces the same rule when it records the receipt, so
 * this is the affordance, not the boundary.
 */
export async function canAddReceipt(groupId: string): Promise<boolean> {
  if (isDemoGroupId(groupId)) return true; // demo ids are not UUIDs; the server would reject them
  const { data, error } = await backend.rpc('waves_can_add_receipt', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/**
 * May the caller add one more gallery receipt to THIS expense? The per-expense
 * twin of `canAddReceipt` (A46): a free group holds a small number of gallery
 * images per expense, paid lifts it. The affordance, not the boundary —
 * `waves_attach_expense_attachment` enforces the same ceiling server-side.
 */
export async function canAddExpenseAttachment(expenseId: string): Promise<boolean> {
  if (isDemoId(expenseId)) return true;
  const { data, error } = await backend.rpc('waves_can_add_expense_attachment', {
    p_expense_id: expenseId,
  });
  if (error) throw new Error(error.message);
  return data === true;
}

/**
 * The signed-in caller's own image-storage usage (A44), for the settings meter.
 *
 * `used` counts only the bytes that are charged against a ceiling — a paid
 * account, whose bytes are never counted, reads 0 used — and `cap` is the
 * current free-tier ceiling. Answered by a `SECURITY DEFINER` RPC scoped hard to
 * the caller's own profile, so it reveals nobody else's tally.
 */
export async function myStorageUsage(): Promise<{ usedBytes: number; capBytes: number }> {
  const { data, error } = await backend.rpc('waves_my_storage_usage');
  if (error) throw new Error(error.message);
  const row = (data as { used_bytes: number; cap_bytes: number }[] | null)?.[0];
  return { usedBytes: Number(row?.used_bytes ?? 0), capBytes: Number(row?.cap_bytes ?? 0) };
}

/** The bucket accepts three types; anything else is stored as JPEG. */
function normaliseImageMime(mimeType: string | null | undefined): string {
  if (mimeType === 'image/png' || mimeType === 'image/webp') return mimeType;
  return 'image/jpeg';
}

function imageExt(mime: string): string {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
}

// ─────────────────────────────────────── capture receipts (Storage, A34) ──

const CAPTURE_BUCKET = 'captures';

/**
 * Upload a capture's receipt photo and return its storage path.
 *
 * Unlike a group photo, this does not write the owning row — a capture is
 * written only through the sync queue, so the path this returns rides in the
 * `capture.create`/`capture.update` payload as `photoPath`. The path is
 * `<ownerUserId>/<captureId>.<ext>`, which is exactly what the owner-only bucket
 * policy keys off (its first segment must equal the caller's own id).
 */
export async function uploadCapturePhoto(input: {
  ownerUserId: string;
  captureId: string;
  base64: string;
  mimeType?: string | null;
}): Promise<string> {
  const mime = normaliseImageMime(input.mimeType);
  const path = `${input.ownerUserId}/${input.captureId}.${imageExt(mime)}`;
  // No group at capture time (a capture is assigned later, A34), so the bytes
  // count against the owner's own ceiling.
  await putImage({ bucket: CAPTURE_BUCKET, path, base64: input.base64, contentType: mime });
  return path;
}

/** Resolve a capture photo path to a displayable signed URL (private bucket). */
export async function capturePhotoUrl(path: string | null): Promise<string | null> {
  return imageUrl(CAPTURE_BUCKET, path);
}

// ─────────────────────────────────────── kept expense bills (Storage, E2) ──

const RECEIPT_BUCKET = 'receipts';

/**
 * The R2 path a group expense's kept bill (E2) lives at: `<groupId>/<expenseId>.jpg`.
 *
 * Deterministic on purpose — both the screen that keeps the bill and the screen
 * that views it later derive the same path from the same two ids, so no column
 * has to remember where the image went. The group segment is what makes it
 * group-readable in R2: the `r2-sign` edge authorises a read for anyone in that
 * group, which is exactly the visibility the old E3 "share with group" toggle
 * used to arrange by hand.
 */
export function expenseReceiptPath(groupId: string, expenseId: string): string {
  return `${groupId}/${expenseId}.jpg`;
}

/**
 * Keep the photographed/attached bill for a group expense (E2) in R2.
 *
 * Uploaded to the private `receipts` bucket under {@link expenseReceiptPath}, so
 * it counts against the group's storage ceiling (ADR-011) and is readable by the
 * group. Returns the stored path. Reuses the same `putImage` seam every other
 * uploader uses — the client holds no R2 credential.
 */
export async function uploadExpenseReceipt(input: {
  groupId: string;
  expenseId: string;
  base64: string;
  mimeType?: string | null;
}): Promise<string> {
  const path = expenseReceiptPath(input.groupId, input.expenseId);
  // Wi‑Fi only and not on Wi‑Fi: park the photo in the receipt queue, which sends it later.
  // (Imported lazily: the queue pulls in the file system, which most api callers never need.)
  const { enqueueReceipt, networkPermits } = await import('@/lib/receiptQueue');
  if (!(await networkPermits())) {
    await enqueueReceipt({
      expenseId: input.expenseId,
      groupId: input.groupId,
      visibility: 'group',
      base64: input.base64,
      contentType: normaliseImageMime(input.mimeType),
    });
    return path;
  }
  // The path suffix is fixed at `.jpg` so the viewer can find it without knowing
  // the source format; the real content type still rides so R2 serves it right.
  await putImage({
    bucket: RECEIPT_BUCKET,
    path,
    base64: input.base64,
    contentType: normaliseImageMime(input.mimeType),
    groupId: input.groupId,
  });
  // Record the add in the image audit (A46). Best-effort: the bill is kept even
  // if the line fails to write — the trail is evidence, not a gate.
  await logReceiptEvent(input.groupId, input.expenseId, 'added');
  return path;
}

/**
 * The kept bill has no DB row — its history lives in `expense_image_events`.
 * The upload/remove goes straight to R2, so the client writes the audit line
 * through this RPC, which stamps the actor from the session. The event id is
 * client-chosen so a retry is idempotent. Swallows failure: a missing audit
 * line must never break keeping or removing a bill.
 */
async function logReceiptEvent(
  groupId: string,
  expenseId: string,
  action: 'added' | 'removed',
): Promise<void> {
  const { error } = await backend.rpc('waves_log_receipt_event', {
    p_event_id: randomUUID(),
    p_group_id: groupId,
    p_expense_id: expenseId,
    p_action: action,
  });
  if (error) {
    console.warn('receipt audit log failed', error.message);
  }
}

/**
 * Remove a group expense's kept bill (E2) from R2 and record the removal in the
 * image audit. Best-effort on the bytes (the sweep is the backstop); the audit
 * line is what the group reads later.
 */
export async function removeExpenseReceipt(groupId: string, expenseId: string): Promise<void> {
  await removeImage(RECEIPT_BUCKET, expenseReceiptPath(groupId, expenseId));
  await logReceiptEvent(groupId, expenseId, 'removed');
}

/**
 * Resolve a group expense's kept bill to a displayable signed URL, or null when
 * none was ever kept. Doubles as the existence check — the `r2-sign` edge
 * returns nothing for an object it has no record of, so a null here means "no
 * receipt", and the affordance simply hides.
 */
export async function expenseReceiptUrl(
  groupId: string,
  expenseId: string,
): Promise<string | null> {
  if (isDemoGroupId(groupId) || isDemoId(expenseId)) return null;
  return imageUrl(RECEIPT_BUCKET, expenseReceiptPath(groupId, expenseId));
}

// ───────────────────────────────────────── profile photos (Storage) ──

const AVATAR_BUCKET = 'avatars';

/**
 * Upload your own profile photo.
 *
 * `<profileId>/avatar.<ext>`, which the storage policies key off: you may write
 * only under your own id, and it is readable by people who are in a group with
 * you. `upsert`, so changing your picture replaces the object rather than
 * leaving the old one behind to be paid for forever (ADR-011).
 *
 * `avatar_url` holds the storage path, not a URL — the bucket is private, so
 * what is displayed is a signed URL resolved at read time. Google sign-in fills
 * the same column with a real https URL; `avatarPhotoUrl` tells them apart.
 */
export async function uploadAvatar(input: {
  profileId: string;
  base64: string;
  mimeType?: string | null;
  /** The value being replaced: its object is deleted once the new one is linked (best effort). */
  previous?: string | null;
}): Promise<string> {
  const mime = normaliseImageMime(input.mimeType);
  const path = `${input.profileId}/avatar-${imageVersion()}.${imageExt(mime)}`;

  await putImage({ bucket: AVATAR_BUCKET, path, base64: input.base64, contentType: mime });

  const { error: linkError } = await backend
    .from('profiles')
    .update({ avatar_url: path })
    .eq('id', input.profileId);
  if (linkError) throw new Error(linkError.message);
  // Every upload has its own name, so the replaced one is ours to drop. A provider
  // URL (Google sign-in) is not an object in the bucket.
  const old = input.previous;
  if (old && old !== path && !/^https?:\/\//.test(old)) {
    await removeImage(AVATAR_BUCKET, old).catch(() => undefined);
  }

  return path;
}

/**
 * Resolve whatever is in `avatar_url` to something an Image can display.
 *
 * Two kinds of value live in that column: a storage path this app wrote, and an
 * https URL that came from an OAuth provider at sign-up. Signing the second
 * would fail, and returning the first unsigned would 404, so the shape of the
 * value decides.
 */
export async function avatarPhotoUrl(value: string | null): Promise<string | null> {
  if (!value) return null;
  if (/^https?:\/\//.test(value)) return value;
  return imageUrl(AVATAR_BUCKET, value);
}

export async function removeAvatar(profileId: string, value: string | null): Promise<void> {
  // Only ours to delete. A provider URL is not an object in the bucket.
  if (value && !/^https?:\/\//.test(value)) {
    await removeImage(AVATAR_BUCKET, value);
  }
  const { error } = await backend.from('profiles').update({ avatar_url: '' }).eq('id', profileId);
  if (error) throw new Error(error.message);
}

/**
 * ADR-006: a ghost is a real participant who simply hasn't joined yet.
 *
 * Goes through an RPC rather than a plain insert so normalisation happens in
 * one place. The same person typed two ways — `Ravi@Example.com` today,
 * `ravi@example.com` last week — must not become two members holding two
 * halves of a balance. The server returns the existing member id when the
 * contact already matches, so adding twice is harmless.
 */
export async function addGhostMember(
  groupId: string,
  name: string,
  contact: { email?: string | null; phone?: string | null } = {},
  accountCountry?: string | null,
): Promise<string> {
  // Read a bare local number in the caller's region before it ever reaches the
  // server, which refuses an uncoded number by design (the `member_contact_hints`
  // guard stays in place as defence in depth). No region and no country code is
  // the one case we genuinely cannot complete — a friendly ask, never raw.
  let phone: string | null;
  try {
    phone = normaliseContactPhone(contact.phone, accountCountry);
  } catch {
    throw new Error(withDialCode(activeStrings().people.phoneNeedsCountryCode));
  }
  const { data, error } = await backend.rpc('waves_add_ghost_member', {
    p_group_id: groupId,
    p_name: name.trim() || null,
    p_member_id: null,
    p_email: contact.email?.trim() || null,
    p_phone: phone,
  });
  if (error) {
    // The database speaks in codes; surface a sentence rather than a raw SQL
    // string. The phone guard should be unreachable now that entry normalises,
    // but keep the friendly line for defence in depth.
    const code = /^([A-Z_]+):/.exec(error.message)?.[1];
    throw new Error(
      code === 'PHONE_NEEDS_COUNTRY_CODE'
        ? withDialCode(activeStrings().people.phoneNeedsCountryCode)
        : code === 'NOTHING_TO_ADD'
          ? 'Give a name, an email or a number'
          : error.message,
    );
  }
  return data as string;
}

export interface WriteExpenseInput {
  groupId: string;
  /** Pass an id to append a new version to an existing expense (ADR-004). */
  expenseId?: string;
  description: string;
  category?: string | null;
  expenseDate: string;
  currency: string;
  amount: bigint;
  splitParams: SplitParams;
  participants: string[];
  payers: Record<string, bigint>;
  /** Our local computation, sent so the server can contradict us if we differ. */
  expectedShares?: Record<string, bigint>;
  notes?: string | null;
  /** "Paid to". Leave it out to keep what the expense already has; '' clears. */
  payee?: string | null;
  /** "Work expense (to claim)". Leave it out to keep what the expense has. */
  reimbursable?: boolean;
  /** How the money moved: cash | credit | debit | forex. Optional. */
  paymentMethod?: PaymentMethod | null;
  /** Denormalised custom-tag display (extends TDR §8); null for a built-in. */
  categoryMeta?: CategoryMeta | null;
  /** Where the spend happened (A43); null unless the person opted in. */
  location?: ExpenseLocation | null;
  /** A view-only link to the owner's own cloud copy of the receipt (E3). */
  receiptShareUrl?: string | null;
  /** Links a scanned receipt (ADR-008) to this expense; null when none. */
  receiptId?: string | null;
  /** The rate used, when this expense is not in the group's currency. */
  fx?: FxRecord | null;
  /**
   * The version this edit is based on (ADR-004 / TDR §4.4). Set only for an
   * edit; lets the server turn a concurrent edit into a logged conflict instead
   * of a silent overwrite. Omitted for a create.
   */
  baseVersionNo?: number | null;
  clientMutationId?: string;
}

export interface WriteExpenseResult {
  expenseId: string;
  versionId: string;
  versionNo: number;
  replayed?: boolean;
}

/**
 * Write an expense through the `expense-write` edge function (the direct,
 * online path). The server recomputes every share and owns authorization
 * (TDR §4); the body is built by the one shared serializer the web client and
 * `/sync` also use, so a direct write carries the same fields as a queued one.
 */
export async function writeExpense(input: WriteExpenseInput): Promise<WriteExpenseResult> {
  const { data, error } = await backend.functions.invoke('expense-write', {
    // One shared body builder (`buildExpenseWriteBody` in @waves/core), so this
    // direct write, the web client's direct write and the `/sync` queued write
    // all carry the same fields — including `categoryMeta` and `baseVersionNo`,
    // which this path used to drop (a direct edit lost the custom-tag display and
    // skipped the concurrent-edit conflict check). Exact/adjustment/itemized
    // splits hold minor units and JSON has no bigint, so the split is stringified
    // here before the builder passes it through.
    body: buildExpenseWriteBody({
      groupId: input.groupId,
      expenseId: input.expenseId,
      description: input.description,
      category: input.category ?? null,
      expenseDate: input.expenseDate,
      currency: input.currency,
      amount: input.amount,
      splitParams: serialiseSplitParams(input.splitParams),
      participants: input.participants,
      payers: input.payers,
      expectedShares: input.expectedShares,
      notes: input.notes ?? null,
      payee: input.payee,
      reimbursable: input.reimbursable,
      paymentMethod: input.paymentMethod ?? null,
      categoryMeta: input.categoryMeta ?? null,
      location: input.location ?? null,
      receiptShareUrl: input.receiptShareUrl ?? null,
      receiptId: input.receiptId ?? null,
      fx: input.fx ?? null,
      baseVersionNo: input.baseVersionNo ?? null,
      // Idempotency key: a retry after a flaky network must not double-post.
      clientMutationId: input.clientMutationId ?? randomUUID(),
    }),
  });

  if (error) {
    // Supabase wraps non-2xx responses; surface the server's own code.
    const detail = await readFunctionError(error);
    throw new Error(detail);
  }
  return data as WriteExpenseResult;
}

async function readFunctionError(error: unknown): Promise<string> {
  const context = (error as { context?: Response }).context;
  if (context && typeof context.json === 'function') {
    // Read before the body, because `json()` consumes it and there is no second
    // chance at the headers afterwards on some runtimes.
    const retryAfter = Number(context.headers?.get?.('Retry-After') ?? '');
    try {
      const body = (await context.json()) as { code?: string; message?: string };

      // The one refusal a person meets while doing nothing wrong, so it is the
      // one that gets said in their own language. Everything else here is a
      // developer-facing code and stays as it is: `NOT_A_MEMBER` in front of
      // somebody is a bug report, and dressing it up as a sentence would hide
      // one.
      if (body?.code === 'RATE_LIMITED') {
        const strings = activeStrings();
        return Number.isFinite(retryAfter) && retryAfter > 60
          ? strings.common.tooFastLater
          : strings.common.tooFastMoment;
      }

      if (body?.message) return body.code ? `${body.code}: ${body.message}` : body.message;
    } catch {
      /* fall through to the generic message */
    }
  }
  return error instanceof Error ? error.message : String(error);
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const { error } = await backend.rpc('waves_delete_expense', { p_expense_id: expenseId });
  if (error) throw new Error(error.message);
}

export async function restoreExpense(expenseId: string): Promise<void> {
  const { error } = await backend.rpc('waves_restore_expense', { p_expense_id: expenseId });
  if (error) throw new Error(error.message);
}

/**
 * One historical version of an expense, rich enough to diff against its
 * neighbour for the edit-history audit: the scalar fields plus the payer and
 * share rows, so "what changed" can name a field and show old → new.
 */
export interface ExpenseVersionAudit {
  id: string;
  version_no: number;
  description: string;
  /** Total, in minor units, as a string (bigint over the wire). */
  amount: string;
  currency: string;
  created_at: string;
  author_member_id: string | null;
  split_type: string;
  category: string | null;
  /** The custom tag snapshot when the category is a user tag; carries its label. */
  category_meta: { label?: string } | null;
  expense_date: string;
  location: ExpenseLocation | null;
  payers: { member_id: string; amount: string }[];
  shares: { member_id: string; amount: string }[];
  // The columns the diff reads beyond the headline fields. Without them an edit
  // that touched only a note or a time of day looked like "nothing changed".
  notes: string | null;
  /** "Paid to"; null when unset. */
  payee: string | null;
  /** "Work expense (to claim)". */
  reimbursable: boolean;
  payment_method: string | null;
  /** Time of day, a UTC instant. Null on rows from before it was editable. */
  occurred_at: string | null;
  receipt_id: string | null;
  is_deposit: boolean;
  /** Minor units; a number or string depending on size, read through BigInt. */
  balance_due_minor: string | number | null;
  balance_due_date: string | null;
  sub_event_id: string | null;
  /** Weights / percents / items; only compared, never shown. */
  split_params: unknown;
}

export async function fetchExpenseVersions(expenseId: string): Promise<ExpenseVersionAudit[]> {
  // A demo expense has no server history; its ids are not UUIDs.
  if (isDemoId(expenseId)) return [];
  return unwrap(
    await backend
      .from('expense_versions')
      .select(
        'id, version_no, description, amount, currency, created_at, author_member_id, split_type, ' +
          'category, category_meta, expense_date, location, ' +
          'notes, payee, reimbursable, payment_method, occurred_at, receipt_id, is_deposit, balance_due_minor, ' +
          'balance_due_date, sub_event_id, split_params, ' +
          'payers:expense_payers ( member_id, amount ), ' +
          'shares:expense_shares ( member_id, amount )',
      )
      .eq('expense_id', expenseId)
      .order('version_no', { ascending: false }),
  ) as unknown as ExpenseVersionAudit[];
}

export async function recordSettlement(input: {
  groupId: string;
  fromMemberId: string;
  toMemberId: string;
  amount: bigint;
  /**
   * Which rail the money moved on — a `RailId` from `@waves/core`. The coarse
   * `method` enum is derived from it server-side, so a rail the enum has never
   * heard of (Pix, Aani) still records rather than being rejected.
   */
  rail: string;
  currency?: string;
  note?: string | null;
  allocations?: { expenseId: string; amount: bigint }[];
  clientMutationId?: string;
  /** The day the money moved (YYYY-MM-DD); the server dates it today when omitted. */
  paidAt?: string;
  /** The total of the plan transfer being paid (B-368), so a part payment says "of" the right figure. */
  owed?: bigint;
}): Promise<string> {
  const { data, error } = await backend.rpc('waves_record_settlement', {
    p_group_id: input.groupId,
    p_from_member_id: input.fromMemberId,
    p_to_member_id: input.toMemberId,
    p_amount: input.amount.toString(),
    // The enum only knows these four. Everything else is `other` there and
    // itself in `p_rail`.
    p_method: (['upi', 'cash', 'bank', 'other'] as const).includes(input.rail as SettlementMethod)
      ? (input.rail as SettlementMethod)
      : 'other',
    p_rail: input.rail,
    p_currency: input.currency ?? null,
    p_note: input.note ?? null,
    p_allocations: (input.allocations ?? []).map((allocation) => ({
      expenseId: allocation.expenseId,
      amount: allocation.amount.toString(),
    })),
    p_client_mutation_id: input.clientMutationId ?? randomUUID(),
    ...(input.paidAt ? { p_paid_at: input.paidAt } : {}),
    ...(input.owed !== undefined ? { p_owed: input.owed.toString() } : {}),
  });
  if (error) throw new Error(error.message);
  return data as string;
}

export async function confirmSettlement(settlementId: string): Promise<void> {
  const { error } = await backend.rpc('waves_confirm_settlement', {
    p_settlement_id: settlementId,
  });
  if (error) throw new Error(error.message);
}

export async function updateGroup(
  groupId: string,
  patch: Partial<{
    name: string | null;
    /** Normalise through `normaliseGroupDescription` before sending: NULL, not
     *  '', and never longer than the column's CHECK allows. */
    description: string | null;
    type: GroupType;
    cover_emoji: string | null;
    photo_path: string | null;
    simplify_debts: boolean;
    default_currency: string;
    /** ISO-3166 alpha-2 — decides which payment rails the group is offered. */
    country_code: string | null;
    archived_at: string | null;
    start_date: string | null;
    end_date: string | null;
    time_zone: string;
    remind_daily: boolean;
    remind_morning_at: string;
    remind_evening_at: string;
    /** Normalise through `normaliseGroupTag`: NULL, not '', max 24 chars. */
    custom_tag: string | null;
    /** A `GROUP_COVER_COLORS` key, or null to go back to the app's colour. */
    cover_color: string | null;
    /** The families, or null for none. Admin-only: /sync and the column guard refuse anyone else. */
    units: GroupUnits | null;
    /** 'split' | 'pool'. Admin-only: /sync and the column guard refuse anyone else. */
    ledger_mode: 'split' | 'pool';
    /**
     * Content-guard token: the units map the edit was made FROM (the screen's
     * current mirror/optimistic value). Sent alongside `units` so /sync can
     * compare by content and detect a concurrent edit without being confused by
     * an unrelated group rename (which bumps updated_seq but not units).
     * Never written to the groups row — only read by the guard on the server.
     */
    baseUnits: GroupUnits | null;
  }>,
): Promise<void> {
  // baseUnits is a sync-only guard token consumed by /sync on the server;
  // it must never reach the groups column (PostgREST would reject it).
  const { baseUnits: _, ...dbPatch } = { ...patch };
  const { error } = await backend.from('groups').update(dbPatch).eq('id', groupId);
  if (error) throw new Error(error.message);
}

/** Rename a ghost, or set a per-group VPA override on your own membership. */
export async function updateMember(
  memberId: string,
  patch: Partial<{ ghost_name: string; vpa: string | null }>,
): Promise<void> {
  const { error } = await backend.from('group_members').update(patch).eq('id', memberId);
  if (error) throw new Error(error.message);
}

/**
 * Promote a member to admin, or demote one back. Admin-only and last-admin
 * safety live in the RPC — a role is never a column a client writes, so this
 * cannot go through `updateMember` (a trigger would reject it).
 */
export async function setMemberRole(
  memberId: string,
  role: 'admin' | 'manager' | 'member',
): Promise<void> {
  const { error } = await backend.rpc('waves_set_member_role', {
    p_member_id: memberId,
    p_role: role,
  });
  if (error) throw new Error(error.message);
}

/**
 * An admin takes somebody out of the group. The same soft exit as leaving, done
 * to another person, so it cannot be a plain update (the policy only lets you
 * write your own row): `waves_remove_member` checks the caller is an admin, will
 * not remove yourself, and keeps every expense and balance.
 */
export async function removeMember(memberId: string): Promise<void> {
  const { error } = await backend.rpc('waves_remove_member', { p_member_id: memberId });
  if (error) throw new Error(error.message);
}

/** Leaving is a soft exit: history stays, the person stops accruing new shares. */
export async function leaveGroup(memberId: string): Promise<void> {
  const { error } = await backend
    .from('group_members')
    .update({ left_at: new Date().toISOString() })
    .eq('id', memberId);
  if (error) throw new Error(error.message);
}

/**
 * Delete a group for everyone (A49) — Splitwise-style. A group-wide tombstone,
 * not a row delete: the ledger stays append-only (ADR-004), the group simply
 * leaves every member's lists on their next sync.
 *
 * Admin-only is enforced in `waves_delete_group`, not here — the button only
 * offers it to an admin, so the coded refusal is defence-in-depth. It is turned
 * into a sentence the same way `importLedger` maps its codes.
 *
 * There is deliberately no settled-only refusal to map any more: an admin may
 * delete a group with balances still open in it. The client warns, in as many
 * words, that doing so destroys the record of those debts for every member —
 * see `confirmDelete` on the group settings screen.
 */
export async function deleteGroup(groupId: string): Promise<void> {
  const { error } = await backend.rpc('waves_delete_group', { p_group_id: groupId });
  if (error) {
    const code = /^([A-Z_]+):/.exec(error.message)?.[1];
    const strings = activeStrings();
    // Carry the coded reason on the Error so the caller can pick the right
    // localized line in the render locale. The message is still a sentence (not
    // raw PostgREST) for any non-UI consumer / crash report; the unknown case
    // keeps the raw message, which the UI runs through friendlyError so it is
    // never shown verbatim.
    const thrown = new Error(code === 'NOT_ADMIN' ? strings.group.deleteAdminOnly : error.message);
    if (code === 'NOT_ADMIN') {
      (thrown as { code?: string }).code = code;
    }
    throw thrown;
  }
}

// ─────────────────────────────────────────────── invites (ADR-006) ──

// Re-exported rather than defined here — `@/lib/webUrl` is the single source
// for the site's domain, shared with the QR scanner's host allowlist so the
// two can never drift apart. See that file for why.
export { INVITE_BASE, groupJoinLink } from '@/lib/webUrl';

export interface InvitePreview {
  group: {
    id: string;
    name: string;
    cover_emoji: string | null;
    default_currency: string;
    type?: string;
  } | null;
  memberCount: number;
  claimable: { memberId: string; name: string | null }[];
  /** A vendor's own invite: the join screen speaks of bills, not expenses and leave. */
  vendor?: boolean;
}

export async function previewInvite(token: string): Promise<InvitePreview> {
  const { data, error } = await backend.functions.invoke('invite-accept', {
    body: { token, mode: 'preview' },
  });
  if (error) throw new Error(await readFunctionError(error));
  // A company preview carries the group only (members stay private); the join screen reads both.
  return { memberCount: 0, claimable: [], ...(data as Partial<InvitePreview>) } as InvitePreview;
}

/**
 * Two outcomes, because claiming a place is a request now (ADR-006).
 *
 * Joining as somebody new is immediate and comes back with a `memberId`.
 * Claiming a ghost comes back `pending`: an admin of the group has to agree,
 * and until they do the arrival is not in the group. Handing the place over on
 * request would let anybody holding the link inherit that name's whole
 * history.
 */
export type AcceptedInvite =
  | {
      group: { id: string; name: string; type?: string };
      memberId: string;
      claimed?: boolean;
      /** The link was a vendor's own invite: they land on their ledger. */
      vendor?: boolean;
    }
  | {
      group: { id: string; name: string };
      pending: true;
      claimId: string;
      alreadyPending: boolean;
    };

export async function acceptInvite(input: {
  token: string;
  claimMemberId?: string | null;
  displayName?: string | null;
}): Promise<AcceptedInvite> {
  const { data, error } = await backend.functions.invoke('invite-accept', {
    body: { ...input, mode: 'join' },
  });
  if (error) throw new Error(await readFunctionError(error));
  return data as AcceptedInvite;
}

// ──────────────────────────── claiming somebody's place (ADR-006) ──

export interface PendingClaim {
  id: string;
  member_id: string;
  ghost_name: string | null;
  requester_name: string | null;
  requested_name: string | null;
  created_at: string;
}

/** What an admin of this group has been asked. Empty for everybody else. */
export async function fetchMemberClaims(groupId: string): Promise<PendingClaim[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_group_member_claims', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as PendingClaim[];
}

/**
 * An admin answering. Approving is the claim itself — one UPDATE inside the
 * function moves the ghost row to the person, so nothing is copied and every
 * share and settlement filed against that name comes with it.
 */
export async function decideMemberClaim(
  claimId: string,
  approve: boolean,
): Promise<{ ok: boolean; reason?: string; status?: string }> {
  const { data, error } = await backend.rpc('waves_decide_member_claim', {
    p_claim_id: claimId,
    p_approve: approve,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as { ok: boolean; reason?: string; status?: string };
}

/**
 * "This is me": a member already in the group asks for the placeholder that
 * was added for them. An admin asking is confirmed on the spot (`approved`);
 * anybody else waits for an admin (`pending`). Refused with `HAS_HISTORY` when
 * the asker's own row already has money on it, which an append-only ledger
 * cannot move.
 */
export async function claimMemberAsMe(
  memberId: string,
): Promise<{ ok: boolean; reason?: string; status?: string }> {
  const { data, error } = await backend.rpc('waves_claim_member_as_me', {
    p_member_id: memberId,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as { ok: boolean; reason?: string; status?: string };
}

// ──────────────── an admin saying who a placeholder is (link_placeholder_member) ──

/** The answer every link call gives: `ok`, or a reason the screen can word. */
export interface LinkVerdict {
  ok: boolean;
  reason?: string;
  status?: string;
  /** The ask, when one was made or is already waiting. */
  request_id?: string;
  /** The member the person is (or now is) in this group. */
  member_id?: string;
  already_pending?: boolean;
  bills?: number;
}

/** An ask this group's admins are waiting on. */
export interface PendingMemberLink {
  id: string;
  member_id: string;
  target_id: string;
  target_name: string | null;
  target_avatar: string | null;
  created_at: string;
}

/** An ask addressed to me: "Vivek says you are Renee in Goa trip". */
export interface MemberLinkForMe {
  id: string;
  group_id: string;
  group_name: string | null;
  member_id: string;
  ghost_name: string | null;
  requester_name: string | null;
  created_at: string;
  /** 'invite': somebody added me to the group and I must accept. Older servers omit it. */
  kind?: 'link' | 'invite';
  group_type?: string | null;
}

/** Where an Invited placeholder stands, for the member list. */
export interface GroupInviteState {
  member_id: string;
  status: 'pending' | 'declined';
}

/** Somebody the viewer already shares a group with, offered as "who Renee is". */
export interface LinkCandidate {
  profile_id: string;
  display_name: string;
  avatar_url: string | null;
}

/**
 * A. The placeholder and a member of this group are the same person: fold the
 * placeholder into them. Admin only; every bill gets one new version with the
 * lines re-pointed (ADR-004), the placeholder row is retired.
 */
export async function mergeMemberInto(
  memberId: string,
  intoMemberId: string,
): Promise<LinkVerdict> {
  const { data, error } = await backend.rpc('waves_merge_member_into', {
    p_member_id: memberId,
    p_into_member_id: intoMemberId,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as LinkVerdict;
}

/**
 * B. The person is not in the group: ask them. Comes back `pending` (or
 * `ALREADY_IN_GROUP` with their `member_id`, which is a merge instead).
 */
export async function requestMemberLink(
  memberId: string,
  targetProfileId: string,
): Promise<LinkVerdict> {
  const { data, error } = await backend.rpc('waves_request_member_link', {
    p_member_id: memberId,
    p_target_profile_id: targetProfileId,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as LinkVerdict;
}

/** The person asked answers: accepting takes the place and its history. */
export async function decideMemberLink(requestId: string, accept: boolean): Promise<LinkVerdict> {
  const { data, error } = await backend.rpc('waves_decide_member_link', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as LinkVerdict;
}

/** Join or decline a group I was invited to (joining is always mine to accept). */
export async function answerGroupInvite(requestId: string, accept: boolean): Promise<LinkVerdict> {
  const { data, error } = await backend.rpc(
    accept ? 'waves_accept_group_invite' : 'waves_decline_group_invite',
    { p_request_id: requestId },
  );
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as LinkVerdict;
}

/** Who in this group is Invited · waiting, or declined. Online only, like the other link reads. */
export async function fetchGroupInvites(groupId: string): Promise<GroupInviteState[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_group_invites', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupInviteState[];
}

// ─────────────── family and couple members: invited by a verified number ──
// Nobody joins a family or couple group by name alone. Adding somebody is an
// invite to their phone number; they accept it from their own Waves account,
// whose number was proved with a code (20270408090000_family_verified_members).

/** What the invite answered: see `inviteOutcome` in lib/familyMembers. */
export interface FamilyInviteAnswer {
  ok: boolean;
  invite_id?: string;
  on_waves?: boolean;
  already_member?: boolean;
  already_invited?: boolean;
  reason?: string;
}

/** Invite one E.164 number (`+919876543210`) into a family or couple group. */
export async function inviteFamilyByPhone(
  groupId: string,
  phone: string,
): Promise<FamilyInviteAnswer> {
  const { data, error } = await backend.rpc('waves_invite_family_by_phone', {
    p_group_id: groupId,
    p_phone: phone,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as FamilyInviteAnswer;
}

/** A family invite addressed to my verified number. */
export interface MyFamilyInvite {
  id: string;
  group_id: string;
  group_name: string | null;
  group_type: string | null;
  invited_by_name: string | null;
  created_at: string;
}

export async function fetchMyFamilyInvites(): Promise<MyFamilyInvite[]> {
  const { data, error } = await authedRpc('waves_my_family_invites');
  if (error) throw new Error(error.message);
  return (data ?? []) as MyFamilyInvite[];
}

export interface FamilyInviteVerdict {
  ok: boolean;
  group_id?: string;
  member_id?: string;
  reason?: string;
}

/** Join (or decline) a family group I was invited to by number. */
export async function answerFamilyInvite(
  inviteId: string,
  accept: boolean,
): Promise<FamilyInviteVerdict> {
  const { data, error } = await backend.rpc('waves_answer_family_invite', {
    p_invite_id: inviteId,
    p_accept: accept,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as FamilyInviteVerdict;
}

/** A number this group has invited and is still waiting on. */
export interface GroupFamilyInvite {
  id: string;
  phone: string;
  invited_by_name: string | null;
  created_at: string;
}

export async function fetchGroupFamilyInvites(groupId: string): Promise<GroupFamilyInvite[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_group_family_invites', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as GroupFamilyInvite[];
}

export async function cancelFamilyInvite(
  inviteId: string,
): Promise<{ ok: boolean; reason?: string }> {
  const { data, error } = await backend.rpc('waves_cancel_family_invite', {
    p_invite_id: inviteId,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as { ok: boolean; reason?: string };
}

/** The asker (or an admin) takes the ask back. */
export async function cancelMemberLink(requestId: string): Promise<LinkVerdict> {
  const { data, error } = await backend.rpc('waves_cancel_member_link', {
    p_request_id: requestId,
  });
  if (error) throw new Error(error.message);
  return (data ?? { ok: false }) as LinkVerdict;
}

/** What this group's admins have asked and are waiting on. Empty for others. */
export async function fetchGroupMemberLinks(groupId: string): Promise<PendingMemberLink[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_group_member_links', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  return (data ?? []) as PendingMemberLink[];
}

/** The asks waiting on me. */
export async function fetchMyMemberLinks(): Promise<MemberLinkForMe[]> {
  const { data, error } = await authedRpc('waves_my_member_links');
  if (error) throw new Error(error.message);
  return (data ?? []) as MemberLinkForMe[];
}

/** Who a placeholder could be: the people I share a group with, not already here. */
export async function fetchMemberLinkCandidates(groupId: string): Promise<LinkCandidate[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_member_link_candidates', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as LinkCandidate[];
}

/** People from the viewer's other companies (admin only; the server enforces it). */
export async function fetchCompanyPastPeople(groupId: string): Promise<PastPersonRow[]> {
  const { data, error } = await backend.rpc('waves_company_past_people', {
    p_target_group: groupId,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as PastPersonRow[];
}

export async function addCompanyPastPeople(
  groupId: string,
  sourceMemberIds: readonly string[],
): Promise<void> {
  const { error } = await backend.rpc('waves_company_add_past_people', {
    p_target_group: groupId,
    p_source_member_ids: sourceMemberIds,
  });
  if (error) throw new Error(error.message);
}

/**
 * The group's durable join link (WhatsApp-style): a stable, re-showable token,
 * made on first use. Any member may fetch it; it is the same token on every call
 * while it is live, so the QR is stable across opens and devices.
 */
export async function ensureGroupJoinToken(groupId: string): Promise<string> {
  const { data, error } = await backend.rpc('waves_ensure_group_join_token', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

/** A fresh link; the old one stops working, which is what lets an admin invite back someone they removed. */
export async function resetGroupJoinToken(groupId: string): Promise<string> {
  const { data, error } = await backend.rpc('waves_reset_group_join_token', {
    p_group_id: groupId,
  });
  if (error) throw new Error(error.message);
  return data as string;
}

// ──────────────────────────────────────── export (ADR-012) ──

export interface ExportResult {
  filename: string;
  contentType: string;
  content: string;
  /** 'base64' when `content` is binary (PDF); text formats omit it. */
  encoding?: 'utf8' | 'base64';
}

export async function exportData(input: {
  groupId?: string;
  format: 'json' | 'csv' | 'pdf';
  csvSeparator?: string;
}): Promise<ExportResult> {
  const { data, error } = await backend.functions.invoke('export-data', { body: input });
  if (error) throw new Error(await readFunctionError(error));
  return data as ExportResult;
}

// ─────────────────────────────────── Splitwise import (ADR-012) ──

export interface ImportPerson {
  /** The column heading from the file, which is also the key used in each row. */
  name: string;
  /** An existing member to attribute this column to, or null to create a ghost. */
  memberId: string | null;
}

export interface ImportExpense {
  clientMutationId: string;
  description: string;
  category: string | null;
  /** ISO date, YYYY-MM-DD. */
  date: string;
  currency: string;
  amount: bigint;
  payers: Record<string, bigint>;
  shares: Record<string, bigint>;
  /**
   * How the file said the expense was split, when it said. Only `'equal'` is
   * acted on: the server stores the row as an equal split when its shares are
   * within a minor unit of each other. Anything else is stored as exact.
   */
  splitHint?: 'equal';
}

export interface ImportSettlement {
  clientMutationId: string;
  /** Display names, resolved to member ids server-side. */
  from: string;
  to: string;
  currency: string;
  amount: bigint;
  method: string;
  status: string;
  note?: string | null;
  /** ISO timestamp. */
  at: string;
}

/**
 * The wire shape of one imported row. Minor units as strings all the way down:
 * a number in JSON is a double, and a double is how a paisa goes missing from a
 * four-year history.
 */
function importExpenseRow(expense: ImportExpense): Record<string, unknown> {
  return {
    clientMutationId: expense.clientMutationId,
    description: expense.description,
    category: expense.category,
    date: expense.date,
    currency: expense.currency,
    amount: expense.amount.toString(),
    payers: Object.fromEntries(
      Object.entries(expense.payers).map(([name, value]) => [name, value.toString()]),
    ),
    shares: Object.fromEntries(
      Object.entries(expense.shares).map(([name, value]) => [name, value.toString()]),
    ),
    ...(expense.splitHint ? { splitHint: expense.splitHint } : {}),
  };
}

function importSettlementRow(settlement: ImportSettlement): Record<string, unknown> {
  return {
    clientMutationId: settlement.clientMutationId,
    from: settlement.from,
    to: settlement.to,
    currency: settlement.currency,
    amount: settlement.amount.toString(),
    method: settlement.method,
    status: settlement.status,
    note: settlement.note ?? null,
    at: settlement.at,
  };
}

export interface ImportResult {
  groupId: string;
  expenses: number;
  ghosts: number;
  settlements?: number;
  /** Of those, the ones that landed pending because somebody else on Waves has to confirm them. */
  settlementsPending?: number;
  members: Record<string, string>;
}

/**
 * Write a parsed file — a Splitwise export or one of ours — into a group.
 *
 * One RPC, so one transaction: a person moving four years of history cannot
 * tell a half-finished import from a complete one, because the balances add up
 * either way — they are just the balances of a smaller group that never
 * existed. Either every ghost and every row lands, or nothing does.
 *
 * `clientMutationId` per row makes a second tap on Import a replay rather than
 * a second copy (ADR-005), so generate them once and reuse them on retry.
 */
export async function importLedger(input: {
  groupId: string;
  people: ImportPerson[];
  expenses: ImportExpense[];
  /** Only a Waves export has these; a Splitwise file has no notion of them. */
  settlements?: ImportSettlement[];
  origin?: 'splitwise' | 'waves';
}): Promise<ImportResult> {
  const { data, error } = await backend.rpc('waves_import_ledger', {
    p_group_id: input.groupId,
    p_people: input.people,
    p_origin: input.origin ?? 'splitwise',
    p_settlements: (input.settlements ?? []).map(importSettlementRow),
    p_expenses: input.expenses.map(importExpenseRow),
  });

  if (error) {
    const code = /^([A-Z_]+):/.exec(error.message)?.[1];
    throw new Error(
      code === 'NOT_A_MEMBER'
        ? 'You are not in that group'
        : code === 'NO_PEOPLE'
          ? 'That file named nobody to import'
          : error.message,
    );
  }
  return data as ImportResult;
}

// ───────────────────────────── import into a group, in batches ──

/** What kind of file an import came from; stored on its batch. */
export type ImportSource = 'csv' | 'splitwise' | 'waves_csv' | 'waves_json' | 'xlsx' | 'screenshot';

export interface ImportBatchResult {
  groupId: string;
  batchId: string;
  /** Written by the chunk that just landed (0 for a replayed one). */
  expenses: number;
  ghosts: number;
  settlements: number;
  settlementsPending: number;
  /** Name from the file to member id, ghosts included. */
  members: Record<string, string>;
  /** The batch so far, across every chunk. */
  totals: { expenses: number; settlements: number; ghosts: number };
}

/** Progress after each chunk lands. */
export interface ImportProgress {
  /** 1-based. */
  chunk: number;
  chunks: number;
  /** Rows (expenses and settlements) written or replayed so far, of `total`. */
  done: number;
  total: number;
  result: ImportBatchResult;
}

/**
 * A chunk the server refused or never answered. Carries how far the import got
 * so the screen can say "38 of 42 imported" and offer a retry: the retry sends
 * the same ids, so the chunks that already landed are replays.
 */
export class ImportChunkError extends Error {
  constructor(
    message: string,
    readonly code: string | null,
    readonly done: number,
    readonly total: number,
  ) {
    super(message);
    this.name = 'ImportChunkError';
  }
}

const IMPORT_ERROR_TEXT: Readonly<Record<string, string>> = {
  NOT_A_MEMBER: 'You are not in that group',
  NO_PEOPLE: 'That file named nobody to import',
  TOO_MANY_ROWS: 'That is too many rows to import in one go',
  BATCH_CONFLICT: 'That import belongs to somebody else',
  IMPORT_UNDONE: 'That import was undone. Start a new one',
  IMPORT_EDITED:
    'Something from this import has been changed since, so it cannot be undone in one go',
  IMPORT_UNDO_EXPIRED: 'An import can only be undone within 24 hours',
  NOT_ALLOWED: 'Only the person who imported this, or an admin, can undo it',
  NOT_FOUND: 'That import no longer exists',
};

function importErrorCode(message: string): string | null {
  return /^([A-Z_]+):/.exec(message)?.[1] ?? null;
}

/**
 * Write a parsed file into an EXISTING group, 250 rows at a time, all under
 * one `batchId` (`waves_import_into_group`).
 *
 * Choose `batchId` and every row's `clientMutationId` once, before the first
 * call, and reuse them on a retry: that makes the whole import idempotent. A
 * chunk that already landed is a replay (no row, ghost or settlement twice), so
 * "retry" is simply "call this again". Each chunk is atomic; the import as a
 * whole is not, which is why `onChunk` exists: it reports honest progress, and
 * a failure says how far it got (`ImportChunkError`).
 *
 * Expenses go first, then settlements. The other members of the group get one
 * digest notification, sent with the LAST chunk.
 */
export async function importIntoGroup(input: {
  groupId: string;
  batchId: string;
  source: ImportSource;
  people: ImportPerson[];
  expenses: ImportExpense[];
  settlements?: ImportSettlement[];
  /** Rows per call; the server accepts at most 500. */
  chunkSize?: number;
  onChunk?: (progress: ImportProgress) => void;
}): Promise<ImportBatchResult> {
  const settlements = input.settlements ?? [];
  const total = input.expenses.length + settlements.length;
  const chunkSize = Math.max(1, Math.floor(input.chunkSize ?? IMPORT_CHUNK_SIZE));
  const chunks = Math.max(1, Math.ceil(total / chunkSize));

  let last: ImportBatchResult | null = null;
  let done = 0;
  for (let index = 0; index < chunks; index += 1) {
    const from = index * chunkSize;
    const to = Math.min(total, from + chunkSize);
    // Expenses occupy [0, expenses.length) and settlements the rest.
    const expenseSlice = input.expenses.slice(
      Math.min(from, input.expenses.length),
      Math.min(to, input.expenses.length),
    );
    const settlementSlice = settlements.slice(
      Math.max(0, from - input.expenses.length),
      Math.max(0, to - input.expenses.length),
    );

    const { data, error } = await backend.rpc('waves_import_into_group', {
      p_group_id: input.groupId,
      p_batch_id: input.batchId,
      p_source: input.source,
      p_people: input.people,
      p_expenses: expenseSlice.map(importExpenseRow),
      p_settlements: settlementSlice.map(importSettlementRow),
      p_final: index === chunks - 1,
    });
    if (error) {
      const code = importErrorCode(error.message);
      throw new ImportChunkError(
        (code && IMPORT_ERROR_TEXT[code]) || error.message,
        code,
        done,
        total,
      );
    }

    last = data as ImportBatchResult;
    done = to;
    input.onChunk?.({ chunk: index + 1, chunks, done, total, result: last });
  }
  // `chunks` is at least 1, so the loop ran.
  return last as ImportBatchResult;
}

export interface UndoImportResult {
  batchId: string;
  /** True when it had already been undone: nothing more happened. */
  replayed: boolean;
  expenses: number;
  settlements: number;
  /** Ghosts the import created that were taken back out, and ones kept because something else uses them. */
  ghostsRemoved: number;
  ghostsKept: number;
}

/**
 * Reverse a whole import (`waves_undo_import`): its expenses are deleted (they
 * sit in the group's Deleted list like any other), its settlements cancelled,
 * and the people it added taken out again. Only the importer or an admin, within
 * 24 hours, and only if nothing from it has been edited since.
 */
export async function undoImport(batchId: string): Promise<UndoImportResult> {
  const { data, error } = await backend.rpc('waves_undo_import', { p_batch_id: batchId });
  if (error) {
    const code = importErrorCode(error.message);
    const thrown = new Error((code && IMPORT_ERROR_TEXT[code]) || error.message);
    if (code) (thrown as { code?: string }).code = code;
    throw thrown;
  }
  const row = (data ?? {}) as Partial<UndoImportResult>;
  return {
    batchId,
    replayed: row.replayed === true,
    expenses: row.expenses ?? 0,
    settlements: row.settlements ?? 0,
    ghostsRemoved: row.ghostsRemoved ?? 0,
    ghostsKept: row.ghostsKept ?? 0,
  };
}

// ─────────────────────────────── notification preferences (ADR-010) ──

/**
 * Re-exported from `@waves/core`, where the shape lives. It used to be declared
 * here as well, and the two copies had already drifted apart from the SQL that
 * actually obeys the keys — see the note on the source.
 */
export { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs };

export async function fetchNotificationPrefs(profileId: string): Promise<NotificationPrefs> {
  const { data, error } = await authedMyProfile('notification_prefs', profileId, 'single');
  if (error) throw new Error(error.message);
  return { ...DEFAULT_NOTIFICATION_PREFS, ...((data?.notification_prefs ?? {}) as object) };
}

export async function saveNotificationPrefs(
  profileId: string,
  prefs: NotificationPrefs,
): Promise<void> {
  const { error } = await backend
    .from('profiles')
    .update({ notification_prefs: prefs })
    .eq('id', profileId);
  if (error) throw new Error(error.message);
}

// ───────────────────────── turning a guest into a real account (ADR-006) ──
// You can use Waves without giving it anything. Adding an email or a phone
// number later is what makes the account reachable from a second device — it
// does not create a new account, so nothing entered as a guest is lost.

export enum ContactChannel {
  Email = 'email',
  Phone = 'phone',
}

/**
 * Attach a contact to the current (possibly anonymous) user. Supabase sends a
 * six-digit code; nothing changes until `confirmContact` verifies it.
 */
export async function startAddingContact(channel: ContactChannel, value: string): Promise<void> {
  // Normalised here rather than sent as typed. A number without a country code
  // is refused with a sentence somebody can act on, instead of whatever the
  // auth service says about it — and it is the same rule the invite columns
  // enforce in the database, so one form cannot accept what another rejects.
  const normalised = channel === 'email' ? normaliseEmail(value) : normalisePhone(value);
  // A phone number is proved by Firebase, the same way signing in with one is.
  // Not by GoTrue: it would send the code through whatever SMS provider the
  // project has, which is the arrangement this app deliberately does not have —
  // and two ways of verifying a number is how they drift into disagreeing.
  if (channel === 'phone') {
    await sendPhoneCode(normalised);
    return;
  }
  const { error } = await backend.auth.updateUser({ email: normalised });
  if (error) throw new Error(describeAuthError(error.message, channel));
}

export async function confirmContact(
  channel: ContactChannel,
  value: string,
  token: string,
): Promise<void> {
  const normalised = channel === 'email' ? normaliseEmail(value) : normalisePhone(value);
  if (channel === 'phone') {
    await attachPhoneCode(normalised, token.trim());
    return;
  }
  const { error } = await backend.auth.verifyOtp({
    email: normalised,
    token: token.trim(),
    type: 'email_change',
  });
  if (error) throw new Error(error.message);
}

/**
 * Take a phone number or an email off the account.
 *
 * The rules live on the server (`contact-unlink`), not here: a contact can be
 * unlinked only a week after it was linked, never when it is the last way back
 * in, and a new one cannot be linked for a week after. The screen reads the same
 * dates to explain itself, but the function is what refuses. Its `message` is
 * written to be read, so it is passed through as the error.
 */
export class ContactUnlinkRefused extends Error {
  constructor(
    readonly code: 'TOO_SOON' | 'LAST_SIGN_IN' | 'NOT_LINKED',
    /** When unlinking opens, for `TOO_SOON`; epoch ms, or null. */
    readonly unlockAt: number | null,
  ) {
    super(code);
    this.name = 'ContactUnlinkRefused';
  }
}

export async function unlinkContact(channel: ContactChannel): Promise<void> {
  const { data, error } = await backend.functions.invoke('contact-unlink', {
    body: { channel },
  });
  if (error) {
    // The refusals come back as a code the screen words in the person's own
    // language — the server's sentence is English only. Anything else is a
    // failure like any other.
    let refused: ContactUnlinkRefused | null = null;
    const response = (error as { context?: unknown }).context;
    if (response instanceof Response) {
      try {
        const body = (await response.clone().json()) as { code?: unknown; unlockAt?: unknown };
        if (
          body.code === 'TOO_SOON' ||
          body.code === 'LAST_SIGN_IN' ||
          body.code === 'NOT_LINKED'
        ) {
          const at = typeof body.unlockAt === 'string' ? Date.parse(body.unlockAt) : NaN;
          refused = new ContactUnlinkRefused(body.code, Number.isNaN(at) ? null : at);
        }
      } catch {
        // A body that is not our JSON says nothing worth showing.
      }
    }
    if (refused) throw refused;
    throw error;
  }
  if (!(data as { unlinked?: boolean } | null)?.unlinked) {
    throw new Error('Could not unlink that just now.');
  }
  // The user held on this device still carries the contact until the token is
  // reissued; refreshing is what makes the screen agree with the server.
  await backend.auth.refreshSession();
}

/**
 * When each channel was last unlinked, for the "add a new one from…" line.
 * Empty on any failure, including a server that predates the table: the server
 * still refuses a relink inside the week, so this is explanation, not the rule.
 */
export async function fetchContactUnlinks(): Promise<Partial<Record<ContactChannel, string>>> {
  try {
    const { data, error } = await backend.from('contact_unlinks').select('channel, unlinked_at');
    if (error || !data) return {};
    const out: Partial<Record<ContactChannel, string>> = {};
    for (const row of data as { channel: string; unlinked_at: string }[]) {
      if (row.channel === ContactChannel.Email || row.channel === ContactChannel.Phone) {
        out[row.channel] = row.unlinked_at;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Both failures here are project configuration rather than anything the person
 * did wrong, and the raw messages ("Manual linking is disabled") would send
 * them looking for a mistake they did not make.
 */
function describeAuthError(message: string, channel: ContactChannel): string {
  if (/manual linking/i.test(message)) {
    return 'Linking a contact is switched off for this Waves server. Nothing is lost — carry on as a guest.';
  }
  if (channel === 'phone' && /provider|sms|not enabled|unsupported/i.test(message)) {
    return 'This Waves server cannot send SMS yet. Try an email address instead.';
  }
  return message;
}

// ─────────────────────────────── receipt scanning (ADR-008) ──

export interface ScanResult {
  receiptId: string;
  status: 'parsed' | 'needs_review';
  parsed: ParsedReceipt;
  check: ReceiptCheck;
  quota: { used: number; limit: number };
}

/**
 * Upload a receipt photo and have it read.
 *
 * The image goes to the private `receipts` bucket first so the model is fed by
 * the edge function rather than by a URL we hand out — and so a scan that fails
 * can be retried without asking the user to photograph the bill again.
 */
export async function scanReceipt(input: {
  groupId: string;
  base64: string;
  mimeType?: string | null;
  currency?: string;
}): Promise<ScanResult> {
  const receiptId = randomUUID();
  const mime = normaliseImageMime(input.mimeType);
  const path = `${input.groupId}/${receiptId}.${imageExt(mime)}`;

  await putImage({
    bucket: 'receipts',
    path,
    base64: input.base64,
    contentType: mime,
    groupId: input.groupId,
  });

  const { data, error } = await backend.functions.invoke('receipt-parse', {
    body: {
      groupId: input.groupId,
      receiptId,
      storagePath: path,
      source: 'camera',
      currency: input.currency ?? fallbackCurrency(),
    },
  });
  if (error) throw new Error(await readFunctionError(error));
  return data as ScanResult;
}

/**
 * Read a bill that has no group yet (the capture screen). The photo rides in the
 * request, nothing is stored or recorded, and the caller's own monthly scan
 * quota applies, as for a group scan.
 */
export async function scanReceiptNoGroup(input: {
  base64: string;
  mimeType?: string | null;
  currency?: string;
}): Promise<Omit<ScanResult, 'receiptId'>> {
  const { data, error } = await backend.functions.invoke('receipt-parse', {
    body: {
      imageBase64: input.base64,
      imageMime: normaliseImageMime(input.mimeType),
      source: 'camera',
      currency: input.currency ?? fallbackCurrency(),
    },
  });
  if (error) throw new Error(await readFunctionError(error));
  trackFeature('receipt_scan');
  return data as Omit<ScanResult, 'receiptId'>;
}

/** A pasted Swiggy/Zomato/WhatsApp bill — no photograph involved. */
export async function scanReceiptText(input: {
  groupId: string;
  rawText: string;
  currency?: string;
  /**
   * Where the text came from. A photo read by on-device OCR is still a camera
   * scan — calling it a paste would quietly merge two different behaviours in
   * the usage metering.
   */
  source?: 'camera' | 'gallery' | 'text_paste';
}): Promise<ScanResult> {
  const { data, error } = await backend.functions.invoke('receipt-parse', {
    body: {
      groupId: input.groupId,
      rawText: input.rawText,
      source: input.source ?? 'text_paste',
      currency: input.currency ?? fallbackCurrency(),
    },
  });
  if (error) throw new Error(await readFunctionError(error));
  return data as ScanResult;
}

// ───────────────────────────────────────────── exchange rates ──

/**
 * Today's mid-market rate, as the exact rational that gets stored on the
 * expense.
 *
 * This can fail — no network, no published rate for the pair — and that is not
 * an error worth blocking on. Typing the rate always works, and for a card
 * transaction it is the more accurate answer anyway, because the bank's rate
 * includes a markup no reference rate will ever match.
 */
export async function fetchFxRate(
  from: string,
  to: string,
  /**
   * The day (YYYY-MM-DD) the bill was paid, for a rate as of then. Omitted
   * means the latest. A function deployed before `date` existed ignores it and
   * answers with the latest, which the record's own `ts` makes visible.
   */
  date?: string,
): Promise<FxRecord> {
  const day = date ? `&date=${encodeURIComponent(date)}` : '';
  const { data, error } = await backend.functions.invoke(
    // `stale=1`: this build can be offered an older rate when every source is
    // down, because it never applies one without asking (see below).
    `fx-rate?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${day}&stale=1`,
    { method: 'GET' },
  );
  if (error) throw new Error(await readFunctionError(error));
  // A rate from another day (every provider down, or only a latest-only
  // source for a past bill). Thrown, not returned, so it can never land on a
  // bill unasked: the screens that offer "Rate from {date}" with Use and
  // Retry catch it. One that does not say its day is no rate at all.
  const reply = readFxReply(data);
  if (reply.kind === 'invalid') throw new Error(activeStrings().misc.rateFetchFailed);
  if (reply.kind === 'stale') throw new StaleFxRateError(reply.record, reply.day);
  return reply.record;
}

// ────────────────────────────────────── people you owe / who owe you ──

export interface PersonBalanceRow {
  person_key: string;
  profile_id: string | null;
  member_id: string;
  display_name: string;
  avatar_url: string | null;
  is_ghost: boolean;
  currency: string;
  /** Positive: they owe you. Negative: you owe them. Minor units. */
  net: string;
  group_count: number;
  only_group_id: string | null;
  /** Newest expense/settlement touching this person; null if none is visible. */
  last_activity_at: string | null;
  /** True for one of the three demo friends (`@/demo`) — never a real person.
   *  Set by `usePeopleBalances`/`aggregatePeopleBalances`, never by the RPC
   *  this type otherwise mirrors. */
  is_demo?: boolean;
}

/** One group's worth of a single person's balance, for the person-detail screen. */
export interface PersonGroupBalanceRow {
  group_id: string;
  group_name: string | null;
  cover_emoji: string | null;
  currency: string;
  /** Positive: they owe you in this group. Negative: you owe them. Minor units. */
  net: string;
  is_ghost: boolean;
  display_name: string;
}

/**
 * One person, un-collapsed: their balance in each group, so tapping somebody who
 * spans more than one group on the Friends list has somewhere to go. Same
 * identity and same viewer-scoped edges as {@link fetchPeopleBalances}; the
 * server keys on the same `person_key` the list rolls people up under.
 */
export async function fetchPersonGroupBalances(
  personKey: string,
): Promise<PersonGroupBalanceRow[]> {
  const { data, error } = await backend.rpc('waves_person_group_balances', {
    p_person_key: personKey,
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as PersonGroupBalanceRow[];
}

/** One person's identity, with contact filled in only when they allow it. */
export interface PersonProfileRow {
  person_key: string;
  display_name: string;
  avatar_url: string | null;
  is_ghost: boolean;
  is_you: boolean;
  shared_groups: number;
  email: string | null;
  phone: string | null;
  payment_rail: string | null;
  payment_handle: string | null;
  country_code: string | null;
  /** They have an account but have chosen not to show contact to group-mates.
   *  Distinct from "nothing on file", so the screen can say the true one. */
  contact_withheld: boolean;
}

/**
 * Who one person is, across every group you share with them.
 *
 * Separate from `fetchPersonGroupBalances` on purpose: that RPC drops anybody
 * whose balance nets to zero, which is exactly when you most want to look
 * somebody up and find nothing owing. Identity has to survive being square.
 *
 * Returns null when the person is not visible to you — no shared group, or a
 * key that resolves to nobody. The server never distinguishes those two, so
 * neither can this.
 */
export async function fetchPersonProfile(personKey: string): Promise<PersonProfileRow | null> {
  const { data, error } = await backend.rpc('waves_person_profile', {
    p_person_key: personKey,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as PersonProfileRow[];
  return rows[0] ? withoutCoMemberEmail(rows[0]) : null;
}

/** A person found by an exact email address or phone number. */
export interface FoundPerson {
  profile_id: string;
  display_name: string;
  avatar_url: string | null;
  /** You are already in a group together — so the next step is "open", not "add". */
  already_shared: boolean;
}

/**
 * Find one account by an exact email address or phone number.
 *
 * Exact match only, and only for somebody who has left that channel
 * discoverable. Null covers both "no such account" and "they have turned this
 * off", deliberately and identically — a switch that could be detected would be
 * the very oracle it exists to close.
 *
 * The server counts every call, hit or miss, against a daily ceiling. Past it
 * the RPC raises `LOOKUP_RATE_LIMIT`, which callers should show as a plain
 * "try again tomorrow" rather than a number.
 */
export async function findPerson(
  channel: 'email' | 'phone',
  value: string,
): Promise<FoundPerson | null> {
  const { data, error } = await backend.rpc('waves_find_person', {
    p_channel: channel,
    p_value: value,
  });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as FoundPerson[];
  return rows[0] ?? null;
}

/** How this account may be found, and what group-mates may read off it. */
export interface DiscoverySettings {
  discoverableByPhone: boolean;
  discoverableByEmail: boolean;
  /** `nobody` or `groups`. A constrained union, not a free string — the column
   *  has the same check, and the two must not be able to drift apart. */
  contactVisibility: 'nobody' | 'groups';
}

export const DEFAULT_DISCOVERY: DiscoverySettings = {
  discoverableByPhone: true,
  discoverableByEmail: true,
  contactVisibility: 'groups',
};

export async function fetchDiscoverySettings(profileId: string): Promise<DiscoverySettings> {
  const { data, error } = await backend
    .from('profiles')
    .select('discoverable_by_phone, discoverable_by_email, contact_visibility')
    .eq('id', profileId)
    .single();
  if (error) throw new Error(error.message);
  return {
    discoverableByPhone: data?.discoverable_by_phone ?? DEFAULT_DISCOVERY.discoverableByPhone,
    discoverableByEmail: data?.discoverable_by_email ?? DEFAULT_DISCOVERY.discoverableByEmail,
    // Anything the column somehow holds that is not one of the two known values
    // falls back to the stricter reading, never the more open one.
    contactVisibility: data?.contact_visibility === 'nobody' ? 'nobody' : 'groups',
  };
}

export async function saveDiscoverySettings(
  profileId: string,
  next: DiscoverySettings,
): Promise<void> {
  const { error } = await backend
    .from('profiles')
    .update({
      discoverable_by_phone: next.discoverableByPhone,
      discoverable_by_email: next.discoverableByEmail,
      contact_visibility: next.contactVisibility,
    })
    .eq('id', profileId);
  if (error) throw new Error(error.message);
}

/**
 * Fold a set of ghosts into one merged person for this viewer (Friends screen).
 *
 * A direct server RPC — the Friends balances are a server query, not the local
 * mirror, so there is nothing to queue offline. The merge is per-viewer and
 * never rewrites the ledger; see the `waves_merge_ghosts` migration for the
 * safety argument. `memberIds` must be at least two distinct ghosts you share a
 * group with; `name` is the merged person's name. Throws with the RPC's own
 * message so the caller can map it to something a person can read (see
 * `mergeErrorMessage`).
 *
 * `keep` is the phone number and email the merged person keeps, written onto
 * every merged guest's membership: a value keeps it, `''` clears it ("No
 * phone"), and leaving a field out leaves every membership's own value alone —
 * which is also all an older server understands, so it is only sent when set.
 */
export async function mergeGhosts(
  memberIds: string[],
  name: string,
  keep: { readonly phone?: string; readonly email?: string } = {},
): Promise<void> {
  const { error } = await backend.rpc('waves_merge_ghosts', {
    p_member_ids: memberIds,
    p_name: name,
    ...(keep.phone !== undefined ? { p_phone: keep.phone } : {}),
    ...(keep.email !== undefined ? { p_email: keep.email } : {}),
  });
  if (error) throw new Error(error.message);
}

/**
 * Tap somebody who owes you on the shoulder about it (ADR-010).
 *
 * The server does the deciding: it only sends when they genuinely owe you in
 * this group and currency, at most once a day, and never to a ghost. All the
 * client passes is who, where, and in which currency — the amount and the
 * wording are the server's to keep honest. The `NUDGE_RATE_LIMIT` message that
 * comes back on a second nudge the same day is a normal outcome, not a fault,
 * and the screen says so gently rather than in red.
 */
export async function nudgeToSettle(input: {
  groupId: string;
  toMemberId: string;
  currency: string;
}): Promise<void> {
  const { error } = await backend.rpc('waves_nudge_to_settle', {
    p_group_id: input.groupId,
    p_to_member_id: input.toMemberId,
    p_currency: input.currency,
  });
  if (error) throw new Error(error.message);
}

/**
 * When the caller last nudged each person in a group, by member id. Read-only
 * and advisory: it lets the Remind sheet show the one-a-day limit before the
 * tap. `waves_nudge_to_settle` still enforces it.
 */
export async function fetchMyNudgeTimes(groupId: string): Promise<Map<string, string>> {
  if (isDemoGroupId(groupId)) return new Map();
  const { data, error } = await backend.rpc('waves_my_nudge_times', { p_group_id: groupId });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { to_member_id: string; last_nudged_at: string }[];
  return new Map(rows.map((row) => [row.to_member_id, row.last_nudged_at]));
}

// ─────────────────────────────────────────────── where the money went ──

/**
 * One spending total, as both the RPC and its local twin answer it.
 *
 * Re-exported from @waves/core rather than declared again: the twin lives there
 * now (the browser shows the same charts), and two copies of this shape is two
 * things to keep in step with one SQL function.
 */
export type { SpendingRow };

// ────────────────────────────────────────── which builds may still run ──

export interface ReleaseRow {
  platform: string;
  latest_version: string;
  minimum_version: string;
  store_url: string;
  message: string | null;
}

/**
 * The version policy for one store.
 *
 * Readable signed out on purpose: this runs before the sign-in screen, because
 * a client too old to be trusted with the ledger is too old to sign in to it.
 */
export async function fetchReleasePolicy(platform: 'ios' | 'android'): Promise<ReleaseRow | null> {
  const { data, error } = await backend
    .from('app_releases')
    .select('platform, latest_version, minimum_version, store_url, message')
    .eq('platform', platform)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ReleaseRow | null) ?? null;
}

/**
 * Whatever the operator is currently saying — maintenance, an incident, an
 * announcement.
 *
 * Returned raw and `unknown`, not typed into a shape this function asserts. The
 * decision lives in `appState` from @waves/core, which treats every field as
 * suspect precisely because this is a network read from a server that may be
 * the thing having the bad day. A cast here would launder a malformed row into
 * something that looks trustworthy two files later.
 *
 * Signed out included, for the same reason as the release policy above: the
 * person watching a sign-in spin forever is exactly the person who should be
 * told the server is down.
 *
 * No time filter here, deliberately. Every window is applied once, by the pure
 * decider, against the device clock — which is the clock the sentence has to be
 * written in anyway ("maintenance starts in two hours" is a statement about the
 * reader's afternoon). Filtering here as well would mean two clocks deciding
 * the same question and disagreeing on a phone whose time is wrong. The newest
 * twenty is the whole payload: a table that ever holds more than that has a
 * housekeeping problem, not a delivery problem.
 */
export async function fetchAppNotices(): Promise<unknown[]> {
  const { data, error } = await backend
    .from('app_notices')
    .select('id, kind, starts_at, ends_at, visible_from, visible_until, platforms, countries, body')
    .order('visible_from', { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown[];
}

// ───────────────────────────────────────────── the trip plan (timeline) ──

export interface PlanItemRow {
  id: string;
  group_id: string;
  day: string;
  starts_at: string | null;
  title: string;
  note: string | null;
  category: string | null;
  planned_minor: string | null;
  currency: string;
  done_at: string | null;
  expense_id: string | null;
  position: number;
}

// ─────────────────────────────────────────────────────────── trip budgets ──

/**
 * A member's personal trip budget. The read is governed by RLS: a `private`
 * row belonging to somebody else is never returned here, so this list is
 * already what the caller is allowed to see — the client does no filtering of
 * its own, because a client that filtered would be trusted to, and it is not.
 */
export interface MemberBudgetRow {
  id: string;
  group_id: string;
  member_id: string;
  amount_minor: string;
  currency: string;
  visibility: 'private' | 'group';
}

/** The overall trip budget, read straight off the group. NULL amount is unset. */
export interface GroupBudget {
  amountMinor: bigint | null;
  currency: string | null;
}

// ──────────────────────────────── splitting one bill from several phones ──

export interface ItemClaimRow {
  item_index: number;
  member_id: string;
  revision: number;
}

/**
 * Who has claimed what on a scanned bill, right now.
 *
 * Released claims are left out: a tombstone is evidence that somebody let a
 * line go, which is not the same as never having taken it, and the CRDT needs
 * the difference even though the screen does not.
 */
export async function fetchItemClaims(receiptId: string): Promise<ItemClaimRow[]> {
  const { data, error } = await backend.rpc('waves_item_claims', { p_receipt_id: receiptId });
  if (error) throw new Error(error.message);
  return (data ?? []) as ItemClaimRow[];
}

/**
 * Claim or release one line.
 *
 * `forMemberId` is left out for your own lines — the server resolves who you
 * are and will not take it as an argument. It is only ever sent for a ghost
 * member, who has no phone to tap with and no other way onto the bill.
 */
export async function setItemClaim(input: {
  receiptId: string;
  itemIndex: number;
  claimed: boolean;
  forMemberId?: string | null;
}): Promise<void> {
  const { error } = await backend.rpc('waves_set_item_claim', {
    p_receipt_id: input.receiptId,
    p_item_index: input.itemIndex,
    p_claimed: input.claimed,
    p_for_member_id: input.forMemberId ?? null,
  });
  if (error) throw new Error(error.message);
}

export interface OpenReceiptRow {
  id: string;
  created_at: string;
  parsed: ParsedReceipt | null;
  claimed: number;
  items: number;
}

/**
 * The bills shared for splitting by item that are not an expense yet.
 * `includeUnshared` adds scans nobody shared, which are not for showing to the group.
 */
export async function fetchOpenReceipts(
  groupId: string,
  includeUnshared = false,
): Promise<OpenReceiptRow[]> {
  if (isDemoGroupId(groupId)) return [];
  const { data, error } = await backend.rpc('waves_open_receipts', {
    p_group_id: groupId,
    ...(includeUnshared ? { p_include_unshared: true } : {}),
  });
  if (error) throw new Error(error.message);
  return (data ?? []) as OpenReceiptRow[];
}

/** One scanned bill, for the person who did not scan it. */
export async function fetchReceipt(
  receiptId: string,
): Promise<{ id: string; group_id: string; parsed: ParsedReceipt | null } | null> {
  const { data, error } = await backend
    .from('receipts')
    .select('id, group_id, parsed')
    .eq('id', receiptId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data ?? null) as { id: string; group_id: string; parsed: ParsedReceipt | null } | null;
}

/**
 * Hand the corrected lines to everybody else and open the bill for claiming.
 *
 * Refused once anybody has claimed, because a claim is stored against a line's
 * index — renumbering afterwards would move somebody else's dinner.
 */
export async function publishReceiptItems(
  receiptId: string,
  items: { label: string; total: number }[],
): Promise<void> {
  const { error } = await backend.rpc('waves_publish_receipt_items', {
    p_receipt_id: receiptId,
    p_items: items,
  });
  if (error) throw new Error(error.message);
}

// ────────────────────────────────────────────────── promotions ──

/**
 * What `waves_redeem_promo` answers with.
 *
 * Every wrong code comes back as a verdict rather than an exception, because
 * each one is a different sentence to say to somebody — expired is not the same
 * as already used, and neither is a crash. The only thing that raises is being
 * signed out, which is a bug in the caller.
 */
export type PromoOutcome =
  | { ok: true; tier: string; days: number; until: string }
  | { ok: false; reason: 'UNKNOWN_CODE' | 'EXPIRED' | 'EXHAUSTED' | 'ALREADY_REDEEMED' };

/**
 * Redeem a promotion code.
 *
 * The grant itself is written by the function, not from here: `subscriptions`
 * is not writable by a client, and a paywall a client can insert its own row
 * into is a paywall with a door in the back.
 */
export async function redeemPromoCode(code: string): Promise<PromoOutcome> {
  const { data, error } = await backend.rpc('waves_redeem_promo', { p_code: code });
  if (error) throw new Error(error.message);
  return data as PromoOutcome;
}

// ────────────────────────────────────── referrals ──

/**
 * The person's own invite code and progress. The code is created on first call.
 * Null when the server answers with something this build does not understand
 * (a guest account, or a newer shape), so the screen shows its retry state
 * rather than a half-filled card.
 */
export async function fetchMyReferral(): Promise<MyReferral | null> {
  const { data, error } = await backend.rpc('waves_my_referral');
  if (error) throw new Error(error.message);
  return parseMyReferral(data);
}

/**
 * Claim a friend's code. The server decides everything (self-referral, one per
 * person, a new account only, and later whether any days are earned), and a
 * refusal is an ordinary answer, not an exception.
 */
export async function claimReferral(code: string): Promise<ClaimOutcome> {
  const { data, error } = await backend.rpc('waves_claim_referral', { p_code: code });
  if (error) throw new Error(error.message);
  return parseClaimOutcome(data);
}

// ────────────────────────────────────── feedback, and leaving ──

/** A star rating is one of five whole values, or null when none was given. */
export type FeedbackRating = 1 | 2 | 3 | 4 | 5;

export async function submitFeedback(input: {
  message: string;
  kind: 'general' | 'bug' | 'idea';
  /** 1–5 where the person offered one; null when they wrote without rating. */
  rating: FeedbackRating | null;
  appVersion: string | null;
  platform: string;
  /**
   * What the message is about, from the card grid. The server filters this
   * against its own list, so a slug this build knows and the deployment does
   * not costs the topic, never the message.
   */
  topics: readonly string[];
}): Promise<void> {
  const { error } = await backend.rpc('waves_submit_feedback', {
    p_message: input.message,
    p_kind: input.kind,
    p_rating: input.rating,
    p_app_version: input.appVersion,
    p_platform: input.platform,
    p_topics: [...input.topics],
  });
  if (error) throw new Error(error.message);
}

export interface ErasurePreview {
  groups_count: number;
  expenses_authored: number;
  settlements_involved: number;
  outstanding_currencies: string[];
}

/** What erasure would leave behind, so the screen can say so before the button. */
export async function erasurePreview(): Promise<ErasurePreview | null> {
  const { data, error } = await backend.rpc('waves_my_erasure_preview');
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as ErasurePreview[];
  return rows[0] ?? null;
}

/**
 * Erase the person, keep the ledger.
 *
 * Goes through the `account-delete` edge function rather than the RPC directly,
 * because the two halves of erasure need two different keys. The function runs
 * `waves_delete_my_account` as the caller — every membership becomes an unnamed
 * ghost, the profile and everything personal hanging off it is deleted — and
 * then removes the auth identity with the service key, which no client holds.
 * The RPC alone left an account that could still sign in to nothing; this does
 * not. The caller still signs out afterwards, and only after the data is gone.
 */
export async function deleteMyAccount(
  reason: string | null,
): Promise<{ memberships_anonymised?: number }> {
  const { data, error } = await backend.functions.invoke('account-delete', {
    body: { reason },
  });
  if (error) throw new Error(await readFunctionError(error));
  return (data ?? {}) as { memberships_anonymised?: number };
}

/** The company id from a LAST_OWNER_COMPANY refusal, or null for any other error. */
export function lastOwnerCompany(caught: unknown): string | null {
  const message =
    typeof (caught as { message?: unknown } | null)?.message === 'string'
      ? (caught as { message: string }).message
      : '';
  return /LAST_OWNER_COMPANY:\s*([0-9a-f-]{36})/i.exec(message)?.[1] ?? null;
}

// ─────────────────────────────────────────────────────────────── devices ──

/**
 * Register (or refresh) this phone and learn where the account stands against
 * its device cap. The counting and the tier are the database's to decide — this
 * only reports the answer back up (`overLimit` drives the gate).
 */
export async function registerDevice(identity: DeviceIdentity): Promise<DeviceLimitStatus> {
  const { data, error } = await authedRpc('waves_register_device', {
    p_device_id: identity.deviceId,
    p_label: identity.label,
    p_platform: identity.platform,
    p_app_version: identity.appVersion,
  });
  if (error) throw new Error(error.message);
  return data as DeviceLimitStatus;
}

/** The caller's devices seen in the last three months, newest first. */
export async function fetchDevices(): Promise<DeviceSession[]> {
  const { data, error } = await backend.rpc('waves_list_devices');
  if (error) throw new Error(error.message);
  return (data ?? []) as DeviceSession[];
}

/**
 * Mark every other device revoked in the table. The caller pairs this with
 * `backend.auth.signOut({ scope: 'others' })`, which tears down the actual
 * sessions; doing both keeps the devices list honest about what just happened.
 */
export async function signOutOtherDevices(currentDeviceId: string, erase = false): Promise<number> {
  const { data, error } = await backend.rpc('waves_sign_out_other_devices', {
    p_device_id: currentDeviceId,
    p_erase: erase,
  });
  if (error) throw new Error(error.message);
  return (data ?? 0) as number;
}

/**
 * The country codes an operator has switched off (`country_settings`, a
 * denylist set from the admin console). Anon-readable on purpose, so the
 * phone-entry picker can filter its list before there is ever a session.
 *
 * A missing table or any failure yields an empty list — the picker then offers
 * every market the app stocks, which is exactly the denylist's own default, so
 * a first-run project or an offline phone is never locked out of phone sign-in.
 */
export async function disabledCountries(): Promise<string[]> {
  const { data, error } = await backend
    .from('country_settings')
    .select('code')
    .eq('enabled', false);
  if (error) return [];
  return (data ?? []).map((row) => (row as { code: string }).code);
}

export async function resplitDeparted(
  groupId: string,
  memberId: string,
  items: ResplitItem[],
  clientMutationId: string,
): Promise<ResplitResult> {
  return unwrap(
    await backend.rpc('waves_resplit_departed', {
      p_group_id: groupId,
      p_member_id: memberId,
      p_items: items,
      p_client_mutation_id: clientMutationId,
    }),
  );
}

export async function undoResplit(batchId: string): Promise<UndoResplitResult> {
  return unwrap(await backend.rpc('waves_undo_resplit', { p_batch_id: batchId }));
}

/** JSON-safe arguments for one version in a departed-member re-split. */
export interface ResplitItem {
  expense_id: string;
  base_version_no: number;
  split_type: 'equal' | 'exact' | 'percent' | 'shares';
  split_params: Record<string, unknown>;
  shares: { member_id: string; amount_minor: string }[];
}
export interface ResplitResult {
  batchId: string;
  count: number;
  amount: string;
  replayed: boolean;
}
export interface UndoResplitResult {
  restored: number;
  skipped: number;
}

export async function setCompanyEmploymentType(
  groupId: string,
  input: { memberId: string; employmentType: string | null },
): Promise<void> {
  const { error } = await backend.rpc('waves_company_employment_type_set', {
    p_group_id: groupId,
    p_member_id: input.memberId,
    p_type: input.employmentType,
  });
  if (error) throw new Error(error.message);
}

export async function setCompanyEmployment(
  groupId: string,
  input: {
    memberId: string;
    employed: boolean;
    endedOn?: string | null;
    note?: string | null;
    clearEmployeeId?: boolean;
    newEmployeeId?: string;
    reason?: string | null;
  },
): Promise<void> {
  const { error } = await backend.rpc('waves_company_employment_set', {
    p_group_id: groupId,
    p_member_id: input.memberId,
    p_employed: input.employed,
    p_ended_on: input.endedOn ?? null,
    p_note: input.note?.trim().slice(0, 200) || null,
    p_clear_employee_id: input.clearEmployeeId ?? false,
    p_new_employee_id: input.newEmployeeId?.trim() || null,
    p_reason: input.reason ?? null,
  });
  if (error) throw new Error(error.message);
}
