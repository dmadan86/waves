/**
 * What a personal-ledger backup actually *is*, and how a restore folds one back
 * in. Pure — no keystore, no network, no React — so every decision in here is
 * unit-testable, and the parts that are not pure (the key, the upload) have
 * nothing left in them worth arguing about.
 *
 * The backed-up thing is the raw `personal_records` rows for the signed-in
 * owner, exactly as the mirror materialises them (server rows plus the offline
 * queue replayed on top, per ADR-005). Not the decoded `PersonalTxn`/`Loan`
 * shapes the screens use: those are one lossy interpretation of the blob, and a
 * backup that only understands today's fields cannot restore tomorrow's. The
 * `data` blob is opaque here for the same reason it is opaque to the server.
 *
 * A restore is deliberately additive. Every record carries a client-chosen id
 * that is already the idempotency key for `personal.upsert`, so a record the
 * device already has is skipped and a record it is missing is re-queued — no
 * merge, no field-level resolution, no clobbering something newer with an older
 * copy. That makes the two cases people actually hit correct: a fresh install
 * (nothing local, everything comes back) and a partial loss (only the missing
 * rows return). It also means a restore can be run twice with no second effect.
 *
 * Tombstones ride along but are never re-applied. A backup that could delete
 * records on restore is a backup that can lose data, and the whole point of the
 * file is that it cannot.
 */

import { parseIndex, type DocIndex } from '../propertyDocsPure';
import {
  checkBody,
  sanitizeCaptures,
  sanitizeTags,
  stampV2,
  type BackupCapture,
  type BackupTag,
  type BodyCounts,
  type ExtraPlan,
  planExtras,
} from './bodyV2';
import { BackupTier } from './tier';

/** Marks a file as ours before anything is decrypted. */
export const BACKUP_FORMAT = 'waves.personal.backup';
/**
 * The envelope version. Bumped only when the *outer* shape changes — and note
 * that "adding a field" is not that. The version is inside the AEAD's
 * associated data (see `backupAad`), so bumping it makes every backup taken
 * under the old number fail to open. The `tier` field below was added without
 * touching this, precisely so the files the first build wrote stay readable.
 */
export const BACKUP_VERSION = 1;
/** The AEAD the body is sealed with — see `recoveryKey.ts`. */
export const BACKUP_ALG = 'xchacha20poly1305';

/** One personal-finance record, as stored. `data` is opaque on purpose. */
export interface BackupRecord {
  readonly id: string;
  readonly kind: string;
  readonly data: Record<string, unknown>;
  readonly createdAt: string;
  readonly deletedAt: string | null;
}

/**
 * One couple group's shared rentals, as this phone holds them. `records` is the
 * merge state (hlcs and tombstones) as `e2ee.encodeJson` text, so bigints survive.
 */
export interface BackupCouple {
  readonly groupId: string;
  readonly name: string;
  readonly records: string;
  /** True when the source phone had already left this group. Older payloads omit it. */
  readonly former?: boolean;
}

/**
 * One phone-only file that rides along: a Personal receipt photo, or a document
 * kept against a rental, vehicle or child. `path` is relative to the app's
 * document folder, so a restore drops it back exactly where the app looks.
 */
export interface BackupFileRef {
  readonly kind: 'photo' | 'propertyDoc';
  readonly path: string;
  /** sha256 of the plain bytes, hex. Also the name of its encrypted blob. */
  readonly hash: string;
  readonly size: number;
}

/** The part that is encrypted: everything that says anything about anybody. */
export interface BackupBody {
  readonly ownerId: string;
  readonly createdAt: string;
  readonly records: readonly BackupRecord[];
  /** Optional, so older backups stay readable and no version bump is needed. */
  readonly couple?: readonly BackupCouple[];
  /** Optional like `couple`: older backups carry none and stay readable. */
  readonly files?: readonly BackupFileRef[];
  /** The documents index (name, slot, date per file) that `files` entries under property-docs belong to. */
  readonly docIndex?: DocIndex;
  /** Body version 2 only: open captures and category tags. Absent in older bodies. */
  readonly captures?: readonly BackupCapture[];
  readonly tags?: readonly BackupTag[];
  /** 1 or absent: a legacy body. 2: carries `counts` and `digest`, checked on open. */
  readonly bodyVersion?: number;
  readonly counts?: BodyCounts;
  readonly digest?: string;
  /** Top-level fields this build does not know, kept so a re-seal does not drop them. */
  readonly ext?: Record<string, unknown>;
}

/**
 * The part Google can read. Deliberately almost nothing: enough to recognise
 * the file and pick the right opener, and not one field more. The record count
 * and the dates of somebody's spending live inside the sealed body — "how many
 * transactions does this person have" is not a question a backup should answer
 * to whoever holds the drive.
 */
export interface BackupFile {
  readonly format: typeof BACKUP_FORMAT;
  readonly version: number;
  readonly alg: string;
  /** When the backup was taken. Drive knows the file's mtime anyway. */
  readonly createdAt: string;
  /** The sealed body, in the `v1:`-tagged form `rowCipher.seal` produces. */
  readonly sealed: string;
  /**
   * Which tier sealed this file — and so whether a key sits beside it in the
   * appDataFolder or only in somebody's notebook.
   *
   * Optional, and **absent means Extra protection**. Every file the first build
   * wrote was sealed with a device-only key and carries no tier, so reading the
   * absence that way is not a default, it is the truth about those files. See
   * `tier.ts` for why this could not be a version bump.
   *
   * In the clear, like the format name, because a restore has to decide whether
   * to go looking for a key or ask for one *before* it can decrypt anything.
   * What it discloses to whoever reads the folder — that a key is or is not
   * beside the blob — the presence of the key file discloses anyway.
   */
  readonly tier?: BackupTier;
}

/** A file that is not ours, or is from a future version we cannot read. */
export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

/** The wrong key, a corrupted file, or a file belonging to another account. */
export class BackupOpenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupOpenError';
  }
}

/** The body opens but its own checks (version, counts, digest) refuse it: a file to keep, not to replace. */
export class BackupBodyRefusedError extends BackupOpenError {}

/**
 * The associated data the body is sealed against: the format, the version and
 * the owner. It is authenticated, not encrypted, so it costs nothing to carry —
 * and it means a sealed body lifted out of one account's file and dropped into
 * another's fails to open rather than silently restoring one person's ledger
 * into someone else's.
 */
export function backupAad(ownerId: string): string {
  return `${BACKUP_FORMAT}:v${BACKUP_VERSION}:${ownerId}`;
}

/** The rows to back up, narrowed to what the envelope keeps. */
export interface SourceRecord {
  readonly id: string;
  readonly record_kind: string;
  readonly data: Record<string, unknown>;
  readonly created_at: string;
  readonly deleted_at: string | null;
}

/** Build the body for `ownerId` from the mirror's rows, in a stable order. */
export function buildBody(
  ownerId: string,
  records: readonly SourceRecord[],
  now: Date,
  couple: readonly BackupCouple[] = [],
  files: readonly BackupFileRef[] = [],
  docIndex: DocIndex = {},
  extras?: { readonly captures: readonly BackupCapture[]; readonly tags: readonly BackupTag[] },
): BackupBody {
  return {
    ...(extras
      ? {
          captures: [...extras.captures].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
          tags: [...extras.tags].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
        }
      : {}),
    ownerId,
    createdAt: now.toISOString(),
    ...(couple.length > 0 ? { couple } : {}),
    ...(files.length > 0
      ? {
          files: [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
          docIndex,
        }
      : {}),
    // Sorted by id so two backups of an unchanged ledger produce byte-identical
    // bodies. Not an optimisation the uploader uses today, but it makes the
    // file diffable and the tests independent of mirror ordering.
    records: [...records]
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      .map((row) => ({
        id: row.id,
        kind: row.record_kind,
        data: row.data,
        createdAt: row.created_at,
        deletedAt: row.deleted_at,
      })),
  };
}

/**
 * The plain text that gets sealed. Version 2 (counts, digest, captures, tags) is
 * written only when asked for or when the body already is version 2, so a body
 * is never downgraded and the flag-off output is the legacy JSON, unchanged.
 */
export function serializeBody(body: BackupBody, v2: boolean): string {
  const { ext, counts: _c, digest: _d, bodyVersion, ...rest } = body;
  if (!v2 && bodyVersion !== 2) return JSON.stringify({ ...ext, ...rest });
  return JSON.stringify(stampV2({ ...ext, ...rest }));
}

/** Wrap a sealed body in the envelope that goes to the cloud. */
export function buildFile(sealed: string, createdAt: string, tier: BackupTier): BackupFile {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    alg: BACKUP_ALG,
    createdAt,
    sealed,
    tier,
  };
}

/**
 * Which tier a found file belongs to. The one place the "absent means Extra"
 * rule is applied, so no caller has to remember it — and so a file written by a
 * build older than tiers reads as exactly what it is.
 */
export function fileTier(file: BackupFile): BackupTier {
  return file.tier ?? BackupTier.Extra;
}

/** Read an envelope back, or say which way it is wrong. */
export function parseFile(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupFormatError('backup file is not JSON');
  }
  const file = raw as Partial<BackupFile>;
  if (file?.format !== BACKUP_FORMAT) throw new BackupFormatError('not a Waves backup');
  // A newer app may write a version this build cannot read. Refusing is the
  // honest answer; guessing at an unknown shape is how a restore loses rows.
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) {
    throw new BackupFormatError(`backup version ${String(file.version)} is newer than this app`);
  }
  if (file.alg !== BACKUP_ALG) throw new BackupFormatError(`unknown algorithm ${String(file.alg)}`);
  if (typeof file.sealed !== 'string' || file.sealed.length === 0) {
    throw new BackupFormatError('backup file has no body');
  }
  return {
    format: BACKUP_FORMAT,
    version: file.version,
    alg: file.alg,
    createdAt: typeof file.createdAt === 'string' ? file.createdAt : '',
    sealed: file.sealed,
    // A tier this build does not recognise is dropped rather than carried, so
    // it falls through to `fileTier`'s "absent means Extra". That is the safe
    // way to be wrong: it asks for a key that may not be needed, rather than
    // promising an automatic restore that cannot happen.
    ...(file.tier === BackupTier.Standard || file.tier === BackupTier.Extra
      ? { tier: file.tier }
      : {}),
  };
}

/**
 * Read an opened (decrypted) body. Defensive in the same spirit as the record
 * decoders in core: a row missing its id or kind is dropped rather than allowed
 * to become an upsert with an empty key.
 */
export function parseBody(plain: string, expectOwnerId: string): BackupBody {
  let raw: unknown;
  try {
    raw = JSON.parse(plain);
  } catch {
    throw new BackupOpenError('backup body is not JSON');
  }
  const body = raw as Partial<BackupBody>;
  if (typeof body?.ownerId !== 'string' || body.ownerId.length === 0) {
    throw new BackupOpenError('backup body has no owner');
  }
  // The AEAD already binds the body to the owner, so this can only fail on a
  // file we sealed ourselves — but a mismatch here would restore one account's
  // records under another's id, so it is checked rather than assumed.
  if (body.ownerId !== expectOwnerId) {
    throw new BackupOpenError('backup belongs to a different account');
  }
  const records = Array.isArray(body.records) ? body.records : [];
  const couple = (Array.isArray(body.couple) ? body.couple : []).filter(
    (c): c is BackupCouple =>
      typeof c?.groupId === 'string' && typeof c.name === 'string' && typeof c.records === 'string',
  );
  const files = (Array.isArray(body.files) ? body.files : []).filter((f): f is BackupFileRef =>
    isFileRef(f, expectOwnerId),
  );
  const captures = sanitizeCaptures((raw as { captures?: unknown }).captures);
  const tags = sanitizeTags((raw as { tags?: unknown }).tags);
  const kept = records.filter(isRecord);
  const checked = checkBody(raw, { records: kept, captures, tags, couple, files });
  if (!checked.ok) throw new BackupBodyRefusedError(`backup body refused: ${checked.reason}`);
  const v2 = (raw as { bodyVersion?: unknown }).bodyVersion === 2;
  return {
    ownerId: body.ownerId,
    createdAt: typeof body.createdAt === 'string' ? body.createdAt : '',
    ...(v2 ? { bodyVersion: 2, captures, tags } : {}),
    ...(Object.keys(checked.ext).length > 0 ? { ext: checked.ext } : {}),
    ...(couple.length > 0 ? { couple } : {}),
    ...(files.length > 0
      ? { files, docIndex: parseIndex(JSON.stringify(body.docIndex ?? {})) }
      : {}),
    records: kept,
  };
}

function isRecord(record: BackupRecord): boolean {
  return (
    typeof record?.id === 'string' &&
    record.id.length > 0 &&
    typeof record.kind === 'string' &&
    record.kind.length > 0 &&
    typeof record.data === 'object' &&
    record.data !== null
  );
}

/**
 * A file entry is only believed when its path stays inside the two folders we
 * write to (this owner's photos, or a property's documents) and its hash is a
 * real sha256: a restore must never be steered outside them by a crafted body.
 */
function isFileRef(f: unknown, ownerId: string): boolean {
  const ref = f as Partial<BackupFileRef> | null;
  if (typeof ref?.path !== 'string' || typeof ref.hash !== 'string') return false;
  if (!/^[0-9a-f]{64}$/.test(ref.hash) || typeof ref.size !== 'number') return false;
  const photo = ref.kind === 'photo' && ref.path.startsWith(`personal-photos/${ownerId}/`);
  const doc = ref.kind === 'propertyDoc' && ref.path.startsWith('property-docs/');
  return (photo || doc) && /^[A-Za-z0-9._/-]+$/.test(ref.path) && !ref.path.includes('..');
}

export interface RestorePlan {
  /** The records to re-queue as upserts, in the order they should be sent. */
  readonly restore: readonly BackupRecord[];
  /** How many were already on this device — reported, not acted on. */
  readonly alreadyHere: number;
  /** How many were tombstones in the backup and deliberately left alone. */
  readonly deleted: number;
  /** Captures and tags to bring back (body version 2); empty for older bodies. */
  readonly extras: ExtraPlan;
}

/**
 * Decide what a restore should actually write. `localIds` is every personal
 * record id the device already knows about, deleted ones included: a record
 * this device has already deleted must not come back, or "restore" would undo
 * a deletion the person made on purpose.
 */
export function planRestore(
  localIds: ReadonlySet<string>,
  body: Pick<BackupBody, 'records' | 'captures' | 'tags'>,
  localCaptureIds: ReadonlySet<string> = new Set(),
  localTagIds: ReadonlySet<string> = new Set(),
): RestorePlan {
  const restore: BackupRecord[] = [];
  let alreadyHere = 0;
  let deleted = 0;
  for (const record of body.records) {
    if (record.deletedAt !== null && record.deletedAt !== undefined) {
      deleted += 1;
      continue;
    }
    if (localIds.has(record.id)) {
      alreadyHere += 1;
      continue;
    }
    restore.push(record);
  }
  return { restore, alreadyHere, deleted, extras: planExtras(localCaptureIds, localTagIds, body) };
}
