/**
 * The phone-only files (receipt photos, rental / vehicle / child documents) in
 * a backup. They ride beside the sealed body as one encrypted blob each, named
 * by the hash of their bytes, so a file that has not changed is never sent
 * twice and two copies of one photo cost one blob.
 *
 * Everything here is decisions plus the sealing; the provider calls and the
 * ordering (blobs first, then the body, then the sweep) live in `engine.ts`,
 * and the disk lives behind `LocalFilesPort` so all of this runs in a test.
 */

import { sha256 } from '@noble/hashes/sha2.js';

import { base64ToBytes, bytesToBase64 } from '@/sync/rowCipher';

import type { CloudFile } from '../cloud/types';
import type { DocIndex, LocalDoc } from '../propertyDocsPure';
import { BACKUP_FORMAT, type BackupFileRef } from './payload';
import { backupNonce, bytesToHex, openBackup, sealBackup } from './recoveryKey';

/** Every file blob starts with this, so the sweep can never touch the backup or the key file. */
export const BLOB_PREFIX = 'f_';
/**
 * Per-file cap. A blob is held in memory as base64 text, sealed, and sent as one
 * request body, so a very large PDF is skipped (and counted) rather than risking
 * the whole backup running out of memory.
 */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;

/** What a file looks like on this phone, before it is hashed. */
export interface LocalFileInfo {
  readonly kind: BackupFileRef['kind'];
  /** Relative to the app's document folder. */
  readonly path: string;
  readonly size: number;
}

/** The disk, as the backup sees it. The real one is `localFiles.ts`. */
export interface LocalFilesPort {
  list(ownerId: string): Promise<LocalFileInfo[]>;
  read(path: string): Promise<Uint8Array>;
  exists(path: string): boolean;
  /** Write the file (creating folders). Callers have already checked it is absent. */
  write(path: string, bytes: Uint8Array): Promise<void>;
  readDocIndex(): Promise<DocIndex>;
  writeDocIndex(index: DocIndex): Promise<void>;
}

/**
 * A blob is named by its content hash *under the backup key*: the same bytes
 * keep the same name run after run (so nothing is uploaded twice), and a new key
 * (Extra protection) gives every blob a new name, so a blob sealed under an old
 * key is never mistaken for one we can still open.
 */
export const blobName = (key: Uint8Array, hash: string): string =>
  BLOB_PREFIX + bytesToHex(sha256(new Uint8Array([...key, ...new TextEncoder().encode(hash)])));
export const hashBytes = (bytes: Uint8Array): string => bytesToHex(sha256(bytes));

/** Bound to the hash and owner, so a blob swapped for another file's fails to open. */
const blobAad = (ownerId: string, hash: string): string =>
  `${BACKUP_FORMAT}.file:${ownerId}:${hash}`;

export function sealFile(
  key: Uint8Array,
  ownerId: string,
  hash: string,
  bytes: Uint8Array,
): string {
  return sealBackup(key, backupNonce(), bytesToBase64(bytes), blobAad(ownerId, hash));
}

/** The plain bytes of a blob, or null when it does not open or does not match its hash. */
export function openFile(
  key: Uint8Array,
  ownerId: string,
  ref: Pick<BackupFileRef, 'hash' | 'size'>,
  sealed: string,
): Uint8Array | null {
  try {
    const bytes = base64ToBytes(openBackup(key, sealed, blobAad(ownerId, ref.hash)));
    return bytes.length === ref.size && hashBytes(bytes) === ref.hash ? bytes : null;
  } catch {
    return null;
  }
}

/** Blobs the body will reference that the provider does not hold yet, once per hash. */
export function missingBlobs(
  key: Uint8Array,
  refs: readonly BackupFileRef[],
  remote: ReadonlySet<string>,
): BackupFileRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const name = blobName(key, r.hash);
    if (remote.has(name) || seen.has(name)) return false;
    seen.add(name);
    return true;
  });
}

/**
 * Remote blobs no longer referenced by the newest body. Only `f_` names are
 * ever candidates, and a name the body references is never one.
 */
export function orphanBlobs(
  key: Uint8Array,
  remote: readonly CloudFile[],
  refs: readonly BackupFileRef[],
): CloudFile[] {
  const keep = new Set(refs.map((r) => blobName(key, r.hash)));
  return remote.filter((f) => f.name.startsWith(BLOB_PREFIX) && !keep.has(f.name));
}

/** Files in the backup that this phone does not have. Never one that exists. */
export function filesToRestore(
  refs: readonly BackupFileRef[],
  exists: (path: string) => boolean,
): { fetch: BackupFileRef[]; already: number } {
  const fetch = refs.filter((r) => !exists(r.path));
  return { fetch, already: refs.length - fetch.length };
}

/**
 * Fold the backup's documents index into this phone's: documents this phone
 * already lists stay as they are, and a document comes back only when its file
 * is on this phone (restored now, or already here).
 */
export function mergeDocIndex(
  local: DocIndex,
  incoming: DocIndex,
  fileHere: (propertyId: string, doc: LocalDoc) => boolean,
): DocIndex {
  const out: Record<string, readonly LocalDoc[]> = { ...local };
  for (const [pid, docs] of Object.entries(incoming)) {
    const have = new Set((out[pid] ?? []).map((d) => d.id));
    const add = docs.filter((d) => !have.has(d.id) && fileHere(pid, d));
    if (add.length) out[pid] = [...(out[pid] ?? []), ...add];
  }
  return out;
}

/** The index trimmed to documents whose file is in `refs`, so it never names a file the backup lacks. */
export function indexFor(
  index: DocIndex,
  refs: readonly BackupFileRef[],
  fileName: (d: LocalDoc) => string,
): DocIndex {
  const paths = new Set(refs.map((r) => r.path));
  const out: Record<string, readonly LocalDoc[]> = {};
  for (const [pid, docs] of Object.entries(index)) {
    const kept = docs.filter((d) => paths.has(`property-docs/${pid}/${fileName(d)}`));
    if (kept.length) out[pid] = kept;
  }
  return out;
}

/**
 * Whether a `property-docs/<propertyId>/...` folder belongs to this account: its id is one of the
 * account's personal records, or a couple space it is in, or appears in that space's records.
 * The documents folder is shared by every account that has used the phone, so anything else
 * is somebody else's and must never go into this account's cloud.
 */
export function ownsProperty(
  propertyId: string,
  records: readonly { readonly id: string }[],
  couple: readonly { readonly groupId: string; readonly records: string }[],
): boolean {
  return (
    records.some((r) => r.id === propertyId) ||
    couple.some((c) => c.groupId === propertyId || c.records.includes(propertyId))
  );
}
