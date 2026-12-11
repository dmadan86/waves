/**
 * Receipt photos on Personal ("Me") entries live ONLY on the phone that took them.
 *
 * The decisions, free of the file system, React and the network, so a test holds them:
 *
 * - what the entry keeps: `local:<id>.<ext>` for a photo on this phone, or (older entries) a
 *   server key `personal/<owner>/<file>.jpg` in the private `receipts` bucket;
 * - what a phone can show for a ref: its own file, "on another phone", or nothing;
 * - the one-time move of the server photos onto the phone: which entries to take, and what to
 *   do with each one afterwards. The server copy goes only once the entry points at a local
 *   copy that has been checked, so no step ever leaves an entry with nothing.
 */

const LOCAL_REF = /^local:([A-Za-z0-9-]{8,64})\.(jpg|png|webp)$/;

/** A ref to a photo kept on a phone (not necessarily this one). */
export function isLocalReceiptRef(ref: string | null | undefined): boolean {
  return typeof ref === 'string' && LOCAL_REF.test(ref);
}

export function extForMime(mime: string | null | undefined): 'jpg' | 'png' | 'webp' {
  return mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
}

/** The ref an entry keeps for a photo saved on this phone. */
export function localReceiptRef(id: string, mime?: string | null): string {
  const ref = `local:${id}.${extForMime(mime)}`;
  if (!isLocalReceiptRef(ref)) throw new Error('bad photo id');
  return ref;
}

/** The image type of a local ref, from its extension. */
export function mimeForLocalRef(ref: string): 'image/jpeg' | 'image/png' | 'image/webp' {
  return ref.endsWith('.png') ? 'image/png' : ref.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
}

/** The file name a local ref is stored under, or null for anything else (never a path). */
export function localPhotoFileName(ref: string | null | undefined): string | null {
  const m = typeof ref === 'string' ? LOCAL_REF.exec(ref) : null;
  return m ? `${m[1]}.${m[2]}` : null;
}

/** True only for a server key under this owner's own prefix, so a crafted blob can never aim a delete elsewhere. */
export function isOwnReceiptKey(
  ownerId: string | null | undefined,
  key: string | null | undefined,
): boolean {
  if (!ownerId || !key) return false;
  const parts = key.split('/');
  return (
    parts.length === 3 && parts[0] === 'personal' && parts[1] === ownerId && parts[2]!.length > 0
  );
}

/**
 * What a phone shows for an entry's photo.
 * `local`: the file is here. `elsewhere`: a local ref whose file is on another phone.
 * `server`: an older entry whose photo has not moved yet. `none`: nothing usable.
 */
export type ReceiptView = 'local' | 'elsewhere' | 'server' | 'none';

export function receiptView(
  ownerId: string | null | undefined,
  ref: string | null | undefined,
  localFileExists: boolean,
): ReceiptView {
  if (isLocalReceiptRef(ref)) return localFileExists ? 'local' : 'elsewhere';
  if (isOwnReceiptKey(ownerId, ref)) return 'server';
  return 'none';
}

/** JPEG, PNG or WebP by their first bytes: a saved error page is not a photo. */
export function looksLikeImage(bytes: Uint8Array): boolean {
  const b = bytes;
  if (b.length < 12) return false;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return true;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return true;
  return (
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 && // RIFF
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50 // WEBP
  );
}

// ---------------------------------------------------------------------------
// Moving the server photos onto the phone
// ---------------------------------------------------------------------------

/** The slice of a personal row the move reads. */
export interface PhotoRecord {
  readonly id: string;
  readonly record_kind: string;
  readonly deleted_at: string | null;
  readonly data: Record<string, unknown>;
}

export interface PhotoCandidate {
  readonly recordId: string;
  readonly serverKey: string;
}

/**
 * A photo copied onto this phone whose server copy has not gone yet. Kept on the phone until the
 * entry is seen pointing at `localRef` (then the server copy goes) or the move is given up.
 */
export interface PendingPhotoMove {
  readonly ownerId: string;
  readonly recordId: string;
  readonly serverKey: string;
  readonly localRef: string;
  /** The queued entry update. */
  readonly cmid: string;
  /** When it was queued (ms since epoch). */
  readonly at: number;
}

/** After this long with the entry still on its server key, the move is given up (and tried afresh). */
export const PENDING_GIVE_UP_MS = 7 * 24 * 60 * 60_000;

const receiptOf = (r: PhotoRecord): unknown => r.data?.receiptKey;

/**
 * The entries whose photo still lives on the server: live txns holding one of this owner's own
 * server keys. Skips entries already being moved, and `skipIds` (entries with a "Move to family"
 * in flight, which still reads the server copy).
 */
export function planPhotoMigration(
  ownerId: string,
  records: readonly PhotoRecord[],
  pending: readonly PendingPhotoMove[],
  skipIds: ReadonlySet<string> = new Set(),
): PhotoCandidate[] {
  const busy = new Set(pending.filter((p) => p.ownerId === ownerId).map((p) => p.recordId));
  const out: PhotoCandidate[] = [];
  for (const r of records) {
    if (r.deleted_at !== null || r.record_kind !== 'txn') continue;
    if (busy.has(r.id) || skipIds.has(r.id)) continue;
    const key = receiptOf(r);
    if (typeof key === 'string' && isOwnReceiptKey(ownerId, key)) {
      out.push({ recordId: r.id, serverKey: key });
    }
  }
  return out;
}

/**
 * Still the same photo just before the entry is rewritten: the entry is live and still holds the
 * server key we copied. Anything else (edited, removed, deleted meanwhile) and the copy is dropped.
 */
export function stillOnServerKey(
  record: PhotoRecord | undefined,
  serverKey: string,
): record is PhotoRecord {
  return (
    !!record &&
    record.deleted_at === null &&
    record.record_kind === 'txn' &&
    receiptOf(record) === serverKey
  );
}

/** The entry's blob with only the photo ref changed: every other field, known or not, rides through. */
export function withLocalRef(
  data: Record<string, unknown>,
  localRef: string,
): Record<string, unknown> {
  return { ...data, receiptKey: localRef };
}

/**
 * What to do with a pending move now.
 *
 * - `wait`: the update is still queued, the entry has not caught up yet, or the update was
 *   refused but the entry still shows it (so its local copy must stay).
 * - `commit`: the update landed and the entry points at our local copy: delete the server copy,
 *   keep the local one.
 * - `orphaned`: the entry is deleted or points at some other photo: nothing refers to either
 *   copy any more, so both go.
 * - `rollback`: the update was refused, or never showed up within `PENDING_GIVE_UP_MS`, and the
 *   entry points at the server copy: keep that, drop the local one; a later pass tries again.
 *
 * Nothing here ever deletes the copy the entry currently points at.
 */
export type PendingPhotoStep = 'wait' | 'commit' | 'orphaned' | 'rollback';

export function pendingPhotoStep(
  move: PendingPhotoMove,
  queue: readonly { clientMutationId: string; rejection?: unknown }[],
  record: PhotoRecord | undefined,
  now: number,
  /** Mutations the server refused (out of the queue, waiting for a person). */
  rejectedIds: ReadonlySet<string> = new Set(),
): PendingPhotoStep {
  if (queue.some((q) => q.clientMutationId === move.cmid)) return 'wait';
  const refused = rejectedIds.has(move.cmid);
  const stale = now - move.at > PENDING_GIVE_UP_MS;
  if (!record) return stale ? 'rollback' : 'wait';
  if (record.deleted_at !== null) return 'orphaned';
  const ref = receiptOf(record);
  // A refused update may still show here; while it does, its local copy is what the entry shows.
  if (ref === move.localRef) return refused ? 'wait' : 'commit';
  if (ref === move.serverKey) return refused || stale ? 'rollback' : 'wait';
  return 'orphaned';
}

/** The move is finished for this owner: nothing left on the server and nothing in flight. */
export function migrationDone(
  ownerId: string,
  candidates: readonly PhotoCandidate[],
  pending: readonly PendingPhotoMove[],
): boolean {
  return candidates.length === 0 && !pending.some((p) => p.ownerId === ownerId);
}

/** Pending moves read back from storage, keeping only well-formed ones. */
export function parsePendingMoves(raw: string | null): PendingPhotoMove[] {
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (p): p is PendingPhotoMove =>
        typeof p?.ownerId === 'string' &&
        typeof p.recordId === 'string' &&
        typeof p.serverKey === 'string' &&
        typeof p.localRef === 'string' &&
        isLocalReceiptRef(p.localRef) &&
        typeof p.cmid === 'string' &&
        typeof p.at === 'number',
    );
  } catch {
    return [];
  }
}
