/**
 * The pump: take the personal ledger, seal it, put it in the user's Drive — and
 * on the way back, fetch it, open it, and say what a restore would write.
 *
 * No React and no hooks, so the whole flow can be reasoned about (and most of
 * it tested) without a renderer. What it does not own is *what* to back up: the
 * records come in from the caller, because the only honest source for them is
 * the mirror with the offline queue replayed on top, and that is a hook.
 *
 * Two kinds of "did not happen" are kept apart on purpose. A **refusal** is a
 * state the person can act on — no Drive connected, no key, holding for Wi‑Fi —
 * and is returned as a value so the screen can say which one in their own
 * words. A **failure** is a thrown error carrying a provider message that must
 * never reach a screen; it goes through `friendlyError` at the call site, which
 * reports the original and returns a sentence.
 *
 * WHERE THE KEY COMES FROM is now the engine's problem rather than the
 * caller's, because the answer depends on things only the engine can see. On
 * **Extra protection** it is the device's key or nothing. On **Standard** it is
 * the escrowed copy in the appDataFolder, adopted onto this device on the way
 * past — and minted and put there if the folder is empty. That is what makes
 * the default tier ceremony-free: a new phone that signs into the same Google
 * account finds the key sitting beside the blob and opens it with no screen in
 * between. `tier.ts` holds the decision table and the reasoning; this file does
 * the I/O the table asks for.
 *
 * Under Standard the escrow costs one extra `find` per run, alongside the one
 * for the blob and issued at the same time. That is one small list request on a
 * path that runs at most daily, in exchange for two phones on one Google
 * account never sealing their backups under different keys.
 */

import * as Network from 'expo-network';
import { coupleStructure, losesCoupleData, type CoupleStructure } from './coupleStructure';
import { beginBackground, finishBackground, publishBackup, cancelBackup } from './background';
import { waitForConnection } from './reconnect';
import { uploadPercent } from './progress';

import {
  loadSyncNetworkPreference,
  networkAllows,
  strictestNetwork,
  SyncNetworkPreference,
} from '../syncNetwork';
import { reportHandled } from '../observability';
import { isAuthFailure } from '../cloud/http';
import { defaultProviderId, providerFor, restoreOrder } from '../cloud/providers';
import { clearTokens, loadTokens, saveTokens } from '../cloud/tokens';
import type { CloudFile, CloudProvider, CloudProviderId, CloudTokens } from '../cloud/types';
import { docFileName, type DocIndex } from '../propertyDocsPure';
import {
  blobName,
  BLOB_PREFIX,
  filesToRestore,
  hashBytes,
  indexFor,
  MAX_FILE_BYTES,
  mergeDocIndex,
  missingBlobs,
  openFile,
  orphanBlobs,
  ownsProperty,
  propertyIdOfPath,
  sealFile,
  type LocalFilesPort,
} from './files';
import type { BackupCapture, BackupTag } from './bodyV2';
import {
  BackupBodyRefusedError,
  backupAad,
  buildBody,
  serializeBody,
  buildFile,
  fileTier,
  parseBody,
  parseFile,
  planRestore,
  type BackupBody,
  type BackupCouple,
  type BackupFile,
  type BackupFileRef,
  type RestorePlan,
  type SourceRecord,
} from './payload';
import {
  backupNonce,
  bytesToHex,
  clearRecoveryKey,
  loadRecoveryKey,
  mintRecoveryKey,
  openBackup,
  parseRecoveryKey,
  saveRecoveryKey,
  sealBackup,
} from './recoveryKey';
import {
  clearBackupSettings,
  loadFilesRestoreOpen,
  saveBackupFailure,
  saveFilesRestoreOpen,
  saveLastBackup,
  saveTier,
  type LastBackup,
} from './settings';
import {
  advanceUpgrade,
  BackupTier,
  buildEscrow,
  escrowFileName,
  EscrowFormatError,
  keyForBackup,
  keyForRestore,
  KeySource,
  mayClearEscrow,
  parseEscrow,
  UPGRADE_START,
  type UpgradeState,
} from './tier';

/**
 * The one file in the provider's app-private storage, per account. Overwritten
 * in place, so the appDataFolder never accumulates.
 *
 * The owner id is in the name because scoping the *local* keys is not enough:
 * two different Waves accounts that link the same Google account share one
 * appDataFolder, and a fixed filename would have the second silently overwrite
 * the first's backup — sealed under a key whose AAD no longer matches, so the
 * first person could never open what was left of theirs. Nothing has ever run
 * against Google (this build has no OAuth client ids), so there is no old
 * fixed-name file anywhere to migrate; a shipped build would have needed one.
 */
export function backupFileName(ownerId: string): string {
  // The id is a UUID from Supabase, but the name goes into a Drive query, so it
  // is narrowed here rather than trusted to stay one.
  const safe = ownerId.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `waves-personal-backup-${safe}.json`;
}

/** iCloud on a signed-in iPhone, Drive otherwise; fixed for the life of the process. */
export const PRIMARY_PROVIDER: CloudProviderId = defaultProviderId();

/** Where a run has got to, for the progress line under "Back up now". */
export type BackupPhase = 'collecting' | 'sealing' | 'uploading';

/** A run that did not happen, and why — each one has a different way out. */
export type BackupRefusal =
  /** Another run is already going. */
  | 'cancelled'
  | 'busy'
  /** E2EE account data is still hydrating for this sign-in. */
  | 'e2ee-loading'
  /** This build has no OAuth client id for the provider. */
  | 'not-configured'
  /** No Drive account linked. */
  | 'not-connected'
  /** No recovery key on this device — nothing to seal (or open) with. */
  | 'no-key'
  /** The backup on Drive is under extra protection and only the person has its key. */
  | 'needs-key'
  /** A standard backup whose escrowed key is no longer in the Drive folder. */
  | 'key-lost'
  /** No usable connection at all. */
  | 'offline'
  /** Connected, but not over a network the person allows backups on. */
  | 'network-policy'
  /** The stored tokens were rejected; the link has to be made again. */
  | 'auth'
  /** Nothing on Drive to restore from. */
  | 'no-backup'
  /** The Drive backup holds more, or newer, than this phone: ask before replacing it. */
  | 'would-overwrite';

/** What the backup already on Drive says about itself, for the overwrite choice. */
export interface ExistingBackup {
  readonly records: number;
  /** ISO, when that backup was taken. */
  readonly createdAt: string;
  /** Records on this phone, for the same sentence. */
  readonly local: number;
}

export type BackupResult =
  | { readonly ok: true; readonly last: LastBackup }
  | { readonly ok: false; readonly refusal: BackupRefusal; readonly existing?: ExistingBackup };

interface RunExtras {
  readonly captures: readonly BackupCapture[];
  readonly tags: readonly BackupTag[];
}

export interface BackupRunInput {
  readonly ownerId: string;
  readonly records: readonly SourceRecord[];
  /** Shared couple rentals held on this phone; they ride in the same sealed body. */
  readonly couple?: readonly BackupCouple[];
  /**
   * Write body version 2 (captures, tags, counts, digest). Set only behind the
   * `personal_local_backup` flag; left out, the body is the legacy shape.
   */
  readonly bodyV2?: RunExtras;
  /** The phone-only files (photos, documents). Omitted: the backup carries none. */
  readonly files?: LocalFilesPort;
  /**
   * Which promise this account's backup makes. Decides where the key comes
   * from, what goes in the envelope, and whether a copy of the key is left in
   * the Drive folder — see `tier.ts`.
   */
  readonly tier: BackupTier;
  readonly network: SyncNetworkPreference;
  /**
   * True for "Back up now". A person tapping the button has made the data-plan
   * decision themselves, so the Wi‑Fi gate is not applied to them — it exists to
   * stop the *automatic* schedule spending mobile data unasked. Being offline
   * still stops both: there is nowhere for the bytes to go.
   */
  readonly manual: boolean;
  readonly onPhase?: (phase: BackupPhase) => void;
  /** A manual run the person confirmed to send over mobile data. */
  readonly allowMobileData?: boolean;
  /** When this phone last backed up (epoch ms). A Drive backup newer than this came from elsewhere. */
  readonly knownBackupAt?: number | null;
  /** Every capture id this phone holds (open, assigned, deleted), so the guard knows what is not missing. */
  readonly knownCaptureIds?: ReadonlySet<string>;
  /** The person saw the "Drive has more" choice and picked Replace. */
  readonly replaceExisting?: boolean;
  /** Session guard for callers whose backup work spans auth changes. */
  readonly isCurrent?: () => boolean;
}

// One run at a time, process-wide. The automatic check and a button press can
// land together (the app foregrounds, the person taps immediately), and two
// concurrent writes to one Drive file is a lost update at best.
let running = false;

/** Whether a run is in flight — the screen disables the button on it. */
export function isRunning(): boolean {
  return running;
}

async function connection(): Promise<{ online: boolean; type: Network.NetworkStateType | null }> {
  try {
    const state = await Network.getNetworkStateAsync();
    return {
      // `isInternetReachable` is undefined on some platforms; a connected
      // interface is the best signal there, and a dead request fails anyway.
      online: state.isInternetReachable ?? state.isConnected ?? true,
      type: state.type ?? null,
    };
  } catch {
    // Fail open, like the sync engine: better an attempt that fails than a
    // backup silently never running because the network module would not say.
    return { online: true, type: null };
  }
}

/**
 * The three answers to "can we talk to the provider right now", kept apart.
 *
 * `none` and `auth` used to be the same answer, because the refresh was wrapped
 * in a `.catch(() => null)`: a refresh token the user had revoked came back as
 * "nothing is linked", the dead tokens stayed on disk, and the screen offered
 * connect-from-scratch as the remedy for a link that needed re-authorising.
 * Two different states with two different ways out, so: two values.
 */
type TokenLookup =
  | { readonly kind: 'ok'; readonly tokens: CloudTokens }
  | { readonly kind: 'none' }
  | { readonly kind: 'auth' };

/**
 * Tokens good to use now, refreshed if stale and written back so the next run
 * starts from the fresh pair.
 *
 * Throws for a transport failure — a token endpoint that timed out is not a
 * dead link, and the caller launders the message before anybody sees it.
 */
async function freshTokens(id: CloudProviderId, ownerId: string): Promise<TokenLookup> {
  const stored = (await loadTokens(id, ownerId)) ?? providerFor(id).ambient?.() ?? null;
  if (!stored) return { kind: 'none' };
  try {
    const tokens = await providerFor(id).ensureValid(stored);
    if (tokens !== stored) await saveTokens(id, ownerId, tokens);
    return { kind: 'ok', tokens };
  } catch (error) {
    if (!isAuthFailure(error)) throw error;
    // The grant is gone for good. Drop the tokens so the screen stops offering
    // a retry that cannot work, and say which of the two states this is.
    await clearTokens(id, ownerId).catch(() => undefined);
    return { kind: 'auth' };
  }
}

/**
 * Everything this device remembers about one account's backups: the provider
 * tokens, the recovery key, and the schedule / last-backup / key-seen
 * preferences.
 *
 * Called on unlink and — the case that matters — from the sign-out wipe in
 * `sync/provider.tsx`. Until this existed, B signing in after A on a shared
 * phone found A's Google account linked, held A's recovery key, and inherited
 * A's schedule; worse, B's first backup would have found A's file and
 * overwritten it. Every piece is attempted even after one fails and the first
 * failure is rethrown, matching `clearLocalPrivateData`: a credential left
 * behind by a half-finished wipe is a privacy problem, not a cosmetic one.
 *
 * The file on Drive is deliberately untouched. It is the user's, it is
 * unreadable without the key they wrote down, and the point of it is to outlive
 * this app's state.
 */
export async function clearBackupState(ownerId: string): Promise<void> {
  if (!ownerId) return;
  cancelBackup();
  const failures: unknown[] = [];
  await clearTokens(PRIMARY_PROVIDER, ownerId).catch((error: unknown) => failures.push(error));
  await clearRecoveryKey(ownerId).catch((error: unknown) => failures.push(error));
  await clearBackupSettings(ownerId).catch((error: unknown) => failures.push(error));
  if (failures.length > 0) throw failures[0];
}

// ────────────────────────────────────────────────── the escrowed key ──

/**
 * What the appDataFolder holds for one account: the sealed ledger, and — on
 * Standard — the key that opens it.
 *
 * Both looked up in one pass and issued together, because the interesting
 * questions are about the pair. "Is there a backup, and is its key beside it"
 * is one state, and asking for the halves in sequence would double the latency
 * of the check every restore begins with.
 */
interface FolderState {
  readonly blob: CloudFile | null;
  readonly escrow: CloudFile | null;
}

async function readFolder(
  provider: CloudProvider,
  tokens: CloudTokens,
  ownerId: string,
): Promise<FolderState> {
  const [blob, escrow] = await Promise.all([
    provider.find(tokens, backupFileName(ownerId)),
    provider.find(tokens, escrowFileName(ownerId)),
  ]);
  return { blob, escrow };
}

/**
 * The escrowed key as bytes, or null when the file is there but *unusable*.
 *
 * The distinction this makes is the whole safety of the Standard tier, and it
 * used to be missing. "The file did not parse" and "the request to read it
 * failed" arrive at the same `catch`, and they mean opposite things:
 *
 *   * A file that does not parse can only have come from a future version of
 *     this app, or from something else writing into the folder. It will never
 *     parse, no retry helps, and the useful next move is the one taken for an
 *     empty folder — mint a key and escrow it. Returning null says that.
 *   * A read that *failed* — a 500, a timeout, a truncated body — says nothing
 *     at all about what is in the folder. Answering null there tells the caller
 *     "there is no key", and the caller mints a new one, writes it over the file
 *     it could not read, and re-seals the backup under it. One unlucky HTTP
 *     request and the only copy of somebody's ledger is unopenable, with a
 *     cheerful "N records backed up" on screen. So it throws, and the run
 *     refuses instead of guessing.
 */
async function openEscrow(
  provider: CloudProvider,
  tokens: CloudTokens,
  file: CloudFile,
): Promise<Uint8Array | null> {
  // Outside the try on purpose: a failed read must leave through here, not be
  // mistaken below for a file that does not parse.
  const raw = await provider.read(tokens, file.remoteId);
  try {
    // `parseRecoveryKey` answers null for a well-formed file holding something
    // that is not a key, which is the same "will never work" as a bad envelope.
    return parseRecoveryKey(parseEscrow(raw).key);
  } catch (error) {
    if (error instanceof EscrowFormatError) return null;
    throw error;
  }
}

/** Put a key in the folder beside the blob, creating or overwriting the file. */
async function writeEscrow(
  provider: CloudProvider,
  tokens: CloudTokens,
  ownerId: string,
  key: Uint8Array,
  existing: CloudFile | null,
): Promise<void> {
  const content = JSON.stringify(buildEscrow(bytesToHex(key), new Date().toISOString()));
  await provider.put(tokens, escrowFileName(ownerId), content, existing?.remoteId ?? null);
}

/**
 * The key to seal the next backup with, doing whatever the tier says that takes.
 *
 * The decision itself is `keyForBackup`; everything here is the I/O it asks
 * for. Two of the answers have a side effect, and both are deliberate: adopting
 * the escrowed key writes it into this device's keystore, so the next run needs
 * no round trip and a later upgrade has something to hand over; and minting
 * writes the new key to *both* places, because a Standard key that exists only
 * on the phone is an Extra key nobody was warned about.
 */
async function keyForRun(
  provider: CloudProvider,
  tokens: CloudTokens,
  input: BackupRunInput,
  folder: FolderState,
  signal?: AbortSignal,
): Promise<Uint8Array | 'needs-key' | null> {
  // A Standard phone that finds a blob and *no* escrow beside it is looking at
  // one of two things, and they need opposite answers. Either the folder lost
  // its key file (Drive offers "Delete hidden app data", and it deletes exactly
  // this), in which case minting a fresh key and re-escrowing is the repair —
  // or another phone on this account upgraded to Extra protection, which is
  // precisely what deletes the escrow, and the blob is now sealed under a key
  // that lives only on that phone.
  //
  // Minting in the second case overwrites somebody else's Extra backup with a
  // Standard one sealed under a key they do not have, and leaves no escrow for
  // any third device either: the backup becomes unopenable by everyone. The
  // blob's own tier is the only thing that tells the two apart, so it is worth
  // the one read — which happens only in this narrow case, never on an ordinary
  // run where the escrow is sitting right there.
  if (input.tier === BackupTier.Standard && folder.blob && !folder.escrow) {
    const remoteTier = fileTier(
      parseFile(await provider.read(tokens, folder.blob.remoteId, signal)),
    );
    // The file's tier beats the phone's — the phone may simply not have heard
    // yet. Answering `needs-key` sends the screen to "I already have a key",
    // which is exactly what this phone needs from its owner.
    if (remoteTier === BackupTier.Extra) return 'needs-key';
  }

  const deviceKey = await loadRecoveryKey(input.ownerId);
  const escrowKey =
    input.tier === BackupTier.Standard && folder.escrow
      ? await openEscrow(provider, tokens, folder.escrow)
      : null;

  switch (
    keyForBackup({
      tier: input.tier,
      hasDeviceKey: deviceKey !== null,
      remoteTier: null,
      hasEscrow: escrowKey !== null,
    })
  ) {
    case KeySource.Device:
      return deviceKey;
    case KeySource.Escrow: {
      // Not null: `hasEscrow` was true only because this one opened.
      const key = escrowKey as Uint8Array;
      // Written back only when it differs, so an ordinary run does not touch
      // the keystore on every pass. A differing local key here is a stale one —
      // a half-finished upgrade, or a second phone that minted before it looked.
      if (!deviceKey || bytesToHex(deviceKey) !== bytesToHex(key)) {
        await saveRecoveryKey(input.ownerId, key);
      }
      return key;
    }
    case KeySource.Mint: {
      // Another fresh phone may have minted since this run listed the folder.
      // Look once more and adopt its key rather than writing a second one.
      const raced = await provider.find(tokens, escrowFileName(input.ownerId));
      const racedKey = raced ? await openEscrow(provider, tokens, raced) : null;
      if (racedKey) {
        await saveRecoveryKey(input.ownerId, racedKey);
        return racedKey;
      }
      const key = mintRecoveryKey();
      // Escrow first. A key on the phone with no copy in the folder is the one
      // state Standard must never be in, because the screen is at that moment
      // telling the person a new phone will find it.
      await writeEscrow(provider, tokens, input.ownerId, key, folder.escrow);
      // If two phones still wrote together, the newest escrow wins on every
      // later `find`; adopt whatever it holds so both seal with the same key.
      const winner = await provider.find(tokens, escrowFileName(input.ownerId));
      const winnerKey = winner ? await openEscrow(provider, tokens, winner) : null;
      const final = winnerKey ?? key;
      await saveRecoveryKey(input.ownerId, final);
      return final;
    }
    default:
      return null;
  }
}

/**
 * Open the backup already on Drive with the key about to be used, to say how
 * much it holds. `'unreadable'` means it does not open with this key.
 */
async function peekExisting(
  provider: CloudProvider,
  tokens: CloudTokens,
  blob: CloudFile,
  key: Uint8Array,
  ownerId: string,
  signal?: AbortSignal,
): Promise<
  | {
      createdAt: string;
      ids: readonly string[];
      couple: CoupleStructure | null;
      files: readonly BackupFileRef[];
      docIndex: DocIndex;
      /** Set when the found body is version 2. */
      extras: { captures: readonly BackupCapture[]; tags: readonly BackupTag[] } | null;
    }
  | 'unreadable'
  | 'unsupported'
> {
  const envelope = parseFile(await provider.read(tokens, blob.remoteId, signal));
  try {
    const body = parseBody(openBackup(key, envelope.sealed, backupAad(ownerId)), ownerId);
    let couple: CoupleStructure | null = null;
    try {
      couple = coupleStructure(body.couple ?? []);
    } catch {
      // Opens, but its shared rentals cannot be inspected: never treat that as "nothing to lose".
    }
    return {
      createdAt: envelope.createdAt || body.createdAt,
      ids: body.records.map((r) => r.id),
      couple,
      files: body.files ?? [],
      docIndex: body.docIndex ?? {},
      extras:
        body.bodyVersion === 2 ? { captures: body.captures ?? [], tags: body.tags ?? [] } : null,
    };
  } catch (error) {
    // Opens, but this build will not read it: never a file to write over without being told.
    return error instanceof BackupBodyRefusedError ? 'unsupported' : 'unreadable';
  }
}

/** Does the found backup hold a capture or tag that this phone's copy lacks? */
function lacksExtras(
  found: { captures: readonly BackupCapture[]; tags: readonly BackupTag[] },
  local: { captures: readonly BackupCapture[]; tags: readonly BackupTag[] },
  knownCaptureIds: ReadonlySet<string> = new Set(),
): boolean {
  // `local` holds only open captures; an assigned or deleted one is still on this phone.
  const c = new Set([...local.captures.map((x) => x.id), ...knownCaptureIds]);
  const t = new Set(local.tags.map((x) => x.id));
  return found.captures.some((x) => !c.has(x.id)) || found.tags.some((x) => !t.has(x.id));
}

/**
 * Would replacing Drive's backup with these records lose something? Yes when
 * this phone is empty, when the backup is somebody else's newer one that holds
 * rows this phone lacks (or more of them), or when it has shrunk by half.
 */
function wouldLose(
  existing: {
    createdAt: string;
    ids: readonly string[];
    couple?: CoupleStructure | null;
    coupleCount?: number;
  },
  local: readonly SourceRecord[],
  knownBackupAt: number | null,
  localCouple: readonly BackupCouple[] = [],
): boolean {
  if (existing.couple === null) return true;
  const oldCouple = existing.couple ?? {
    groups: 0,
    records: existing.coupleCount ?? 0,
    tombstones: 0,
    byGroup: {},
  };
  const newCouple = coupleStructure(localCouple);
  const existingCount = existing.ids.length + oldCouple.records;
  const localCount = local.length + newCouple.records;
  if (existingCount === 0) return false;
  if (localCount === 0) return true;
  // Personal rows are protected on their own: couple rows must not hide an emptied ledger.
  if (existing.ids.length > 0 && local.length === 0) return true;
  if (existing.ids.length >= 10 && local.length < existing.ids.length / 2) return true;
  const have = new Set(local.map((r) => r.id));
  const missing = existing.ids.some((id) => !have.has(id));
  const foreign = Date.parse(existing.createdAt) > (knownBackupAt ?? 0);
  const groupLoss = losesCoupleData(oldCouple, newCouple);
  if (foreign && (missing || existingCount > localCount || groupLoss)) return true;
  return existingCount >= 10 && localCount < existingCount / 2;
}

// ──────────────────────────────────────────────── photos and documents ──

interface FileStage {
  /** What the body will reference: only files whose blob is on the provider. */
  readonly refs: BackupFileRef[];
  readonly docIndex: DocIndex;
  /** Blobs on the provider before this run, for the sweep. */
  readonly remote: readonly CloudFile[];
  /** Files over the size cap: left out, counted, not an error. */
  readonly skipped: number;
  /** Files that could not be read or sent this run; the next run tries again. */
  readonly failed: number;
}

/**
 * Hash every phone-only file and upload the blobs the provider lacks. Runs
 * before the body so the body never names a blob that is not there.
 *
 * A file that cannot be read or sent is dropped from this run's list and
 * counted, never allowed to fail the records; cancellation, a dead grant and
 * an account switch still stop the whole run, as they do for the body.
 */
async function stageFiles(
  provider: CloudProvider,
  tokens: CloudTokens,
  key: Uint8Array,
  input: BackupRunInput,
  port: LocalFilesPort,
  previous: { files: readonly BackupFileRef[]; docIndex: DocIndex } | null,
  signal: AbortSignal,
  checkCancelled: () => void,
): Promise<FileStage> {
  const remote = await provider.list!(tokens, BLOB_PREFIX);
  const remoteNames = new Set(remote.map((f) => f.name));
  let skipped = 0;
  let failed = 0;
  const refs: BackupFileRef[] = [];
  for (const info of await port.list(input.ownerId)) {
    checkCancelled();
    // Documents of another account on this phone are never ours to send.
    if (info.kind === 'propertyDoc') {
      const owner = propertyIdOfPath(info.path);
      if (!owner || !ownsProperty(owner, input.records, input.couple ?? [])) continue;
    }
    if (info.size > MAX_FILE_BYTES) {
      skipped += 1;
      continue;
    }
    try {
      const bytes = await port.read(info.path);
      if (bytes.length > MAX_FILE_BYTES) skipped += 1;
      else
        refs.push({ kind: info.kind, path: info.path, hash: hashBytes(bytes), size: bytes.length });
    } catch {
      failed += 1;
    }
  }

  const todo = missingBlobs(key, refs, remoteNames);
  const dropped = new Set<string>();
  for (const [i, ref] of todo.entries()) {
    checkCancelled();
    try {
      const bytes = await port.read(ref.path);
      if (hashBytes(bytes) !== ref.hash) throw new Error('file changed while backing up');
      const sealed = sealFile(key, input.ownerId, ref.hash, bytes);
      await provider.put(tokens, blobName(key, ref.hash), JSON.stringify(sealed), null, { signal });
    } catch (error) {
      if (signal.aborted || isAuthFailure(error)) throw error;
      dropped.add(ref.hash);
      failed += 1;
    }
    // 10-14%: files come before the body, whose own upload starts the bar at 15%.
    publishBackup({ status: 'uploading', percent: 10 + Math.floor((4 * (i + 1)) / todo.length) });
  }
  const sent = refs.filter((r) => !dropped.has(r.hash));

  // A restore that could not bring every file back must not make the next backup
  // forget the ones it did not get: keep the earlier backup's entries for them.
  const carried = previous
    ? previous.files.filter(
        (p) =>
          !sent.some((r) => r.path === p.path) &&
          remoteNames.has(blobName(key, p.hash)) &&
          !port.exists(p.path),
      )
    : [];
  const all = [...sent, ...carried];
  const local = indexFor(await port.readDocIndex(), sent, docFileName);
  const carriedPaths = new Set(carried.map((c) => c.path));
  const docIndex = mergeDocIndex(local, previous?.docIndex ?? {}, (pid, d) =>
    carriedPaths.has(`property-docs/${pid}/${docFileName(d)}`),
  );
  return { refs: all, docIndex, remote, skipped, failed };
}

/** Remove blobs the newest body no longer names. Never one it does; failures are left for next time. */
async function sweepBlobs(
  provider: CloudProvider,
  tokens: CloudTokens,
  key: Uint8Array,
  stage: FileStage,
): Promise<void> {
  for (const orphan of orphanBlobs(key, stage.remote, stage.refs)) {
    await provider.remove(tokens, orphan.remoteId).catch(() => undefined);
  }
}

/**
 * Back the personal ledger up. Resolves with a refusal rather than throwing for
 * anything the person can fix; throws for a genuine transport or provider
 * failure, whose message the caller must launder before showing it.
 */
export async function runBackup(input: BackupRunInput): Promise<BackupResult> {
  if (running) return { ok: false, refusal: 'busy' };
  // Claimed before the first await, so two triggers cannot both pass the check.
  running = true;
  let controller = new AbortController();
  let timedOut = false;
  let waiting = false;
  let userCancelled = false;
  let committing = false;
  let networkInterrupted = false;
  let dispose: (() => void) | undefined;
  let networkSubscription: { remove(): void } | undefined;
  let terminal: 'complete' | 'failed' | 'cancelled' = 'failed';
  const checkCancelled = () => {
    if (controller.signal.aborted) throw new Error('Backup cancelled');
    if (input.isCurrent && !input.isCurrent()) throw new Error('Backup account changed');
  };
  try {
    dispose = await beginBackground(
      input.ownerId,
      (reason) => {
        if (reason === 'timeout') {
          timedOut = true;
          networkInterrupted = true;
        } else {
          userCancelled = true;
          networkInterrupted = false;
        }
        if (!committing) controller.abort();
      },
      input.manual,
    );
    const provider = providerFor(PRIMARY_PROVIDER);
    if (!provider.isConfigured()) return { ok: false, refusal: 'not-configured' };

    const net = await connection();
    if (!net.online) return { ok: false, refusal: 'offline' };
    // Honours the sync setting too; a manual run on mobile data needs the
    // person's explicit say-so (`allowMobileData`) rather than a silent bypass.
    const sync = await loadSyncNetworkPreference().catch(() => SyncNetworkPreference.Both);
    if (!networkAllows(strictestNetwork(input.network, sync), net.type)) {
      if (!input.manual || !input.allowMobileData) return { ok: false, refusal: 'network-policy' };
    }

    networkSubscription = Network.addNetworkStateListener?.((state) => {
      if (
        state.isConnected === false ||
        state.isInternetReachable === false ||
        (!(input.manual && input.allowMobileData) &&
          !networkAllows(strictestNetwork(input.network, sync), state.type ?? null))
      ) {
        networkInterrupted = true;
        if (!committing && !waiting) controller.abort();
      }
    });
    const lookup = await freshTokens(PRIMARY_PROVIDER, input.ownerId);
    if (lookup.kind !== 'ok') {
      return { ok: false, refusal: lookup.kind === 'auth' ? 'auth' : 'not-connected' };
    }
    const tokens = lookup.tokens;

    try {
      const folder = await readFolder(provider, tokens, input.ownerId);
      const key = await keyForRun(provider, tokens, input, folder, controller.signal);
      // Somebody else's Extra blob. Refusing leaves it exactly as it is.
      if (key === 'needs-key') return { ok: false, refusal: 'needs-key' };
      // Extra protection with nothing in the keystore. The person holds the
      // only copy, and the screen's job is to ask for it rather than mint a
      // second one that would seal the next backup away from the first.
      if (!key) return { ok: false, refusal: 'no-key' };

      let previous: { files: readonly BackupFileRef[]; docIndex: DocIndex } | null = null;
      // Version 2 is never downgraded: a flag turned off later carries what is there.
      let extras = input.bodyV2;
      if (folder.blob) {
        const existing = await peekExisting(
          provider,
          tokens,
          folder.blob,
          key,
          input.ownerId,
          controller.signal,
        );
        // A key that does not open the file on Extra would seal over somebody's
        // good backup (a wrong key typed in). Standard is the repair path.
        if (existing === 'unsupported' && !input.replaceExisting) {
          return {
            ok: false,
            refusal: 'would-overwrite',
            existing: { records: 0, createdAt: '', local: input.records.length },
          };
        }
        if (existing === 'unreadable') {
          if (input.tier === BackupTier.Extra) return { ok: false, refusal: 'needs-key' };
        } else if (existing === 'unsupported') {
          // Replace was chosen: nothing to compare.
        } else if (
          !input.replaceExisting &&
          wouldLose(existing, input.records, input.knownBackupAt ?? null, input.couple ?? [])
        ) {
          return {
            ok: false,
            refusal: 'would-overwrite',
            existing: {
              records: existing.ids.length,
              createdAt: existing.createdAt,
              local: input.records.length,
            },
          };
        }
        if (existing !== 'unreadable' && existing !== 'unsupported' && existing.extras) {
          if (!extras) extras = existing.extras;
          else if (
            !input.replaceExisting &&
            Date.parse(existing.createdAt) > (input.knownBackupAt ?? 0) &&
            lacksExtras(existing.extras, extras, input.knownCaptureIds)
          ) {
            return {
              ok: false,
              refusal: 'would-overwrite',
              existing: {
                records: existing.ids.length,
                createdAt: existing.createdAt,
                local: input.records.length,
              },
            };
          }
        }
        if (
          existing !== 'unreadable' &&
          existing !== 'unsupported' &&
          !input.replaceExisting &&
          (await loadFilesRestoreOpen(input.ownerId))
        ) {
          previous = { files: existing.files, docIndex: existing.docIndex };
        }
      }

      checkCancelled();
      input.onPhase?.('collecting');
      publishBackup({ status: 'preparing', percent: 5 });
      // Files first: the body only ever names blobs that are already on the provider.
      const stage =
        input.files && provider.list
          ? await stageFiles(
              provider,
              tokens,
              key,
              input,
              input.files,
              previous,
              controller.signal,
              checkCancelled,
            )
          : null;
      const body = buildBody(
        input.ownerId,
        input.records,
        new Date(),
        input.couple,
        stage?.refs,
        stage?.docIndex,
        extras,
      );

      input.onPhase?.('sealing');
      publishBackup({ status: 'preparing', percent: 10 });
      const sealed = sealBackup(
        key,
        backupNonce(),
        serializeBody(body, !!extras),
        backupAad(input.ownerId),
      );
      const content = JSON.stringify(buildFile(sealed, body.createdAt, input.tier));

      input.onPhase?.('uploading');
      checkCancelled();
      publishBackup({ status: 'uploading', percent: null });
      const stagingName = `${backupFileName(input.ownerId)}.pending`;
      checkCancelled();
      // A previous process may have died after creating the private staging file.
      const abandoned = await provider.find(tokens, stagingName);
      if (abandoned) await provider.remove(tokens, abandoned.remoteId);
      let staged: CloudFile | undefined;
      let committed = false;
      let stored: CloudFile;
      try {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          checkCancelled();
          try {
            staged = await provider.put(tokens, stagingName, content, null, {
              signal: controller.signal,
              onProgress: (sent, total) => {
                if (!controller.signal.aborted)
                  publishBackup({ status: 'uploading', percent: uploadPercent(sent, total) });
              },
            });
            break;
          } catch (error) {
            // Only claim to be waiting for internet when the interface is actually offline.
            if (
              attempt > 0 ||
              !networkInterrupted ||
              timedOut ||
              userCancelled ||
              (await connection()).online
            )
              throw error;
            controller = new AbortController();
            waiting = true;
            publishBackup({ status: 'paused', percent: null });
            await waitForConnection(
              async () => {
                const current = await connection();
                const permitted =
                  (input.manual && !!input.allowMobileData) ||
                  networkAllows(strictestNetwork(input.network, sync), current.type);
                if (current.online && !permitted) throw new Error('Backup network policy changed');
                return current.online && permitted;
              },
              controller.signal,
              60,
              (wake) => {
                const listener = Network.addNetworkStateListener(wake);
                return () => listener.remove();
              },
            );
            waiting = false;
            networkInterrupted = false;
            const partial = await provider.find(tokens, stagingName);
            if (partial) await provider.remove(tokens, partial.remoteId);
            publishBackup({ status: 'uploading', percent: null });
          }
        }
        if (!staged) throw new Error('Backup upload incomplete');
        checkCancelled();
        publishBackup({ status: 'uploading', percent: 95 });
        const readBack = await provider.read(tokens, staged.remoteId, controller.signal);
        if (readBack !== content) throw new Error('Backup verification failed');
        parseBody(
          openBackup(key, parseFile(readBack).sealed, backupAad(input.ownerId)),
          input.ownerId,
        );
        checkCancelled();
        // Once commit begins cancellation is unsafe: success may already be on Drive.
        if (!provider.commit) throw new Error('Backup provider cannot commit safely');
        committing = true;
        stored = await provider.commit(tokens, staged.remoteId, backupFileName(input.ownerId));
        if (stored.remoteId !== staged.remoteId || stored.name !== backupFileName(input.ownerId))
          throw new Error('Backup commit verification failed');
        committed = true;
        // Newest canonical file wins, including if the process dies before this cleanup.
        if (folder.blob) await provider.remove(tokens, folder.blob.remoteId).catch(() => undefined);
      } finally {
        if (staged && !committed)
          await provider.remove(tokens, staged.remoteId).catch(() => undefined);
      }

      // The sweep. An upgrade whose escrow delete failed leaves behind a key
      // file that opens nothing — `keyForRestore` reads the blob's tier, not
      // the file's presence — but it is still a copy of a key in a folder the
      // person was told held none, so every later Extra run tries again.
      if (input.tier === BackupTier.Extra && folder.escrow) {
        await provider.remove(tokens, folder.escrow.remoteId).catch(() => undefined);
      }

      // The sweep for blobs: after the body is committed, and only when every
      // file was read (an unread file's blob is still wanted).
      if (stage && stage.failed === 0) await sweepBlobs(provider, tokens, key, stage);
      if (stage && stage.failed > 0) {
        reportHandled(new Error(`${stage.failed} backup files not sent`), 'backup.files');
      }

      const last = {
        at: Date.now(),
        // Drive echoes the stored size; fall back to what we sent, which is
        // the same number in bytes for an ASCII-only sealed envelope.
        size: stored.size > 0 ? stored.size : content.length,
        records: body.records.length,
        ...(body.files?.length ? { files: body.files.length } : {}),
        ...(stage && stage.failed > 0 ? { filesFailed: stage.failed } : {}),
      };
      await saveLastBackup(input.ownerId, last);
      terminal = 'complete';
      return { ok: true, last };
    } catch (error) {
      // A grant that has been revoked from the Google account side comes back
      // as a 401/403 forever. Drop the dead tokens so the screen offers
      // "Connect" rather than retrying a link that no longer exists.
      if (isAuthFailure(error)) {
        await clearTokens(PRIMARY_PROVIDER, input.ownerId).catch(() => undefined);
        return { ok: false, refusal: 'auth' };
      }
      throw error;
    }
  } catch (error) {
    if (controller.signal.aborted && !networkInterrupted) {
      terminal = 'cancelled';
      return { ok: false, refusal: 'cancelled' };
    }
    // Remembered so the screen can say the last attempt broke, even after a
    // restart. A run abandoned because the signed-in account changed is not
    // this account's failure.
    if (!(error instanceof Error && error.message === 'Backup account changed')) {
      await saveBackupFailure(input.ownerId, Date.now()).catch(() => undefined);
    }
    throw error;
  } finally {
    networkSubscription?.remove();
    dispose?.();
    await finishBackground(input.ownerId, terminal).catch(() => undefined);
    running = false;
  }
}

/**
 * What a found backup says about itself before anybody tries to open it.
 *
 * The date, the size and the tier are all outside the AEAD, so they can be read
 * without a key — which is exactly what makes it possible to tell somebody
 * *what opening this will take* instead of letting them find out by failing.
 * Every restore flow worth copying (Coinbase Wallet's import fork, LINE's
 * "restore or enter it yourself", WhatsApp's date-and-size card) puts that
 * choice before the attempt, not after it.
 */
export interface FoundBackupMeta {
  /** ISO, from the envelope. Empty when an older file did not record one. */
  readonly createdAt: string;
  /** Bytes as Drive stores it, or 0 when Drive would not say. */
  readonly size: number;
  readonly tier: BackupTier;
}

export type RestoreScan =
  | {
      readonly ok: true;
      readonly body: BackupBody;
      readonly plan: RestorePlan;
      /** Which provider the backup was found on, for the file downloads that follow. */
      readonly provider: CloudProviderId;
      /** Bytes of the file as stored, for the confirmation line. */
      readonly size: number;
      /** Which tier sealed the *found file*, whatever this phone believes. */
      readonly tier: BackupTier;
    }
  | {
      readonly ok: false;
      readonly refusal: BackupRefusal;
      /**
       * Set when the refusal is about a backup we *found* and could not open —
       * `needs-key` and `key-lost`. It is what lets the screen present the
       * fork rather than an error: here is your backup, here is what it takes.
       */
      readonly found?: FoundBackupMeta;
    };

export interface RestoreScanInput {
  readonly ownerId: string;
  /** Every personal record id this device knows, tombstones included. */
  readonly localIds: ReadonlySet<string>;
  /** Capture and tag ids already here, for a version 2 body. Omitted: none. */
  readonly localCaptureIds?: ReadonlySet<string>;
  readonly localTagIds?: ReadonlySet<string>;
}

/**
 * Fetch and open the backup, and work out what restoring it would write —
 * without writing anything. The screen shows the person that number and the
 * date before they commit, because "restore" is the word people are most afraid
 * of pressing.
 *
 * THE FILE'S TIER BEATS THE PHONE'S, and this is the moment it matters most. A
 * phone freshly signed in has whatever tier its defaults gave it and knows
 * nothing about what made the blob; the envelope knows exactly. So the tier is
 * read out of the file, and `keyForRestore` decides from that:
 *
 * - **Standard** — the key is in the folder. Read it, adopt it, open the file.
 *   Nobody is asked anything, which is the entire point of the default tier.
 * - **Extra, and this phone holds the key** — open it.
 * - **Extra, and it does not** — `needs-key`. The screen points at "I already
 *   have a key" and must not, ever, point at "create one": a new key does not
 *   open this file, and making one arms a backup run that would overwrite it.
 * - **Standard, and the key file is gone** — `key-lost`. Somebody used Drive's
 *   "Delete hidden app data", or a failure left the folder half-empty. There is
 *   nothing to type and nothing to recover, and saying so is the only honest
 *   move left.
 *
 * The network policy is deliberately not applied: a restore is always somebody
 * standing there having asked for it, usually on a phone that has just been set
 * up and may well not be on Wi‑Fi yet.
 */
export async function scanBackup(input: RestoreScanInput): Promise<RestoreScan> {
  // Default provider first; carry on to the next only when there is nothing
  // there (no file, not linked, not set up), never past a real answer.
  // The answer reported is the default provider's, unless it was not set up.
  let first: RestoreScan | null = null;
  for (const id of restoreOrder()) {
    const result = await scanWith(id, input);
    if (result.ok) return result;
    if (first === null || first.refusal === 'not-configured') first = result;
    if (!['no-backup', 'not-connected', 'not-configured', 'auth'].includes(result.refusal)) {
      return result;
    }
  }
  return first ?? { ok: false, refusal: 'not-configured' };
}

async function scanWith(id: CloudProviderId, input: RestoreScanInput): Promise<RestoreScan> {
  const provider = providerFor(id);
  if (!provider.isConfigured()) return { ok: false, refusal: 'not-configured' };

  const net = await connection();
  if (!net.online) return { ok: false, refusal: 'offline' };

  const lookup = await freshTokens(id, input.ownerId);
  if (lookup.kind !== 'ok') {
    return { ok: false, refusal: lookup.kind === 'auth' ? 'auth' : 'not-connected' };
  }
  const tokens = lookup.tokens;

  try {
    const folder = await readFolder(provider, tokens, input.ownerId);
    if (!folder.blob) return { ok: false, refusal: 'no-backup' };

    const envelope = parseFile(await provider.read(tokens, folder.blob.remoteId));
    const remoteTier = fileTier(envelope);
    const deviceKey = await loadRecoveryKey(input.ownerId);
    const escrowKey =
      remoteTier === BackupTier.Standard && folder.escrow
        ? await openEscrow(provider, tokens, folder.escrow)
        : null;

    const source = keyForRestore({
      tier: remoteTier,
      hasDeviceKey: deviceKey !== null,
      remoteTier,
      hasEscrow: escrowKey !== null,
    });
    const meta: FoundBackupMeta = {
      createdAt: envelope.createdAt,
      size: folder.blob.size > 0 ? folder.blob.size : 0,
      tier: remoteTier,
    };
    if (source === KeySource.AskPerson) return { ok: false, refusal: 'needs-key', found: meta };
    if (source === KeySource.Lost) return { ok: false, refusal: 'key-lost', found: meta };

    const key = source === KeySource.Escrow ? (escrowKey as Uint8Array) : (deviceKey as Uint8Array);
    // Adopt the escrowed key, so this phone can back up from here on without
    // fetching it again — and so the tier the person is told they are on is one
    // this device can actually honour.
    if (source === KeySource.Escrow) await saveRecoveryKey(input.ownerId, key);

    // Throws on the wrong key (the AEAD tag fails) — the screen turns that into
    // "that key does not open this backup", which is the whole diagnosis.
    const plain = openBackup(key, envelope.sealed, backupAad(input.ownerId));
    const body = parseBody(plain, input.ownerId);
    return {
      ok: true,
      body,
      provider: id,
      plan: planRestore(input.localIds, body, input.localCaptureIds, input.localTagIds),
      size: folder.blob.size > 0 ? folder.blob.size : 0,
      tier: remoteTier,
    };
  } catch (error) {
    if (isAuthFailure(error)) {
      await clearTokens(id, input.ownerId).catch(() => undefined);
      return { ok: false, refusal: 'auth' };
    }
    throw error;
  }
}

export interface FilesRestoreResult {
  readonly restored: number;
  /** Already on this phone: never overwritten. */
  readonly already: number;
  /** Named by the backup but gone from the provider, or over a blob that does not open. */
  readonly skipped: number;
  /** Could not be fetched this time (network); a later restore can still bring them. */
  readonly failed: number;
}

/**
 * Bring the backup's photos and documents back, additively: a file already on
 * this phone is left alone, a blob that is missing or does not open skips that
 * one file, and nothing here ever fails the restore as a whole.
 */
export async function restoreFiles(input: {
  readonly ownerId: string;
  readonly provider: CloudProviderId;
  readonly body: BackupBody;
  readonly files: LocalFilesPort;
  readonly isCurrent?: () => boolean;
}): Promise<FilesRestoreResult> {
  const refs = input.body.files ?? [];
  if (refs.length === 0) return { restored: 0, already: 0, skipped: 0, failed: 0 };
  const { fetch, already } = filesToRestore(refs, (p) => input.files.exists(p));
  let restored = 0;
  let skipped = 0;
  let failed = 0;
  try {
    const provider = providerFor(input.provider);
    const key = await loadRecoveryKey(input.ownerId);
    const lookup = await freshTokens(input.provider, input.ownerId);
    if (!key || lookup.kind !== 'ok' || !provider.list) {
      failed = fetch.length;
    } else {
      const remote = new Map(
        (await provider.list(lookup.tokens, BLOB_PREFIX)).map((f) => [f.name, f.remoteId]),
      );
      for (const ref of fetch) {
        if (input.isCurrent && !input.isCurrent()) break;
        const remoteId = remote.get(blobName(key, ref.hash));
        if (!remoteId) {
          skipped += 1;
          continue;
        }
        try {
          const sealed = JSON.parse(await provider.read(lookup.tokens, remoteId)) as unknown;
          const bytes =
            typeof sealed === 'string' ? openFile(key, input.ownerId, ref, sealed) : null;
          if (!bytes) skipped += 1;
          // Checked again right before writing: never overwrite a file that appeared meanwhile.
          else if (input.files.exists(ref.path)) continue;
          else {
            await input.files.write(ref.path, bytes);
            restored += 1;
          }
        } catch {
          failed += 1;
        }
      }
    }
    // Documents come back with their names and slots, only where the file is here.
    if (input.body.docIndex) {
      const here = (pid: string, d: { id: string; mime: string }) =>
        input.files.exists(`property-docs/${pid}/${docFileName(d)}`);
      await input.files.writeDocIndex(
        mergeDocIndex(await input.files.readDocIndex(), input.body.docIndex, here),
      );
    }
  } catch (error) {
    reportHandled(error, 'backup.restoreFiles');
    failed = fetch.length - restored - skipped;
  }
  // Some files could be fetched later: the next backup keeps their blobs meanwhile.
  await saveFilesRestoreOpen(input.ownerId, failed > 0).catch(() => undefined);
  return { restored, already, skipped, failed };
}

/**
 * Is there a backup file on Drive for this account? One folder lookup, nothing
 * downloaded or opened. Any doubt (offline, not linked, a failed call) is "no":
 * the restore row on Home is shown only for a backup that is really there.
 */
export async function backupExists(ownerId: string): Promise<boolean> {
  const provider = providerFor(PRIMARY_PROVIDER);
  if (!provider.isConfigured() || !(await connection()).online) return false;
  const lookup = await freshTokens(PRIMARY_PROVIDER, ownerId);
  if (lookup.kind !== 'ok') return false;
  try {
    return (await readFolder(provider, lookup.tokens, ownerId)).blob !== null;
  } catch {
    return false;
  }
}

/**
 * Does this key open the backup on Drive? `'unchecked'` when there is nothing to
 * check against (no backup, not linked, offline): the caller may accept the key,
 * because `runBackup` refuses an Extra run whose key cannot open the file.
 */
export async function keyOpensBackup(
  ownerId: string,
  key: Uint8Array,
): Promise<'opens' | 'wrong' | 'unchecked'> {
  const provider = providerFor(PRIMARY_PROVIDER);
  if (!provider.isConfigured()) return 'unchecked';
  try {
    const lookup = await freshTokens(PRIMARY_PROVIDER, ownerId);
    if (lookup.kind !== 'ok') return 'unchecked';
    const blob = await provider.find(lookup.tokens, backupFileName(ownerId));
    if (!blob) return 'unchecked';
    const opened = await peekExisting(provider, lookup.tokens, blob, key, ownerId);
    return opened === 'unreadable' ? 'wrong' : 'opens';
  } catch {
    return 'unchecked';
  }
}

// ──────────────────────────────────────── turning Extra protection on ──

export interface UpgradeInput {
  readonly ownerId: string;
  /** The ledger as it stands, for the case where there is nothing to re-seal. */
  readonly records: readonly SourceRecord[];
  readonly couple?: readonly BackupCouple[];
  /** Version 2 captures and tags, when the flag is on. */
  readonly bodyV2?: RunExtras;
  /** The key just minted and shown to the person. Not yet stored anywhere. */
  readonly key: Uint8Array;
  readonly isCurrent?: () => boolean;
}

export type UpgradeResult =
  | { readonly ok: true; readonly state: UpgradeState; readonly last: LastBackup }
  | { readonly ok: false; readonly refusal: BackupRefusal; readonly state: UpgradeState };

/**
 * Standard → Extra protection: re-lock the backup under a key Drive does not
 * have, and only then take Drive's copy away.
 *
 * The order *is* the promise. `tier.ts` sets out the state machine and every
 * window in it; what this function adds is the I/O the machine asks for, and
 * one decision it cannot make for itself — **what to re-seal**.
 *
 * It re-seals the *body already on Drive* whenever it can read one: that file
 * is what the person is being handed a key for, and a fresh capture of the live
 * ledger, however nearly identical, is a different thing from the backup they
 * have. When there is no file, or its body cannot be opened with any key we
 * hold, it falls back to sealing the ledger as it stands — the same bytes an
 * ordinary run would send. Either way exactly one blob leaves, under the new
 * key, marked `extra`.
 *
 * The new key goes into the keystore *before* the upload, and that is not an
 * oversight. Until the escrow file is deleted Drive still holds the old key,
 * and `keyForBackup` prefers it under Standard — so a phone that dies in this
 * window comes back holding a stale local key that the next run quietly
 * replaces from the folder. Writing the key after the upload would instead
 * leave a blob nothing on earth could open.
 */
export async function upgradeToExtra(input: UpgradeInput): Promise<UpgradeResult> {
  // Past `Confirm` already: the caller only gets here once the key has been
  // shown and the person has said they kept it.
  let state = advanceUpgrade(UPGRADE_START, 'ok');
  const stop = (refusal: BackupRefusal): UpgradeResult => ({
    ok: false,
    refusal,
    state: advanceUpgrade(state, 'failed'),
  });
  if (running) return stop('busy');
  // Claimed before the first await, so AutoBackup cannot race a Standard write
  // over the Extra blob while this upgrade is still resealing it.
  running = true;
  const provider = providerFor(PRIMARY_PROVIDER);

  try {
    if (input.isCurrent && !input.isCurrent()) return stop('auth');
    if (!provider.isConfigured()) return stop('not-configured');

    const net = await connection();
    if (input.isCurrent && !input.isCurrent()) return stop('auth');
    if (!net.online) return stop('offline');

    const lookup = await freshTokens(PRIMARY_PROVIDER, input.ownerId);
    if (input.isCurrent && !input.isCurrent()) return stop('auth');
    if (lookup.kind !== 'ok') return stop(lookup.kind === 'auth' ? 'auth' : 'not-connected');
    const tokens = lookup.tokens;

    const folder = await readFolder(provider, tokens, input.ownerId);

    // What is going back up: the body already there, or the ledger in hand.
    let body: BackupBody | null = null;
    if (folder.blob) {
      const envelope: BackupFile = parseFile(await provider.read(tokens, folder.blob.remoteId));
      const oldKey =
        (folder.escrow ? await openEscrow(provider, tokens, folder.escrow) : null) ??
        (await loadRecoveryKey(input.ownerId));
      if (oldKey) {
        try {
          body = parseBody(
            openBackup(oldKey, envelope.sealed, backupAad(input.ownerId)),
            input.ownerId,
          );
        } catch (error) {
          // A body this build refuses is somebody's file to keep, never to swap for the live ledger.
          if (error instanceof BackupBodyRefusedError) return stop('would-overwrite');
          // Unreadable with every key we have. Nothing is lost by sending the
          // live ledger instead — it is where those records came from — and
          // refusing here would strand somebody on Standard over a file that
          // was already beyond saving.
          body = null;
        }
      }
    }
    // File blobs are named and sealed under the old key, which Extra protection is
    // about to take out of the folder. The body goes up without them; the next
    // backup re-sends them under the new key and sweeps the old blobs.
    const outgoing = body
      ? { ...body, files: undefined, docIndex: undefined }
      : buildBody(input.ownerId, input.records, new Date(), input.couple, [], {}, input.bodyV2);

    // The keystore, before the network. See the note in the doc comment.
    await saveRecoveryKey(input.ownerId, input.key);

    const sealed = sealBackup(
      input.key,
      backupNonce(),
      serializeBody(outgoing, !!input.bodyV2),
      backupAad(input.ownerId),
    );
    const content = JSON.stringify(buildFile(sealed, outgoing.createdAt, BackupTier.Extra));
    // Staged like an ordinary run: a kill mid-upload must not truncate the only blob.
    const blobName = backupFileName(input.ownerId);
    const stagingName = `${blobName}.pending`;
    const abandoned = await provider.find(tokens, stagingName);
    if (abandoned) await provider.remove(tokens, abandoned.remoteId);
    const staged = await provider.put(tokens, stagingName, content, null);
    let stored: CloudFile;
    let committed = false;
    try {
      if ((await provider.read(tokens, staged.remoteId)) !== content) {
        throw new Error('Backup verification failed');
      }
      if (!provider.commit) throw new Error('Backup provider cannot commit safely');
      stored = await provider.commit(tokens, staged.remoteId, blobName);
      committed = true;
    } finally {
      if (!committed) await provider.remove(tokens, staged.remoteId).catch(() => undefined);
    }
    if (folder.blob) await provider.remove(tokens, folder.blob.remoteId).catch(() => undefined);
    state = advanceUpgrade(state, 'ok');

    // The tier is now true of the file, so it is written down before the escrow
    // delete rather than after: somebody who closes the app here is on Extra,
    // and the file left in the folder opens nothing.
    //
    // Its failure must not travel. This is AsyncStorage, it can throw, and
    // everything above it has already happened — the blob is re-sealed under the
    // new key and the keystore holds that key. Letting it out of here would put
    // the screen's "could not be turned on, your backup is unchanged" in front
    // of somebody whose backup very much did change, and anyone who believed
    // that sentence and discarded the key would have lost it. The local tier
    // being briefly wrong is survivable — `keyForRun` now reads the blob's own
    // tier when the escrow is gone, which is exactly this state — and the next
    // read of the settings writes it again.
    await saveTier(input.ownerId, BackupTier.Extra).catch((error: unknown) =>
      reportHandled(error, 'backup.upgrade.saveTier'),
    );

    if (folder.escrow && mayClearEscrow(state)) {
      try {
        await provider.remove(tokens, folder.escrow.remoteId);
        state = advanceUpgrade(state, 'ok');
      } catch (error) {
        if (isAuthFailure(error)) throw error;
        // Recorded as a stage failure, not as a failed upgrade: the blob is
        // already sealed under a key Google does not hold, which is the whole
        // promise. Every later Extra run sweeps for the file again.
        state = advanceUpgrade(state, 'failed');
      }
    } else {
      state = advanceUpgrade(state, 'ok');
    }

    return {
      ok: true,
      state,
      last: {
        at: Date.now(),
        size: stored.size > 0 ? stored.size : content.length,
        records: outgoing.records.length,
      },
    };
  } catch (error) {
    if (isAuthFailure(error)) {
      await clearTokens(PRIMARY_PROVIDER, input.ownerId).catch(() => undefined);
      return stop('auth');
    }
    // Anything else is a transport failure. Nothing on Drive changed — the
    // escrowed key is still there, the blob is still the one it opens, and the
    // account is still Standard — so it goes up to the caller to be laundered
    // into a sentence and offered another go.
    throw error;
  } finally {
    running = false;
  }
}
