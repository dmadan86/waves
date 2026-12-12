/**
 * The mailbox client: the server holds sealed messages only until the receiving
 * phone fetches them, then deletes them (`group_mailbox`).
 *
 * Wire format of one row's `ciphertext`: `[msgId length: 1 byte][msgId: ASCII][sealed]`.
 * The msgId is in the clear because the receiver needs it to rebuild the AAD
 * (`groupId|senderDevice|recipientDevice|msgId`); tampering with it fails the open.
 */

import { backoffMs, e2ee } from '@waves/core';

import { base64ToBytes, bytesToBase64 } from '@/sync/rowCipher';
import type { E2eeCounterRow, E2eeOutboxRow } from '@/sync/store';

import { DeviceKeyPersistenceError, fromBytea, toBytea } from './deviceKey';
import {
  diffDevices,
  removedDevices,
  memoryMeta,
  NoticeStore,
  type KnownDevice,
  type Meta,
  type DeviceStatus,
  isDeviceRevoked,
  markDeviceRevoked,
} from './deviceNotice';
import {
  snapshotOps,
  type E2eeSpace,
  type FormerMembers,
  type Incoming,
  type OutboxMsg,
} from './space';

/** The slice of the Supabase client this uses, so tests can stand in a fake server. */
export interface MailClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>;
  from(table: string): any;
}

export interface MailboxDeps {
  client: MailClient;
  space: E2eeSpace;
  outbox: {
    readE2eeOutbox(): Promise<E2eeOutboxRow[]>;
    deleteE2eeOutbox(ids: readonly string[]): Promise<void>;
    updateE2eeOutbox(row: E2eeOutboxRow): Promise<void>;
    readE2eeCounters(): Promise<E2eeCounterRow[]>;
    writeE2eeCounters(rows: readonly E2eeCounterRow[]): Promise<void>;
  };
  keys: {
    pair(): Promise<e2ee.DeviceKeyPair>;
    openPair?<T>(open: (pair: e2ee.DeviceKeyPair) => T): Promise<T>;
    deviceId(): Promise<string>;
  };
  /** The couple/home groups this account is in right now (from the sync mirror). */
  groups?(): readonly string[];
  /** Display name of a group, kept on its read-only copy once the phone leaves it. */
  groupName?(groupId: string): string;
  /** Who is in a group (names and left flags), kept on its read-only copy. */
  groupMembers?(groupId: string): FormerMembers | undefined;
  /** Current member roles, used only to seed the signed directory on first v3 adoption. */
  directoryMembers?(
    groupId: string,
  ): readonly { memberId: string; admin: boolean; active: boolean }[];
  /** Small durable key-value (last fetch, last ask, known devices, notices). In memory when absent. */
  meta?: Meta;
  randomBytes(length: number): Uint8Array;
  now(): number;
  report(error: unknown, where: string): void;
  /** False means this account/device has been removed or revoked server-side. */
  deviceStatus?: DeviceStatus;
  /** Session/generation guard supplied by runtime. */
  isCurrent?: () => boolean;
  /** Stable operation scope; unlike isCurrent this must not follow a later session. */
  captureCurrent?: () => () => boolean;
  /** Current profile for refusing rows created by a different account. */
  owner?: () => string | null;
  /** Remote opt-in; absent or unresolved keeps the legacy wire format. */
  v3Enabled?: () => Promise<boolean>;
  /** Signed group membership epoch, defaulting to the grandfathered baseline. */
  groupEpoch?: (groupId: string) => Promise<number>;
}

interface GroupDevice {
  deviceId: string;
  memberId: string;
  profileId?: string;
  publicKey: Uint8Array;
  kv: 2 | 3;
  sigKey?: Uint8Array;
}

const DEVICES_TTL_MS = 60_000;
const MAX_ITEMS_PER_CALL = 200;
const MAX_CALL_BYTES = 480 * 1024;
const FETCH_PAGE = 200;
/** The server purges unfetched mail after 30 days, so a phone away that long must ask for a snapshot. */
const STALE_MS = 30 * 24 * 3_600_000;
/** How often this phone tells the server it is alive (the server drops phones unseen for 30 days). */
const SEEN_GAP_MS = 3_600_000;
/** Leave five days for clock skew and network recovery before SQL receipt cleanup. */
const OUTBOX_MAX_AGE_MS = 25 * 24 * 3_600_000;
/** One snapshot per requester per hour, and one request per group per hour. */
const RESYNC_GAP_MS = 3_600_000;
/** Pads the msgId while chunking: room for the real id and the `to` field the answer adds. */
const CHUNK_PAD = 'x'.repeat(160);
/** Exact bytes this message takes on the server: frame byte + msgId + nonce + tag + plaintext. */
// Versioned frame: 3-byte header + 36-byte sender device id + msgId + nonce/tag; `seal` adds kv 2.
const wireSize = (pt: e2ee.Plaintext): number =>
  3 +
  36 +
  utf8.encode(pt.msgId).length +
  67 + // v3 prefix, epoch/counter, ephemeral key and nonce
  64 + // sender signature
  utf8.encode(e2ee.encodeJson({ ...pt, kv: pt.kv ?? 2 })).length;
const fits = (pt: e2ee.Plaintext): boolean => wireSize(pt) <= e2ee.MAX_MESSAGE_BYTES;

const utf8 = new TextEncoder();
export const pairCacheKey = (ownDeviceId: string, peerDeviceId: string, kv: string): string =>
  `${kv}:${ownDeviceId}:${peerDeviceId}`;
class TransientMailboxError extends Error {
  constructor(readonly cause: unknown) {
    super('e2ee: transient mailbox dependency failure');
  }
}

/** The server refused because this account is not (or no longer) in the group. */
function isNotMember(error: unknown): boolean {
  const cause = (error as TransientMailboxError).cause ?? error;
  const text = `${String((cause as { message?: unknown })?.message ?? '')} ${String(
    (cause as { code?: unknown })?.code ?? '',
  )}`.toLowerCase();
  return text.includes('not a member') || text.includes('not_member');
}

async function metaRead(meta: Meta, key: string): Promise<string | null> {
  try {
    return await meta.get(key);
  } catch (error) {
    throw new TransientMailboxError(error);
  }
}
async function metaWrite(meta: Meta, key: string, value: string): Promise<void> {
  try {
    await meta.set(key, value);
  } catch (error) {
    throw new TransientMailboxError(error);
  }
}

/** Halve a message until each part fits; a single op that still does not is returned alone. */
function splitToFit(pt: e2ee.Plaintext): e2ee.Plaintext[] {
  if (fits(pt) || pt.ops.length < 2) return [pt];
  const mid = pt.ops.length >> 1;
  return [
    ...splitToFit({ ...pt, msgId: `${pt.msgId}.a`, ops: pt.ops.slice(0, mid) }),
    ...splitToFit({ ...pt, msgId: `${pt.msgId}.b`, ops: pt.ops.slice(mid) }),
  ];
}

function frame(msgId: string, sealed: Uint8Array, senderDevice?: string): Uint8Array {
  const id = utf8.encode(msgId);
  const sender = senderDevice ? utf8.encode(senderDevice) : null;
  if (sender && (sender.length > 255 || id.length > 255)) throw new Error('e2ee: bad frame');
  if (sender) {
    const out = new Uint8Array(3 + sender.length + id.length + sealed.length);
    out[0] = 0; // Versioned header; legacy frames begin with a nonzero msgId length.
    out[1] = sender.length;
    out.set(sender, 2);
    out[2 + sender.length] = id.length;
    out.set(id, 3 + sender.length);
    out.set(sealed, 3 + sender.length + id.length);
    return out;
  }
  const out = new Uint8Array(1 + id.length + sealed.length);
  out[0] = id.length;
  out.set(id, 1);
  out.set(sealed, 1 + id.length);
  return out;
}

function unframe(bytes: Uint8Array): { msgId: string; sealed: Uint8Array; senderDevice?: string } {
  if (bytes[0] === 0) {
    const senderLength = bytes[1] ?? 0;
    const idOffset = 2 + senderLength;
    const idLength = bytes[idOffset] ?? 0;
    if (!senderLength || !idLength || bytes.length < idOffset + 1 + idLength)
      throw new Error('e2ee: bad frame');
    return {
      senderDevice: new TextDecoder().decode(bytes.subarray(2, idOffset)),
      msgId: new TextDecoder().decode(bytes.subarray(idOffset + 1, idOffset + 1 + idLength)),
      sealed: bytes.subarray(idOffset + 1 + idLength),
    };
  }
  const n = bytes[0] ?? 0;
  if (n === 0 || bytes.length < 1 + n) throw new Error('e2ee: bad frame');
  return {
    msgId: new TextDecoder().decode(bytes.subarray(1, 1 + n)),
    sealed: bytes.subarray(1 + n),
  };
}

export function createMailbox(deps: MailboxDeps) {
  const { client, space, outbox, keys } = deps;
  const meta = deps.meta ?? memoryMeta();
  const notices = new NoticeStore(meta);
  /** The server says this phone is not in the group: keep a read-only former copy and stop polling it. */
  const leaveGroup = (groupId: string, isCurrent: () => boolean): Promise<void> =>
    space
      .retire(groupId, deps.groupName?.(groupId) ?? '', isCurrent, deps.groupMembers?.(groupId))
      .catch(() => undefined);
  /** Groups to keep up: a group retired to a read-only former copy is no longer polled. */
  const liveGroups = (): string[] => {
    const live = new Set(space.liveGroupIds());
    return (deps.groups?.() ?? []).filter((g) => live.has(g) || !space.hasFormer(g));
  };
  const answered = new Map<string, number>();
  const parts = new Map<string, Set<number>>();
  const directoryFresh = new Set<string>();
  let housekeepingStreak = 0;
  const devicesCache = new Map<string, { at: number; list: GroupDevice[] }>();
  const pairKeys = new Map<string, Uint8Array>();
  const directories = new Map<string, e2ee.Directory>();
  const directoryListeners = new Set<(groupId: string, kind: string) => void>();
  const attempts = new Map<string, { n: number; next: number }>();
  let flushing: Promise<void> | null = null;
  let flushAgain = false;
  const reported = new Set<string>();
  const isCurrent = (): boolean => deps.isCurrent?.() ?? true;
  const captureCurrent = (): (() => boolean) => deps.captureCurrent?.() ?? isCurrent;
  const fixedPayloadError = (): e2ee.E2eeError => new e2ee.E2eeError('E2EE_DECODE_FAILED');

  async function v3IsEnabled(): Promise<boolean> {
    if (!deps.v3Enabled) return false;
    try {
      return await deps.v3Enabled();
    } catch (error) {
      throw new TransientMailboxError(error);
    }
  }

  const directoryStateJson = (directory: e2ee.Directory): string =>
    JSON.stringify(directory.exportState(), (_key, value) =>
      value instanceof Uint8Array ? { __bytes: Array.from(value) } : value,
    );
  async function persistQueuedControlOps(row: E2eeOutboxRow): Promise<void> {
    const ops = (row.msg as OutboxMsg).plaintext.ops;
    for (const value of ops) {
      if (!value || typeof value !== 'object' || (value as { op?: unknown }).op !== 'control')
        continue;
      const encoded = (value as { signed?: unknown }).signed;
      if (!encoded || typeof encoded !== 'object') continue;
      const signed = JSON.parse(JSON.stringify(encoded), (_key, item) =>
        item && typeof item === 'object' && typeof item.__base64 === 'string'
          ? base64ToBytes(item.__base64)
          : item,
      ) as e2ee.SignedDirectoryOp;
      const directory = await directoryFor(row.groupId, await groupDevices(row.groupId, false));
      const staged = e2ee.Directory.restore(row.groupId, directory.exportState());
      if (!staged.apply(signed, deps.now())) continue;
      await metaWrite(meta, `directory:${row.groupId}`, directoryStateJson(staged));
      await metaWrite(meta, `directory-seen:${row.groupId}`, String(deps.now()));
      directories.set(row.groupId, staged);
      directoryListeners.forEach((listener) => listener(row.groupId, signed.kind));
    }
  }
  async function directoryFor(groupId: string, devices?: GroupDevice[]): Promise<e2ee.Directory> {
    const cached = directories.get(groupId);
    if (cached) return cached;
    const raw = await metaRead(meta, `directory:${groupId}`);
    if (raw) {
      const state = JSON.parse(raw, (_key, value) =>
        value && typeof value === 'object' && Array.isArray(value.__bytes)
          ? Uint8Array.from(value.__bytes)
          : value,
      ) as ReturnType<e2ee.Directory['exportState']>;
      const restored = e2ee.Directory.restore(groupId, state);
      directories.set(groupId, restored);
      return restored;
    }
    const directory = new e2ee.Directory(groupId);
    if (devices && (await v3IsEnabled())) {
      const eligible: GroupDevice[] = [];
      for (const d of devices) {
        if (d.kv !== 3 || !d.sigKey) continue;
        // Server data may never replace a key this phone already pinned or verified.
        const pin = await metaRead(meta, `sigpin:${groupId}:${d.deviceId}`);
        if (pin && pin !== toBytea(d.sigKey)) {
          await metaWrite(meta, `sigquarantine:${groupId}:${d.deviceId}`, 'sender-key-changed');
          reportOnce(new Error('e2ee: sender key changed'), 'e2ee.sender.key-change');
          continue;
        }
        eligible.push(d);
      }
      if (eligible.length) {
        directory.adopt(
          (await deps.groupEpoch?.(groupId)) ?? 0,
          deps.directoryMembers?.(groupId) ?? [],
          eligible.map((d) => ({
            deviceId: d.deviceId,
            memberId: d.memberId,
            x25519Key: d.publicKey,
            sigKey: d.sigKey!,
            kv: 3 as const,
          })),
        );
        await metaWrite(meta, `directory:${groupId}`, directoryStateJson(directory));
        await metaWrite(meta, `directory-seen:${groupId}`, String(deps.now()));
      }
    }
    directories.set(groupId, directory);
    return directory;
  }

  async function revoked(current = isCurrent): Promise<boolean> {
    const id = await keys.deviceId();
    if (!current()) return true;
    const wasRevoked = await isDeviceRevoked(meta, id);
    if (!current() || wasRevoked) return true;
    if (deps.deviceStatus && !(await deps.deviceStatus(id))) {
      if (!current()) return true;
      await markDeviceRevoked(meta, id);
      return true;
    }
    return false;
  }

  const reportOnce = (error: unknown, where: string): void => {
    if (reported.has(where)) return;
    reported.add(where);
    deps.report(error, where);
  };

  async function groupDevices(
    groupId: string,
    force = false,
    current = captureCurrent(),
  ): Promise<GroupDevice[]> {
    if (!current()) return [];
    const hit = devicesCache.get(groupId);
    if (!force && hit && deps.now() - hit.at < DEVICES_TTL_MS) return hit.list;
    let response: { data: unknown; error: unknown };
    try {
      response = await client.rpc('waves_group_devices', { p_group_id: groupId });
    } catch (error) {
      throw new TransientMailboxError(error);
    }
    if (!current()) return [];
    // A successful refresh is the revocation boundary for remembered sender keys.
    // Persist it before processing rows so only mail created earlier can use that key.
    const previous = hit?.list;
    const { data, error } = response;
    if (error) throw new TransientMailboxError(error);
    let list: GroupDevice[];
    try {
      if (!Array.isArray(data)) throw new Error('e2ee: invalid device directory response');
      list = (
        data as {
          device_id: string;
          member_id: string;
          profile_id?: string;
          public_key: string;
          kv?: number;
          sig_key?: string | null;
        }[]
      ).map((d) => ({
        deviceId: d.device_id,
        memberId: d.member_id,
        ...(d.profile_id ? { profileId: d.profile_id } : {}),
        publicKey: fromBytea(d.public_key),
        kv: d.kv === 3 && d.sig_key ? 3 : 2,
        ...(d.kv === 3 && d.sig_key ? { sigKey: fromBytea(d.sig_key) } : {}),
      }));
    } catch (cause) {
      throw new TransientMailboxError(cause);
    }
    let oldRaw: string | null;
    try {
      oldRaw = await meta.get(`devices:${groupId}`);
    } catch (cause) {
      throw new TransientMailboxError(cause);
    }
    if (!current()) return [];
    const oldDevices = previous ?? (oldRaw ? (JSON.parse(oldRaw) as KnownDevice[]) : null);
    if (oldDevices) {
      const present = new Set(list.map((d) => d.deviceId));
      for (const old of oldDevices) {
        if (!present.has(old.deviceId)) {
          const key = `sender:${groupId}:${old.deviceId}:removedAt`;
          let removedAt: string | null;
          try {
            removedAt = await meta.get(key);
          } catch (cause) {
            throw new TransientMailboxError(cause);
          }
          if (!current()) return [];
          if (removedAt === null || removedAt === '') {
            try {
              await meta.set(key, String(deps.now()));
            } catch (cause) {
              throw new TransientMailboxError(cause);
            }
          }
          if (!current()) return [];
        }
      }
    }
    // Publish to the cache only once every binding is durable, so a failed write is retried.
    for (const device of list) {
      if (!current()) return [];
      const removedAtKey = `sender:${groupId}:${device.deviceId}:removedAt`;
      const wasRemoved = await metaRead(meta, removedAtKey);
      if (wasRemoved !== null) await metaWrite(meta, removedAtKey, '');
      if (wasRemoved) {
        // Back in the group after a removal: its next snapshot request must be answered.
        answered.delete(`${device.deviceId}|${groupId}`);
        await metaWrite(meta, `answer:${device.deviceId}|${groupId}`, '');
      }
      if (!current()) return [];
      await rememberSender(groupId, device, current);
    }
    if (!current()) return [];
    devicesCache.set(groupId, { at: deps.now(), list });
    return list;
  }

  async function keyFor(peer: GroupDevice): Promise<Uint8Array> {
    let ownId: string;
    try {
      ownId = await keys.deviceId();
    } catch (error) {
      throw new TransientMailboxError(error);
    }
    let device: e2ee.DeviceKeyPair;
    try {
      device = await keys.pair();
    } catch (error) {
      throw new TransientMailboxError(error);
    }
    const identity = (key: Uint8Array) =>
      Array.from(key, (b) => b.toString(16).padStart(2, '0')).join('');
    const cacheKey = `${pairCacheKey(ownId, peer.deviceId, 'v2')}:${identity(device.publicKey)}:${identity(peer.publicKey)}`;
    const cached = pairKeys.get(cacheKey);
    if (cached) return cached;
    const key = e2ee.pairKey(device.privateKey, peer.publicKey);
    pairKeys.set(cacheKey, key);
    return key;
  }

  async function rememberSender(
    groupId: string,
    device: GroupDevice,
    current = captureCurrent(),
  ): Promise<void> {
    if (!current()) return;
    await metaWrite(
      meta,
      `sender:${groupId}:${device.deviceId}`,
      JSON.stringify({
        memberId: device.memberId,
        ...(device.profileId ? { profileId: device.profileId } : {}),
        publicKey: toBytea(device.publicKey),
        kv: device.kv,
        ...(device.sigKey ? { sigKey: toBytea(device.sigKey) } : {}),
      }),
    );
  }

  async function rememberedSender(
    groupId: string,
    deviceId: string,
  ): Promise<GroupDevice | undefined> {
    const raw = await metaRead(meta, `sender:${groupId}:${deviceId}`);
    if (!raw) return undefined;
    const value = JSON.parse(raw) as {
      memberId: string;
      profileId?: string;
      publicKey: string;
      kv?: number;
      sigKey?: string;
    };
    return {
      deviceId,
      memberId: value.memberId,
      ...(value.profileId ? { profileId: value.profileId } : {}),
      publicKey: fromBytea(value.publicKey),
      kv: value.kv === 3 && value.sigKey ? 3 : 2,
      ...(value.kv === 3 && value.sigKey ? { sigKey: fromBytea(value.sigKey) } : {}),
    };
  }

  function stableDeliveryId(
    sender: string,
    recipient: string,
    msgId: string,
    part: number,
  ): string {
    // Four independently seeded 32-bit FNV lanes produce a deterministic 128-bit UUID body.
    const input = `${sender}|${recipient}|${msgId}|${part}`;
    const lanes = [2166136261, 2246822519, 3266489917, 668265263].map((seed) => {
      let h = seed;
      for (const c of input) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      return (h >>> 0).toString(16).padStart(8, '0');
    });
    const hex =
      lanes.join('').slice(0, 12) +
      '4' +
      lanes.join('').slice(13, 16) +
      '8' +
      lanes.join('').slice(17, 20) +
      lanes.join('').slice(20, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  type SendResult = 'sent' | 'wait';

  /** Seal one outbox message for every other device in the group and hand it to the server. */
  async function sendOne(row: E2eeOutboxRow, current = isCurrent): Promise<SendResult> {
    const isCurrent = current;
    if (!isCurrent() || (await revoked(isCurrent)) || !isCurrent()) return 'wait';
    const msg = row.msg as OutboxMsg;
    const me = await keys.deviceId();
    if (!isCurrent()) return 'wait';
    // Always seal to the partner's CURRENT devices: refresh once per flush, not on the 60s cache.
    const refresh = !directoryFresh.has(row.groupId);
    directoryFresh.add(row.groupId);
    const serverDevices = await groupDevices(row.groupId, refresh, isCurrent);
    const enabled = (await deps.v3Enabled?.().catch(() => false)) ?? false;
    const directory = enabled ? await directoryFor(row.groupId, serverDevices) : null;
    if (directory?.hasAdopted()) {
      const lastSeen = Number((await metaRead(meta, `directory-seen:${row.groupId}`)) ?? 0);
      if (e2ee.membershipIsStale(lastSeen, deps.now(), true)) {
        // An unsigned device-list refresh cannot prove membership freshness. Advance the
        // signed directory with a same-key rotation so peers can authenticate catch-up.
        const own = directory.getDevice(me);
        const pair = await keys.pair();
        if (own?.active && own.trusted) {
          const op = e2ee.signDirectoryOp(
            {
              kind: 'key_rotate',
              deviceId: me,
              x25519Key: pair.publicKey,
              sigKey: e2ee.signingPublicKey(pair.privateKey),
              kv: 3,
            },
            row.groupId,
            directory.epoch + 1,
            me,
            pair.privateKey,
          );
          const encode = (value: unknown): unknown =>
            value instanceof Uint8Array
              ? { __base64: bytesToBase64(value) }
              : Array.isArray(value)
                ? value.map(encode)
                : value && typeof value === 'object'
                  ? Object.fromEntries(
                      Object.entries(value).map(([key, item]) => [key, encode(item)]),
                    )
                  : value;
          const encoded = encode(op);
          const staged = e2ee.Directory.restore(row.groupId, directory.exportState());
          if (staged.apply(op, deps.now())) {
            await space.queue(row.groupId, [{ op: 'control', signed: encoded }]);
            await metaWrite(meta, `directory:${row.groupId}`, directoryStateJson(staged));
            await metaWrite(meta, `directory-seen:${row.groupId}`, String(deps.now()));
            directories.set(row.groupId, staged);
            directoryListeners.forEach((listener) => listener(row.groupId, op.kind));
          }
        }
        return 'wait';
      }
    }
    const removalTargets = new Set(
      msg.plaintext.ops.flatMap((op) => {
        if (!op || typeof op !== 'object' || (op as { op?: unknown }).op !== 'control') return [];
        const signed = (op as { signed?: { kind?: unknown; memberId?: unknown } }).signed;
        if (signed?.kind !== 'member_remove' || typeof signed.memberId !== 'string') return [];
        return serverDevices
          .filter((device) => device.memberId === signed.memberId)
          .map((device) => device.deviceId);
      }),
    );
    const recipients = serverDevices
      .filter((d) => d.deviceId !== me && (msg.to === undefined || d.deviceId === msg.to))
      .filter(
        (d) =>
          !enabled ||
          (d.kv < 3 && !removalTargets.has(d.deviceId)) ||
          !!directory?.canSend(d.deviceId, true) ||
          removalTargets.has(d.deviceId),
      );
    if (!isCurrent()) return 'wait';
    // Nobody to tell yet (the partner has not set up): keep it for when they do.
    // A targeted resync answer is obsolete once that device leaves the directory.
    if (recipients.length === 0) {
      if (!msg.to) return 'wait';
      return serverDevices.some((device) => device.deviceId === msg.to) ? 'wait' : 'sent';
    }
    const parts = splitToFit(msg.plaintext);
    if (parts.some((p) => !fits(p))) {
      deps.report(new Error('e2ee: record too large to send'), 'e2ee.send.tooLarge');
      return 'wait';
    }
    let first = true;
    const delivered = new Set<string>(
      (msg as OutboxMsg & { delivered?: string[] }).delivered ?? [],
    );
    const deliveryIds: Record<string, string> = { ...((msg as OutboxMsg).deliveryIds ?? {}) };
    for (let partIndex = 0; partIndex < parts.length; partIndex++)
      for (const recipient of recipients) {
        const key = `${partIndex}:${recipient.deviceId}`;
        deliveryIds[key] ??= stableDeliveryId(
          me,
          recipient.deviceId,
          parts[partIndex]!.msgId,
          partIndex,
        );
      }
    if (JSON.stringify(deliveryIds) !== JSON.stringify((msg as OutboxMsg).deliveryIds ?? {})) {
      if (!isCurrent()) return 'wait';
      await outbox.updateE2eeOutbox({ ...row, msg: { ...msg, deliveryIds } });
      if (!isCurrent()) return 'wait';
    }
    for (let partIndex = 0; partIndex < parts.length; partIndex++) {
      const part = parts[partIndex]!;
      const items: { recipient_device: string; ciphertext: string; delivery_id: string }[] = [];
      const partIsRemoval = part.ops.some(
        (op) =>
          op &&
          typeof op === 'object' &&
          (op as { op?: unknown }).op === 'control' &&
          (op as { signed?: { kind?: unknown } }).signed?.kind === 'member_remove',
      );
      let partCounter: number | undefined; // one fresh counter per send attempt of this part
      for (const r of recipients) {
        if (removalTargets.has(r.deviceId) && !partIsRemoval) continue;
        if (delivered.has(`${r.deviceId}:${partIndex}`)) continue;
        try {
          const aad = {
            groupId: row.groupId,
            senderDevice: me,
            recipientDevice: r.deviceId,
            msgId: part.msgId,
          };
          const own = await keys.pair();
          const approved = enabled && r.kv >= 3 ? directory?.getDevice(r.deviceId) : undefined;
          if (
            enabled &&
            r.kv >= 3 &&
            (!approved ||
              (!approved.active && !partIsRemoval) ||
              !approved.trusted ||
              toBytea(approved.x25519Key) !== toBytea(r.publicKey) ||
              !r.sigKey ||
              toBytea(approved.sigKey) !== toBytea(r.sigKey))
          )
            throw new TransientMailboxError(
              new Error('e2ee: recipient key is not directory-approved'),
            );
          const sealed =
            enabled && r.kv >= 3 && r.sigKey
              ? e2ee.seal3(
                  part,
                  aad,
                  msg.signingSeed ?? own.privateKey,
                  approved!.x25519Key,
                  await (async () => {
                    const control = part.ops.find(
                      (op) =>
                        op && typeof op === 'object' && (op as { op?: unknown }).op === 'control',
                    ) as { signed?: { epoch?: number } } | undefined;
                    return control?.signed?.epoch !== undefined
                      ? Math.max(0, control.signed.epoch - 1)
                      : (directory?.epoch ?? (await deps.groupEpoch?.(row.groupId)) ?? 0);
                  })(),
                  (partCounter ??= await nextCounter(row.groupId)),
                  deps.randomBytes,
                )
              : e2ee.seal(await keyFor(r), part, aad, deps.randomBytes(24));
          if (!isCurrent()) return 'wait';
          items.push({
            recipient_device: r.deviceId,
            ciphertext: bytesToBase64(frame(part.msgId, sealed, me)),
            delivery_id: deliveryIds[`${partIndex}:${r.deviceId}`]!,
          });
        } catch (error) {
          reportOnce(error, 'e2ee.send.seal');
        }
      }
      if (items.length === 0) continue;
      const batches: (typeof items)[] = [];
      let batch: typeof items = [];
      let bytes = 0;
      for (const item of items) {
        const size = Math.floor((item.ciphertext.length * 3) / 4);
        if (size > MAX_CALL_BYTES) {
          await meta.set(
            `outbox-failed:${row.groupId}`,
            JSON.stringify({ at: deps.now(), reason: 'item-too-large' }),
          );
          await outbox.deleteE2eeOutbox([row.id]);
          reportOnce(new Error('e2ee: item exceeds mailbox call limit'), 'e2ee.send.tooLarge');
          return 'sent';
        }
        if (batch.length >= MAX_ITEMS_PER_CALL || bytes + size > MAX_CALL_BYTES) {
          batches.push(batch);
          batch = [];
          bytes = 0;
        }
        batch.push(item);
        bytes += size;
      }
      if (batch.length) batches.push(batch);
      for (const chunk of batches) {
        const { error } = await client.rpc('waves_mailbox_send', {
          p_group_id: row.groupId,
          p_sender_device: me,
          p_items: chunk,
          p_event_id: msg.plaintext.msgId,
          // Only the first call of a message may notify, or one rent entry pings twice.
          p_hint: first ? msg.hint : null,
        });
        if (!isCurrent()) return 'wait';
        if (error) throw error;
        for (const item of chunk) delivered.add(`${item.recipient_device}:${partIndex}`);
        if (!isCurrent()) return 'wait';
        await outbox.updateE2eeOutbox({
          ...row,
          msg: { ...msg, deliveryIds, delivered: [...delivered] },
        });
        if (!isCurrent()) return 'wait';
        first = false;
      }
    }
    return parts.every((_, partIndex) =>
      recipients.every((recipient) => delivered.has(`${recipient.deviceId}:${partIndex}`)),
    )
      ? 'sent'
      : 'wait';
  }

  async function runOutbox(): Promise<void> {
    const isCurrent = captureCurrent();
    directoryFresh.clear();
    const rows = (await outbox.readE2eeOutbox()).sort((a, b) => {
      const control = (row: E2eeOutboxRow) =>
        (row.msg as OutboxMsg).plaintext.ops.some(
          (op) => op && typeof op === 'object' && (op as { op?: unknown }).op === 'control',
        );
      return Number(control(b)) - Number(control(a));
    });
    if (!isCurrent() || (await revoked(isCurrent)) || !isCurrent()) return;
    const blockedGroups = new Set<string>();
    for (const row of rows) {
      if (blockedGroups.has(row.groupId)) continue;
      const owner = (row.msg as OutboxMsg).owner;
      if (owner !== undefined && owner !== (deps.owner?.() ?? null)) {
        blockedGroups.add(row.groupId);
        continue;
      }
      if (deps.now() - Date.parse(row.createdAt) >= OUTBOX_MAX_AGE_MS) {
        if (!isCurrent()) return;
        await meta.set(
          `outbox-failed:${row.groupId}`,
          JSON.stringify({ at: deps.now(), reason: 'expired' }),
        );
        await outbox.deleteE2eeOutbox([row.id]);
        continue;
      }
      let failureRaw = await meta.get(`outbox-failed:${row.groupId}`);
      if (failureRaw?.includes('membership-lost')) {
        // A marker an older build left: a refusal now retires the group instead, so drop it.
        await meta.set(`outbox-failed:${row.groupId}`, '');
        failureRaw = null;
      }
      if (failureRaw) {
        let reason = 'unknown';
        try {
          reason = String((JSON.parse(failureRaw) as { reason?: unknown }).reason ?? reason);
        } catch {
          /* old marker */
        }
        if (reason !== 'expired') {
          blockedGroups.add(row.groupId);
          continue;
        }
      }
      if (!isCurrent()) return;
      const state = attempts.get(row.id);
      if (state && deps.now() < state.next) {
        blockedGroups.add(row.groupId);
        continue;
      }
      try {
        await persistQueuedControlOps(row);
        const result = await sendOne(row, isCurrent);
        if (!isCurrent()) return;
        if (result === 'wait') {
          blockedGroups.add(row.groupId);
          continue;
        }
        if (!isCurrent()) return;
        await outbox.deleteE2eeOutbox([row.id]);
        attempts.delete(row.id);
      } catch (error) {
        if (isNotMember(error)) {
          if (!isCurrent()) return;
          // Not reported: a handled state (a group this phone left or was removed from). Retire
          // keeps a read-only copy; the row itself is dropped so nothing sits blocked.
          await leaveGroup(row.groupId, isCurrent);
          if (!isCurrent()) return;
          await outbox.deleteE2eeOutbox([row.id]);
          attempts.delete(row.id);
          continue;
        }
        const n = (state?.n ?? 0) + 1;
        attempts.set(row.id, { n, next: deps.now() + backoffMs(n) });
        // This group's later messages remain ordered; independent groups continue.
        blockedGroups.add(row.groupId);
        reportOnce(error, `e2ee.send.retry:${row.groupId}`);
        continue;
      }
    }
  }

  /** Send what is waiting. One run at a time; a call during a run asks for one more pass. */
  function flushOutbox(): Promise<void> {
    if (flushing) {
      flushAgain = true;
      return flushing;
    }
    flushing = (async () => {
      try {
        do {
          flushAgain = false;
          await runOutbox();
        } while (flushAgain);
      } finally {
        flushing = null;
      }
    })();
    return flushing;
  }

  interface Row {
    id: string;
    group_id: string;
    sender_device_id: string | null;
    ciphertext: string;
    created_at: string;
  }

  /** Fetch my mail, merge it, then delete it from the server. */
  async function fetch(): Promise<number> {
    const isCurrent = captureCurrent();
    const me = await keys.deviceId();
    if (!isCurrent() || (await revoked(isCurrent)) || !isCurrent()) return 0;
    let applied = 0;
    const refreshed = new Set<string>();
    const asked = new Set<string>();
    const closed = new Set<string>();
    const deferredRows = new Set<string>();
    for (const g of liveGroups()) {
      const at = Number((await meta.get(`open:${g}`)) ?? 0);
      if (!isCurrent()) return applied;
      if (deps.now() - at < 24 * RESYNC_GAP_MS) asked.add(g);
    }
    for (let round = 0; round < 10; round++) {
      const res = await client
        .from('group_mailbox')
        .select('id, group_id, sender_device_id, ciphertext, created_at')
        .eq('recipient_device_id', me)
        .order('created_at', { ascending: true })
        .limit(FETCH_PAGE);
      if (!isCurrent()) return applied;
      if (res.error) throw res.error;
      const rows = (res.data ?? []) as Row[];
      if (rows.length === 0) break;

      const entries: Incoming[] = [];
      const batchCounters = new Set<string>();
      const accepted: [string, string, number][] = [];
      const answers: {
        groupId: string;
        to: string;
        rowId: string;
        reqId: string;
        requesterProfileId?: string;
        counter?: number;
      }[] = [];
      const done: string[] = [];
      for (const row of rows) {
        if (!isCurrent()) return applied;
        try {
          const framed = unframe(fromBytea(row.ciphertext));
          const senderId = framed.senderDevice ?? row.sender_device_id ?? '';
          let devices: GroupDevice[] = [];
          let directoryChecked = false;
          try {
            devices = await groupDevices(row.group_id, false, isCurrent);
            directoryChecked = true;
            if (!isCurrent()) return applied;
          } catch (error) {
            const cause = (error as TransientMailboxError).cause ?? error;
            const message =
              String((cause as { message?: unknown; code?: unknown })?.message ?? '') +
              ' ' +
              String((cause as { code?: unknown })?.code ?? '');
            const normalized = message.toLowerCase();
            if (!normalized.includes('not a member') && !normalized.includes('not_member'))
              throw error;
          }
          let sender = devices.find((d) => d.deviceId === senderId);
          if (!sender && !refreshed.has(row.group_id)) {
            refreshed.add(row.group_id);
            try {
              devices = await groupDevices(row.group_id, true, isCurrent);
              directoryChecked = true;
              if (!isCurrent()) return applied;
              sender = devices.find((d) => d.deviceId === senderId);
            } catch (error) {
              const cause = (error as TransientMailboxError).cause ?? error;
              const message =
                `${String((cause as { message?: unknown })?.message ?? '')} ${String((cause as { code?: unknown })?.code ?? '')}`.toLowerCase();
              if (!message.includes('not a member') && !message.includes('not_member')) throw error;
            }
          }
          if (!sender) {
            sender = await rememberedSender(row.group_id, senderId);
            if (!isCurrent()) return applied;
            // v3 mail never consults relay time: the signed removal cutoff (counter) decides below.
            if (sender && directoryChecked && !e2ee.isEnvelope3(framed.sealed)) {
              const removedAtRaw = await metaRead(
                meta,
                `sender:${row.group_id}:${senderId}:removedAt`,
              );
              const removedAt = removedAtRaw ? Number(removedAtRaw) : NaN;
              if (!isCurrent()) return applied;
              const createdAt = Date.parse(row.created_at);
              if (
                !Number.isFinite(removedAt) ||
                !Number.isFinite(createdAt) ||
                createdAt >= removedAt
              ) {
                await quarantine(row, 'revoked-sender', isCurrent);
                done.push(row.id);
                continue;
              }
            }
          }
          if (!sender) throw new Error('e2ee: unknown sender device');
          await rememberSender(row.group_id, sender, isCurrent);
          if (!isCurrent()) return applied;
          // A group this phone has left: its mail is not for the copy it kept.
          if (space.hasFormer(row.group_id) && !(deps.groups?.() ?? []).includes(row.group_id)) {
            await quarantine(row, 'former-group', isCurrent);
            done.push(row.id);
            continue;
          }
          const { msgId, sealed } = framed;
          const key = await keyFor(sender);
          if (!isCurrent()) return applied;
          const aad = {
            groupId: row.group_id,
            senderDevice: sender.deviceId,
            recipientDevice: me,
            msgId,
          };
          let pt: e2ee.Plaintext;
          let openedCounter: number | undefined;
          if (e2ee.isEnvelope3(sealed) && sender.kv >= 3 && sender.sigKey) {
            const enabled = await v3IsEnabled();
            if (!enabled) throw new Error('e2ee: v3 disabled');
            const pinKey = `sigpin:${row.group_id}:${sender.deviceId}`;
            const sigHex = toBytea(sender.sigKey);
            const pinned = await metaRead(meta, pinKey);
            const currentDirectory = await directoryFor(row.group_id, devices);
            const trustedKey = currentDirectory.getDevice(sender.deviceId)?.sigKey;
            // Only a key that arrived in a verified signed op may replace a pin, never server data.
            const rotationAuthorized =
              !!trustedKey &&
              toBytea(trustedKey) === sigHex &&
              currentDirectory.wasRotatedBySignedOp(sender.deviceId, sender.sigKey) &&
              currentDirectory.canSend(sender.deviceId, true);
            // A pin is a local trust decision. Never create one from the mailbox's
            // server-provided device row; the signed Directory (or its one-time
            // grandfathered baseline) must already vouch for this exact key.
            // Not vouched for by the signed Directory: the user's safety-number check is the
            // only other way in. It is bound to both devices' keys, so a swapped key clears it.
            const userVerified = await isVerified(row.group_id, sender.deviceId, devices);
            if (
              !userVerified &&
              (!trustedKey ||
                !(
                  currentDirectory.canSend(sender.deviceId, true) ||
                  currentDirectory.wasRemoved(sender.deviceId) // judged by the signed counter cutoff below
                ))
            ) {
              reportOnce(new Error('E2EE_SENDER_UNVERIFIED'), 'e2ee.sender.unverified');
              continue;
            }
            if (pinned && pinned !== sigHex) {
              if (rotationAuthorized) await metaWrite(meta, pinKey, sigHex);
              else {
                await quarantine(row, 'sender-key-changed', isCurrent);
                done.push(row.id);
                reportOnce(new Error('e2ee: sender key changed'), 'e2ee.sender.key-change');
                continue;
              }
            }
            if (
              !userVerified &&
              !rotationAuthorized &&
              trustedKey &&
              toBytea(trustedKey) !== sigHex
            ) {
              reportOnce(new Error('E2EE_SENDER_UNVERIFIED'), 'e2ee.sender.unverified');
              continue;
            }
            if (!pinned) await metaWrite(meta, pinKey, sigHex);
            let opened: e2ee.Envelope3Result;
            try {
              opened = await (keys.openPair ?? (async (open) => open(await keys.pair())))((pair) =>
                e2ee.open3(sealed, aad, {
                  recipientPrivateKey: pair!.privateKey,
                  expectedSenderSigKey: sender.sigKey!,
                  expectedEpoch: currentDirectory.epoch,
                  acceptHistoricalEpoch: (epoch, senderDevice, counter) =>
                    currentDirectory.acceptHistorical(senderDevice, epoch, counter),
                }),
              );
            } catch (error) {
              if (String((error as Error)?.message).includes('unknown newer epoch')) {
                const refreshedDevices = await groupDevices(row.group_id, true, isCurrent);
                const refreshedSender = refreshedDevices.find(
                  (d) => d.deviceId === sender!.deviceId,
                );
                if (!refreshedSender?.sigKey) throw error;
                const refreshedDirectory = await directoryFor(row.group_id, refreshedDevices);
                if (refreshedDirectory.epoch <= currentDirectory.epoch) {
                  // Signed membership progress may still be queued later in this page.
                  deferredRows.add(row.id);
                  continue;
                }
                opened = await (keys.openPair ?? (async (open) => open(await keys.pair())))(
                  (pair) =>
                    e2ee.open3(sealed, aad, {
                      recipientPrivateKey: pair!.privateKey,
                      expectedSenderSigKey: refreshedSender.sigKey!,
                      expectedEpoch: refreshedDirectory.epoch,
                      acceptHistoricalEpoch: (epoch, senderDevice, counter) =>
                        refreshedDirectory.acceptHistorical(senderDevice, epoch, counter),
                    }),
                );
              } else throw error;
            }
            pt = opened.plaintext as unknown as e2ee.Plaintext;
            openedCounter = opened.counter;
            const dirNow = await directoryFor(row.group_id, devices);
            if (
              dirNow.wasRemoved(sender.deviceId) &&
              !dirNow.acceptHistorical(sender.deviceId, opened.epoch, opened.counter)
            ) {
              done.push(row.id); // removed phone, counter above what the remover saw
              continue;
            }
            const batchKey = `${row.group_id}:${sender.deviceId}:${opened.counter}`;
            if (
              batchCounters.has(batchKey) ||
              !isFresh(await counterState(row.group_id, sender.deviceId), opened.counter)
            ) {
              done.push(row.id); // replay or reused counter: dropped silently, never applied
              continue;
            }
            batchCounters.add(batchKey);
            accepted.push([row.group_id, sender.deviceId, opened.counter]);
          } else
            try {
              if (
                sender.kv >= 3 &&
                (await metaRead(meta, `sigpin:${row.group_id}:${sender.deviceId}`))
              ) {
                if (!e2ee.acceptSenderEpoch(sender.kv, 3, 2))
                  throw new Error('e2ee: downgrade refused');
              }
              pt = e2ee.open(key, sealed, aad);
            } catch (error) {
              if (!(error instanceof e2ee.E2eeError) || error.code !== 'E2EE_DECODE_FAILED')
                throw error;
              pt = await (keys.openPair ?? (async (open) => open(await keys.pair())))((pair) =>
                e2ee.open(e2ee.pairKeyV1(pair.privateKey, sender!.publicKey), sealed, aad),
              );
            }
          if (!isCurrent()) return applied;
          if (pt.msgId !== msgId) throw new Error('e2ee: msgId mismatch');
          if (!Array.isArray(pt.ops) || typeof pt.msgId !== 'string') throw fixedPayloadError();
          const rawOps = Array.isArray(pt.ops) ? (pt.ops as unknown[]) : [];
          const v3 = e2ee.isEnvelope3(sealed);
          if (v3) {
            let directory = await directoryFor(row.group_id, devices);
            for (const value of rawOps) {
              if (
                !value ||
                typeof value !== 'object' ||
                (value as { op?: unknown }).op !== 'control'
              )
                continue;
              try {
                const encoded = (value as { signed?: unknown }).signed;
                if (!encoded || typeof encoded !== 'object') throw new Error('invalid control op');
                const signed = JSON.parse(JSON.stringify(encoded), (_key, item) =>
                  item && typeof item === 'object' && typeof item.__base64 === 'string'
                    ? base64ToBytes(item.__base64)
                    : item,
                ) as e2ee.SignedDirectoryOp;
                const kind = signed.kind;
                const staged = e2ee.Directory.restore(row.group_id, directory.exportState());
                if (staged.apply(signed, deps.now())) {
                  await metaWrite(meta, `directory:${row.group_id}`, directoryStateJson(staged));
                  await metaWrite(meta, `directory-seen:${row.group_id}`, String(deps.now()));
                  directories.set(row.group_id, staged);
                  directory = staged;
                  for (const id of staged.equivocators())
                    await metaWrite(
                      meta,
                      `sigquarantine:${row.group_id}:${id}`,
                      'membership-equivocation',
                    );
                  directoryListeners.forEach((listener) => listener(row.group_id, kind));
                  if (kind === 'member_remove') {
                    const removedIds = new Set(
                      devices.filter((d) => d.memberId === signed.memberId).map((d) => d.deviceId),
                    );
                    try {
                      const queued = await outbox.readE2eeOutbox();
                      await outbox.deleteE2eeOutbox(
                        queued
                          .filter(
                            (item) =>
                              item.groupId === row.group_id &&
                              removedIds.has((item.msg as OutboxMsg).to ?? ''),
                          )
                          .map((item) => item.id),
                      );
                    } catch (error) {
                      throw new TransientMailboxError(error);
                    }
                    devicesCache.delete(row.group_id);
                  }
                }
              } catch (error) {
                if (error instanceof TransientMailboxError) throw error;
                if (error instanceof e2ee.MembershipForkError) {
                  // Never adopted: surface the "security code changed" notice for the signer instead.
                  await metaWrite(
                    meta,
                    `sigquarantine:${row.group_id}:${error.signerDeviceId}`,
                    'membership-fork',
                  );
                  directoryListeners.forEach((listener) => listener(row.group_id, 'fork'));
                }
                reportOnce(new Error('E2EE_CONTROL_OP_INVALID'), 'e2ee.control.invalid');
              }
            }
          }
          const mergeInput = rawOps.filter(
            (op) =>
              !!op &&
              typeof op === 'object' &&
              ((op as { op?: unknown }).op === 'put' || (op as { op?: unknown }).op === 'del'),
          );
          const validation = e2ee.validateMessage({ msgId: pt.msgId, ops: mergeInput });
          if (!validation.ok || validation.rejected.length > 0) throw fixedPayloadError();
          const merge: e2ee.MergeOp[] = [];
          const snap: e2ee.RecordState[] = [];
          // An op this build does not know is skipped.
          for (const op of rawOps as ({ op: string } | e2ee.SnapshotOp)[]) {
            if (op.op === 'put' || op.op === 'del') merge.push(op as e2ee.MergeOp);
            else if (op.op === 'control') continue;
            else if (op.op === 'snapshot') {
              const so = op as e2ee.SnapshotOp & {
                to?: unknown;
                reqId?: unknown;
                grant?: e2ee.HistoryGrant;
              };
              const snapshotValidation = e2ee.validateMessage({
                msgId: pt.msgId,
                ops: Array.isArray(so.records) ? snapshotOps(so.records) : [],
              });
              if (
                !snapshotValidation.ok ||
                snapshotValidation.rejected.length > 0 ||
                typeof so.to !== 'string' ||
                !Number.isInteger(so.part) ||
                !Number.isInteger(so.of) ||
                so.of < 1 ||
                so.part < 0 ||
                so.part >= so.of
              )
                throw fixedPayloadError();
              // Sealed for this phone already; `to` also has to say so.
              if (so.to === me) {
                // Several requests can be open at once (a new id and a resync round); any recent one binds.
                const openRequests = ((await meta.get(`open-request:${row.group_id}`)) ?? '').split(
                  ',',
                );
                // shortcut: a snapshot without reqId (1.3.9/1.4.0 responders) is still accepted while a request is open; drop once those versions retire.
                if (so.reqId !== undefined && !openRequests.includes(String(so.reqId))) {
                  reportOnce(new Error('e2ee: snapshot request id mismatch'), 'e2ee.snapshot');
                  continue;
                }
                const ownProfile = deps.owner?.();
                const ownGrant: e2ee.HistoryGrant = ownProfile
                  ? await readGrant(row.group_id, ownProfile)
                  : { mode: 'all' };
                if (
                  e2ee.refuseOutsideGrant(so.records, ownGrant) ||
                  e2ee.refuseOutsideGrant(so.records, so.grant ?? { mode: 'all' })
                ) {
                  reportOnce(new Error('e2ee: snapshot outside history grant'), 'e2ee.snapshot');
                  continue;
                }
                snap.push(...so.records);
                const key = `${row.group_id}|${sender.deviceId}|${so.reqId ?? 'legacy'}|${so.of}`;
                const seen = (parts.get(key) ?? new Set<number>()).add(so.part);
                parts.set(key, seen);
                if (seen.size === so.of) {
                  parts.delete(key);
                  closed.add(row.group_id);
                }
              } else
                reportOnce(
                  new Error('e2ee: snapshot not addressed to this phone'),
                  'e2ee.snapshot',
                );
            } else if (op.op === 'resync_req') {
              const reqId =
                typeof (op as { reqId?: unknown }).reqId === 'string'
                  ? (op as unknown as { reqId: string }).reqId
                  : pt.msgId;
              answers.push({
                groupId: row.group_id,
                to: sender.deviceId,
                rowId: row.id,
                reqId,
                requesterProfileId: sender.profileId,
                ...(openedCounter === undefined ? {} : { counter: openedCounter }),
              });
            }
          }
          if (merge.length > 0)
            entries.push({ groupId: row.group_id, ops: merge, senderMemberId: sender.memberId });
          // Parts merge as they arrive: last-write-wins is order-free, so no reassembly.
          if (snap.length > 0)
            entries.push({
              groupId: row.group_id,
              ops: snapshotOps(snap),
              senderMemberId: sender.memberId,
              // Only an answer to a request this phone made: an unsolicited snapshot may not
              // name another member as author (it then goes through the normal author checks).
              trusted: asked.has(row.group_id),
              // (untrusted when unsolicited: reported below)
              authors: new Set(devices.map((d) => d.memberId)),
            });
          done.push(row.id);
        } catch (error) {
          if (error instanceof TransientMailboxError) throw error;
          if (error instanceof DeviceKeyPersistenceError) throw new TransientMailboxError(error);
          // Invalid/undecryptable rows are acknowledged only after durable quarantine.
          if (!isCurrent()) return applied;
          await quarantine(row, 'invalid', isCurrent);
          if (!isCurrent()) return applied;
          reportOnce(
            error instanceof e2ee.E2eeError ? error : fixedPayloadError(),
            'e2ee.fetch.undecryptable',
          );
          done.push(row.id);
        }
      }
      if (!isCurrent()) return applied;
      // Do not commit a resync request's counter until its answer is in the durable
      // outbox. Other accepted counters can commit with incoming records as usual.
      const answerCounterKeys = new Set(
        answers
          .filter((a) => a.counter !== undefined)
          .map((a) => `${a.groupId}:${a.to}:${a.counter}`),
      );
      const savedCounters = await counterRows(
        accepted.filter(
          ([groupId, deviceId, counter]) =>
            !answerCounterKeys.has(`${groupId}:${deviceId}:${counter}`),
        ),
      );
      const committed = await space.applyIncoming(entries, isCurrent, savedCounters);
      if (!committed || !isCurrent()) return applied;
      if (entries.length === 0) {
        try {
          await outbox.writeE2eeCounters(savedCounters);
        } catch (error) {
          throw new TransientMailboxError(error);
        }
      }
      for (const c of savedCounters)
        counterCache?.set(`${c.groupId}:${c.deviceId}`, { max: c.max, seen: c.seen });
      applied += entries.length;
      for (const g of closed) {
        if (!isCurrent()) return applied;
        await meta.set(`open:${g}`, '0');
        if (!isCurrent()) return applied;
      }
      const answeredCounterKeys = new Set<string>();
      for (const a of answers) {
        if (!isCurrent()) return applied;
        const queued = await answer(a.groupId, a.to, a.reqId, a.requesterProfileId);
        if (!isCurrent()) return applied;
        if (!queued) {
          const index = done.indexOf(a.rowId);
          if (index >= 0) done.splice(index, 1);
        } else if (a.counter !== undefined) {
          answeredCounterKeys.add(`${a.groupId}:${a.to}:${a.counter}`);
        }
      }
      if (answeredCounterKeys.size > 0) {
        const answerCounters = await counterRows(
          accepted.filter(([groupId, deviceId, counter]) =>
            answeredCounterKeys.has(`${groupId}:${deviceId}:${counter}`),
          ),
        );
        try {
          await outbox.writeE2eeCounters(answerCounters);
        } catch (error) {
          throw new TransientMailboxError(error);
        }
        for (const c of answerCounters)
          counterCache?.set(`${c.groupId}:${c.deviceId}`, { max: c.max, seen: c.seen });
      }
      if (done.length > 0) {
        if (!isCurrent()) return applied;
        const del = await client.from('group_mailbox').delete().in('id', done);
        if (!isCurrent()) return applied;
        if (del.error) throw del.error;
      }
      if (done.length === 0) break;
      if (rows.length < FETCH_PAGE && deferredRows.size === 0) break;
    }
    return applied;
  }

  async function quarantine(row: Row, reason: string, current = captureCurrent()): Promise<void> {
    if (!current()) return;
    const key = `quarantine:${row.id}`;
    const existing = await meta.get(key);
    if (existing !== null || !current()) return;
    await meta.set(
      key,
      JSON.stringify({
        group_id: row.group_id,
        sender_device_id: row.sender_device_id,
        ciphertext: row.ciphertext,
        reason,
      }),
    );
  }

  /**
   * A member's history grant. No stored grant means 'all': that is the agreed default until the
   * admin picks otherwise. A stored value that does not parse fails closed to 'none' from now.
   */
  async function readGrant(groupId: string, profileId: string): Promise<e2ee.HistoryGrant> {
    const raw = await meta.get(`history-grant:${groupId}:${profileId}`);
    if (!raw) return { mode: 'all' };
    try {
      const g = JSON.parse(raw) as e2ee.HistoryGrant;
      if (g.mode === 'all') return g;
      if (g.mode === 'none' && (typeof g.since === 'string' || Number.isFinite(g.since))) return g;
      if (g.mode === 'from' && Number.isFinite(g.from)) return g;
    } catch {
      /* fall through */
    }
    return { mode: 'none', since: deps.now() };
  }

  /** Send my whole group state to one phone that asked, at most once an hour per phone. */
  async function answer(
    groupId: string,
    to: string,
    requestId: string,
    requesterProfileId?: string,
  ): Promise<boolean> {
    const current = captureCurrent();
    const answerKey = `${to}|${groupId}`;
    const last = answered.get(answerKey) ?? Number((await meta.get(`answer:${answerKey}`)) ?? NaN);
    if (!current()) return false;
    if (last !== undefined && deps.now() - last < RESYNC_GAP_MS) return true;
    let profileId = requesterProfileId;
    if (!profileId) {
      // A directory cached before profile ids were stored: refresh once, bypassing the cache.
      profileId = (await groupDevices(groupId, true, current)).find(
        (d) => d.deviceId === to,
      )?.profileId;
      if (!current()) return false;
    }
    if (!profileId) {
      // Fail closed: without knowing who asked we cannot apply their grant, so send nothing.
      reportOnce(new Error('e2ee: resync skipped, requester unknown'), 'e2ee.resync.answer');
      return true;
    }
    const grant = await readGrant(groupId, profileId);
    const records = e2ee.filterByGrant(space.snapshot(groupId), grant);
    if (records.length === 0) return true;
    try {
      for (const part of e2ee.chunkSnapshot(records, CHUNK_PAD, to)) {
        const op = { ...part, to, reqId: requestId, grant };
        const fingerprint = e2ee.encodeJson(op);
        if (!current()) return false;
        const id = stableDeliveryId(
          `snapshot:${groupId}`,
          to,
          `${requestId}|${fingerprint}`,
          part.part,
        );
        await space.queue(groupId, [op], to, id);
        if (!current()) return false;
      }
      if (!current()) return false;
      answered.set(answerKey, deps.now());
      await meta.set(`answer:${answerKey}`, String(deps.now()));
      if (!current()) return false;
      return current();
    } catch {
      // Not the error itself: it names a record id.
      reportOnce(new Error('e2ee: snapshot too large to send'), 'e2ee.resync.answer');
      return false;
    }
  }

  /** Ask the group's other phones for everything (a new phone, or one away over 30 days). */
  async function requestResync(groupId: string): Promise<void> {
    const current = captureCurrent();
    if (!current()) return;
    await meta.set(`asked:${groupId}`, String(deps.now()));
    if (!current()) return;
    // Open until every part of the answer has arrived: only then may a snapshot be trusted.
    const reqId = `${deps.now()}:${Array.from(deps.randomBytes(12), (b) => b.toString(16).padStart(2, '0')).join('')}`;
    await meta.set(`open:${groupId}`, String(deps.now()));
    const recent = ((await meta.get(`open-request:${groupId}`)) ?? '').split(',').filter(Boolean);
    await meta.set(`open-request:${groupId}`, [...recent.slice(-4), reqId].join(','));
    if (!current()) return;
    await space.queue(groupId, [{ op: 'resync_req', reqId } as unknown as e2ee.MergeOp]);
  }

  // Restore previously adopted trust state as the mailbox comes online. Never seed trust here:
  // adoption is bound to a successful, flag-enabled server directory read in directoryFor.
  for (const groupId of liveGroups())
    void metaRead(meta, `directory:${groupId}`)
      .then((raw) => {
        if (!raw || directories.has(groupId)) return;
        const state = JSON.parse(raw, (_key, value) =>
          value && typeof value === 'object' && Array.isArray(value.__bytes)
            ? Uint8Array.from(value.__bytes)
            : value,
        ) as ReturnType<e2ee.Directory['exportState']>;
        directories.set(groupId, e2ee.Directory.restore(groupId, state));
      })
      .catch((error) => reportOnce(error, `e2ee.directory.restore:${groupId}`));

  /** Tell the server this phone is alive. True when it had been dropped as stale (mail was missed). */
  async function heartbeat(current: () => boolean): Promise<boolean> {
    try {
      const last = Number((await meta.get('seenAt')) ?? 0);
      if (deps.now() - last < SEEN_GAP_MS || !current()) return false;
      const { data, error } = await client.rpc('waves_device_seen', {
        p_device_id: await keys.deviceId(),
      });
      if (error || !current()) return false;
      await meta.set('seenAt', String(deps.now()));
      return data === true;
    } catch {
      return false; // retried by the next round
    }
  }

  /** After a good fetch: ask for a snapshot if due, and look for a partner's new phone. */
  async function housekeeping(): Promise<void> {
    const current = captureCurrent();
    const wasStale = await heartbeat(current);
    if (wasStale) devicesCache.clear();
    // A new device id (reinstall, new key) has missed everything sent to the old one.
    let me0: string | null = null;
    let idChanged = false;
    try {
      me0 = await keys.deviceId();
      idChanged = (await meta.get('deviceId')) !== me0;
    } catch {
      /* the loop below fails the same way and is retried */
    }
    let failed: unknown = null;
    let failedStep = 'group';
    let step = 'group';
    const fetchedAt = Number((await meta.get('fetchedAt')) ?? NaN);
    if (!current()) return;
    const now = deps.now();
    // Listed again but still a former copy: if the server lets this phone in, bring it back live.
    for (const g of deps.groups?.() ?? []) {
      if (!space.hasFormer(g)) continue;
      try {
        await groupDevices(g, true, current);
        if (!current()) return;
        await space.revive(g, current);
        if (!current()) return;
        // The folded copy is not "empty", so nothing would ask: edits made while away need a snapshot.
        await requestResync(g);
      } catch {
        /* still refused (or offline): stays a former copy, retried next round */
      }
    }
    for (const groupId of liveGroups()) {
      try {
        step = 'resync';
        const asked = Number((await meta.get(`asked:${groupId}`)) ?? 0);
        if (!current()) return;
        const due =
          space.snapshot(groupId).length === 0 ||
          Number.isNaN(fetchedAt) ||
          now - fetchedAt > STALE_MS;
        // Once per group per device id, even if a later step fails and the round is retried.
        const idPending = idChanged && (await meta.get(`idresync:${groupId}`)) !== me0;
        if (wasStale || idPending || (due && now - asked >= RESYNC_GAP_MS)) {
          await requestResync(groupId);
          if (me0) await meta.set(`idresync:${groupId}`, me0);
        }
        if (!current()) return;

        step = 'directory';
        const currentDevices: KnownDevice[] = (await groupDevices(groupId, false, current)).map(
          (d) => ({
            deviceId: d.deviceId,
            memberId: d.memberId,
          }),
        );
        if (!current()) return;
        step = 'notices';
        const me = await keys.deviceId();
        if (!current()) return;
        const raw = await meta.get(`devices:${groupId}`);
        if (!current()) return;
        const known = raw === null ? null : (JSON.parse(raw) as KnownDevice[]);
        const fresh = diffDevices(
          known,
          currentDevices,
          currentDevices.find((d) => d.deviceId === me)?.memberId ?? null,
        );
        const myMember = currentDevices.find((d) => d.deviceId === me)?.memberId ?? null;
        if (!current()) return;
        await notices.add([
          ...fresh.map((d) => ({ ...d, groupId })),
          ...removedDevices(known, currentDevices, myMember).map((d) => ({
            ...d,
            groupId,
            removed: true,
          })),
        ]);
        if (!current()) return;
        await meta.set(`devices:${groupId}`, JSON.stringify(currentDevices));
        if (!current()) return;
      } catch (error) {
        // A group the server no longer lets this phone into (left, removed): nothing to keep up.
        if (isNotMember(error)) {
          await leaveGroup(groupId, current);
          continue;
        }
        failed = error;
        failedStep = step;
      }
    }
    if (!current()) return;
    // A failure is usually the network or a session still starting: retried by the next round,
    // and only reported when it keeps happening.
    if (failed) {
      housekeepingStreak += 1;
      if (housekeepingStreak === 3) reportOnce(failed, `e2ee.housekeeping.${failedStep}`);
      return;
    }
    housekeepingStreak = 0;
    if (me0) await meta.set('deviceId', me0);
    await meta.set('fetchedAt', String(now));
  }

  /** One round: pick up mail, then send what is waiting. */
  async function sync(): Promise<number> {
    const current = captureCurrent();
    if (!current() || (await revoked(current)) || !current()) return 0;
    let failure: unknown = null;
    let applied = 0;
    try {
      applied = await fetch();
      if (!current()) return applied;
      await housekeeping();
      if (!current()) return applied;
    } catch (error) {
      failure = error;
    }
    try {
      if (!current()) return applied;
      await flushOutbox();
      if (!current()) return applied;
    } catch (error) {
      failure ??= error;
    }
    if (failure) throw failure;
    return applied;
  }

  /** Safety number between this phone and one device of the group (null until it has a v3 key). */
  /** Monotonic per-group send counter for this device, signed into every v3 envelope. */
  async function nextCounter(groupId: string): Promise<number> {
    const metaKey = `sendctr:${groupId}`;
    // Seeded from the clock so a reinstall that lost this value still lands above any old counter.
    const next = Math.max(
      Number((await metaRead(meta, metaKey)) ?? 0) + 1,
      Math.floor(deps.now() / 1000),
    );
    await metaWrite(meta, metaKey, String(next)); // persisted before use: a restart never reuses one
    return next;
  }
  /**
   * Receive side: strict replay protection per (group, sender device). Every accepted counter is
   * remembered; a counter is fresh if it is above the highest accepted one, or inside a bounded
   * window below it (COUNTER_WINDOW, for parts of one send that arrive out of order) and not yet seen.
   */
  const COUNTER_WINDOW = 64;
  type CounterState = { max: number; seen: number[] };
  // Saved in the sealed local DB in the same transaction as the records they admitted.
  let counterCache: Map<string, CounterState> | null = null;
  async function counterState(groupId: string, deviceId: string): Promise<CounterState> {
    if (!counterCache) {
      const loaded = new Map<string, CounterState>();
      let rows: E2eeCounterRow[];
      try {
        rows = await outbox.readE2eeCounters();
      } catch (error) {
        throw new TransientMailboxError(error);
      }
      for (const c of rows) loaded.set(`${c.groupId}:${c.deviceId}`, { max: c.max, seen: c.seen });
      counterCache = loaded;
    }
    return counterCache.get(`${groupId}:${deviceId}`) ?? { max: 0, seen: [] };
  }
  const isFresh = (st: CounterState, c: number): boolean =>
    c > st.max || (c > st.max - COUNTER_WINDOW && !st.seen.includes(c));
  /** The rows to persist for these accepted counters, folded in arrival order. */
  async function counterRows(list: readonly [string, string, number][]): Promise<E2eeCounterRow[]> {
    const next = new Map<string, E2eeCounterRow>();
    for (const [groupId, deviceId, c] of list) {
      const key = `${groupId}:${deviceId}`;
      const st = next.get(key) ?? { groupId, deviceId, ...(await counterState(groupId, deviceId)) };
      if (!isFresh(st, c)) continue;
      const max = Math.max(st.max, c);
      next.set(key, {
        groupId,
        deviceId,
        max,
        seen: [...st.seen, c].filter((x) => x > max - COUNTER_WINDOW),
      });
    }
    return [...next.values()];
  }
  async function safetyOf(groupId: string, deviceId: string, list?: GroupDevice[]) {
    const peer = (list ?? (await groupDevices(groupId, false))).find(
      (d) => d.deviceId === deviceId,
    );
    if (!peer?.sigKey) return null;
    const pair = await keys.pair();
    const mine = {
      stableId: await keys.deviceId(),
      x25519PublicKey: pair.publicKey,
      ed25519PublicKey: e2ee.signingPublicKey(pair.privateKey),
    };
    const theirs = {
      stableId: peer.deviceId,
      x25519PublicKey: peer.publicKey,
      ed25519PublicKey: peer.sigKey,
    };
    return {
      number: e2ee.safetyNumber(mine, theirs),
      qr: e2ee.safetyQrPayload(mine, theirs),
      fingerprint: e2ee.safetyQrPayload(mine, theirs),
    };
  }
  async function isVerified(
    groupId: string,
    deviceId: string,
    list?: GroupDevice[],
  ): Promise<boolean> {
    const saved = await metaRead(meta, `verified:${groupId}:${deviceId}`);
    if (!saved) return false;
    return (await safetyOf(groupId, deviceId, list))?.fingerprint === saved;
  }

  return {
    flushOutbox,
    fetch,
    /** Read-only surfaces for the flag-gated phone trust settings. */
    groupDevices: (groupId: string) => groupDevices(groupId),
    trustMeta: (key: string) => metaRead(meta, key),
    v3Enabled: () => deps.v3Enabled?.() ?? Promise.resolve(false),
    safetyOf,
    isVerified,
    /** For a removal op: exact accepted counters for each member device. */
    async lastSeenFrom(groupId: string, memberId: string): Promise<Record<string, number[]>> {
      const out: Record<string, number[]> = {};
      for (const d of await groupDevices(groupId)) {
        if (d.memberId !== memberId) continue;
        const state = await counterState(groupId, d.deviceId);
        out[d.deviceId] = [...state.seen, state.max].filter(
          (counter, index, all) => all.indexOf(counter) === index,
        );
      }
      return out;
    },
    async markVerified(
      groupId: string,
      deviceId: string,
      displayedFingerprint: string,
    ): Promise<void> {
      const safety = await safetyOf(groupId, deviceId);
      if (!safety) throw new Error('e2ee: device has no v3 key');
      if (safety.fingerprint !== displayedFingerprint)
        throw new Error('e2ee: safety number changed; review it again');
      await metaWrite(meta, `verified:${groupId}:${deviceId}`, safety.fingerprint);
    },
    publishControlOp: async (
      groupId: string,
      op: e2ee.SignedDirectoryOp,
      signingSeed?: Uint8Array,
    ): Promise<void> => {
      const encode = (value: unknown): unknown =>
        value instanceof Uint8Array
          ? { __base64: bytesToBase64(value) }
          : Array.isArray(value)
            ? value.map(encode)
            : value && typeof value === 'object'
              ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)]))
              : value;
      const directory = await directoryFor(groupId, await groupDevices(groupId, false));
      const staged = e2ee.Directory.restore(groupId, directory.exportState());
      if (staged.apply(op, deps.now())) {
        // Queue the signed transition durably before exposing the advanced epoch locally.
        await space.queue(
          groupId,
          [{ op: 'control', signed: encode(op) }],
          undefined,
          undefined,
          signingSeed,
        );
        await metaWrite(meta, `directory:${groupId}`, directoryStateJson(staged));
        await metaWrite(meta, `directory-seen:${groupId}`, String(deps.now()));
        directories.set(groupId, staged);
        directoryListeners.forEach((listener) => listener(groupId, op.kind));
        return;
      }
      await space.queue(
        groupId,
        [{ op: 'control', signed: encode(op) }],
        undefined,
        undefined,
        signingSeed,
      );
    },
    getDirectory: async (groupId: string) => {
      const cached = directories.get(groupId);
      if (cached) return cached;
      const raw = await metaRead(meta, `directory:${groupId}`);
      if (!raw) return undefined;
      const state = JSON.parse(raw, (_key, value) =>
        value && typeof value === 'object' && Array.isArray(value.__bytes)
          ? Uint8Array.from(value.__bytes)
          : value,
      ) as ReturnType<e2ee.Directory['exportState']>;
      const directory = e2ee.Directory.restore(groupId, state);
      directories.set(groupId, directory);
      return directory;
    },
    onDirectoryChange: (listener: (groupId: string, kind: string) => void) => {
      directoryListeners.add(listener);
      return () => directoryListeners.delete(listener);
    },
    sync,
    requestResync,
    setHistoryGrant(groupId: string, profileId: string, grant: e2ee.HistoryGrant): Promise<void> {
      return meta.set(`history-grant:${groupId}:${profileId}`, JSON.stringify(grant));
    },
    notices,
    forgetDevices: () => {
      devicesCache.clear();
      pairKeys.clear();
      directories.clear();
      counterCache = null;
      answered.clear();
      parts.clear();
    },
    async failedOutboxGroups(): Promise<{ groupId: string; reason: string }[]> {
      const rows = await outbox.readE2eeOutbox();
      const groups = [...new Set([...rows.map((row) => row.groupId), ...(deps.groups?.() ?? [])])];
      const failed: { groupId: string; reason: string }[] = [];
      for (const groupId of groups) {
        const raw = await meta.get(`outbox-failed:${groupId}`);
        if (!raw) continue;
        let reason = 'unknown';
        try {
          reason = String((JSON.parse(raw) as { reason?: unknown }).reason ?? reason);
        } catch {
          // Older failure markers carried no structured reason.
        }
        failed.push({ groupId, reason });
      }
      return failed;
    },
  };
}

export type Mailbox = ReturnType<typeof createMailbox>;
