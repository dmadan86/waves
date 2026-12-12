/** Account scoped device identities for the end-to-end encrypted couple space. */

import { e2ee } from '@waves/core';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { base64ToBytes, bytesToBase64 } from '@/sync/rowCipher';

export const DEVICE_KEY_SLOT = 'waves.e2ee.device.v1';
const MIGRATED_SLOT = `${DEVICE_KEY_SLOT}.migrated`;
const slot = (profileId: string) => `waves.e2ee.device.v2.${encodeURIComponent(profileId)}`;
const ringSlot = (profileId: string) => `waves.e2ee.keyring.v3.${encodeURIComponent(profileId)}`;
const pendingRotationSlot = (profileId: string) =>
  `waves.e2ee.rotation.v1.${encodeURIComponent(profileId)}`;
const pendingAnnouncementsSlot = (profileId: string) =>
  `waves.e2ee.rotation-announcements.v1.${encodeURIComponent(profileId)}`;
const pairs = new Map<string, Promise<e2ee.DeviceKeyPair>>();
const deviceIds = new Map<string, string>();
let legacyMigration: Promise<{ owner: string; key: string | null }> | null = null;
const registrationGeneration = new Map<string, number>();
const keyrings = new Map<string, e2ee.DeviceKeyring>();

/** A plaintext was opened, but keyring state could not be durably saved. */
export class DeviceKeyPersistenceError extends Error {
  constructor(readonly cause: unknown) {
    super('e2ee: device key persistence failed');
  }
}

/** Load the additive v3 ring. The existing device slot remains the source key for old clients. */
export async function loadDeviceKeyring(profileId: string): Promise<e2ee.DeviceKeyring> {
  const cached = keyrings.get(profileId);
  if (cached) return cached;
  const saved = await SecureStore.getItemAsync(ringSlot(profileId));
  let ring: e2ee.DeviceKeyring;
  if (saved) {
    const state = JSON.parse(saved) as {
      current: string;
      createdAt: number;
      previous?: string;
      expiresAt?: number;
      retired?: { privateKey: string; expiresAt: number }[];
    };
    const current = base64ToBytes(state.current);
    ring = new e2ee.DeviceKeyring(
      e2ee.generateDeviceKeyPair(() => current),
      state.createdAt,
    );
    if (!state.retired && state.previous && typeof state.expiresAt === 'number') {
      const old = base64ToBytes(state.previous);
      ring.restorePrevious(
        e2ee.generateDeviceKeyPair(() => old),
        state.expiresAt,
      );
    }
    for (const retired of state.retired ?? []) {
      ring.restorePrevious(
        e2ee.generateDeviceKeyPair(() => base64ToBytes(retired.privateKey)),
        retired.expiresAt,
      );
    }
  } else {
    const current = await loadDeviceKey(profileId);
    const createdAt = Date.now();
    ring = new e2ee.DeviceKeyring(current, createdAt);
    await saveKeyring(profileId, ring);
  }
  keyrings.set(profileId, ring);
  return ring;
}

export async function saveKeyring(profileId: string, ring: e2ee.DeviceKeyring): Promise<void> {
  const state = ring.exportState();
  await SecureStore.setItemAsync(
    ringSlot(profileId),
    JSON.stringify({
      current: bytesToBase64(state.current.privateKey),
      createdAt: state.createdAt,
      ...(state.previous[0]
        ? {
            previous: bytesToBase64(state.previous[0].pair.privateKey),
            expiresAt: state.previous[0].expiresAt,
          }
        : {}),
      retired: state.previous.map(({ pair, expiresAt }) => ({
        privateKey: bytesToBase64(pair.privateKey),
        expiresAt,
      })),
    }),
    { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
  );
  await SecureStore.setItemAsync(slot(profileId), bytesToBase64(state.current.privateKey), {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  pairs.set(profileId, Promise.resolve(state.current));
}

export async function savePendingRotation(
  profileId: string,
  pair: e2ee.DeviceKeyPair,
  now: number,
) {
  await SecureStore.setItemAsync(
    pendingRotationSlot(profileId),
    JSON.stringify({
      privateKey: bytesToBase64(pair.privateKey),
      createdAt: now,
    }),
    { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
  );
}

export async function loadPendingRotation(
  profileId: string,
): Promise<{ pair: e2ee.DeviceKeyPair; createdAt: number } | null> {
  const raw = await SecureStore.getItemAsync(pendingRotationSlot(profileId));
  if (!raw) return null;
  const saved = JSON.parse(raw) as { privateKey: string; createdAt: number };
  return {
    pair: e2ee.generateDeviceKeyPair(() => base64ToBytes(saved.privateKey)),
    createdAt: saved.createdAt,
  };
}

export async function clearPendingRotation(profileId: string): Promise<void> {
  await SecureStore.deleteItemAsync(pendingRotationSlot(profileId));
}

export type PendingRotationAnnouncement = {
  groupId: string;
  op: import('@waves/core').e2ee.SignedDirectoryOp;
  oldPrivateKey: Uint8Array;
};

const encodeAnnouncementValue = (value: unknown): unknown =>
  value instanceof Uint8Array
    ? { __e2eeBytes: bytesToBase64(value) }
    : Array.isArray(value)
      ? value.map(encodeAnnouncementValue)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value).map(([key, item]) => [key, encodeAnnouncementValue(item)]),
          )
        : value;

const decodeAnnouncementValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(decodeAnnouncementValue);
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.__e2eeBytes === 'string') return base64ToBytes(record.__e2eeBytes);
    return Object.fromEntries(
      Object.entries(record).map(([key, item]) => [key, decodeAnnouncementValue(item)]),
    );
  }
  return value;
};

export async function savePendingRotationAnnouncements(
  profileId: string,
  announcements: PendingRotationAnnouncement[],
): Promise<void> {
  await SecureStore.setItemAsync(
    pendingAnnouncementsSlot(profileId),
    JSON.stringify(
      announcements.map((item) => ({
        groupId: item.groupId,
        op: encodeAnnouncementValue(item.op),
        oldPrivateKey: bytesToBase64(item.oldPrivateKey),
      })),
    ),
    { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY },
  );
}

export async function loadPendingRotationAnnouncements(
  profileId: string,
): Promise<PendingRotationAnnouncement[]> {
  const raw = await SecureStore.getItemAsync(pendingAnnouncementsSlot(profileId));
  if (!raw) return [];
  return (JSON.parse(raw) as { groupId: string; op: unknown; oldPrivateKey: string }[]).map(
    (item) => ({
      groupId: item.groupId,
      op: decodeAnnouncementValue(item.op) as import('@waves/core').e2ee.SignedDirectoryOp,
      oldPrivateKey: base64ToBytes(item.oldPrivateKey),
    }),
  );
}

export async function clearPendingRotationAnnouncement(
  profileId: string,
  groupId: string,
): Promise<void> {
  const remaining = (await loadPendingRotationAnnouncements(profileId)).filter(
    (item) => item.groupId !== groupId,
  );
  if (remaining.length) await savePendingRotationAnnouncements(profileId, remaining);
  else await SecureStore.deleteItemAsync(pendingAnnouncementsSlot(profileId));
}

export async function openWithDeviceKeys<T>(
  profileId: string,
  now: number,
  open: (pair: e2ee.DeviceKeyPair) => T,
): Promise<T> {
  const ring = await loadDeviceKeyring(profileId);
  let result: T | undefined;
  let failure: unknown;
  let failed = false;
  try {
    result = ring.openWith(now, open);
  } catch (error) {
    failed = true;
    failure = error;
  }
  ring.purge(now);
  try {
    await saveKeyring(profileId, ring);
  } catch (cause) {
    // A storage failure is retryable, but never hides why opening failed.
    if (!failed) throw new DeviceKeyPersistenceError(cause);
  }
  if (failed) throw failure;
  return result as T;
}

async function claimLegacyKey(profileId: string): Promise<string | null> {
  if (!legacyMigration) {
    legacyMigration = (async () => {
      const migrated = await SecureStore.getItemAsync(MIGRATED_SLOT);
      if (migrated !== null) {
        // Only the reserved owner may resume an interrupted copy.
        if (migrated !== profileId) return { owner: migrated, key: null };
        return { owner: migrated, key: await SecureStore.getItemAsync(DEVICE_KEY_SLOT) };
      }
      const legacy = await SecureStore.getItemAsync(DEVICE_KEY_SLOT);
      // Reserve the owner FIRST: if the copy below fails, nobody else can take the key.
      await SecureStore.setItemAsync(MIGRATED_SLOT, profileId);
      if (legacy) {
        await SecureStore.setItemAsync(slot(profileId), legacy, {
          keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
        });
      }
      return { owner: profileId, key: legacy };
    })().finally(() => {
      legacyMigration = null;
    });
  }
  const claim = await legacyMigration;
  return claim.owner === profileId ? claim.key : null;
}

async function loadOrCreate(profileId: string): Promise<e2ee.DeviceKeyPair> {
  const keySlot = slot(profileId);
  const legacy = await claimLegacyKey(profileId);
  let stored = await SecureStore.getItemAsync(keySlot);
  if (!stored && legacy) stored = legacy;
  if (stored) {
    const privateKey = base64ToBytes(stored);
    return e2ee.generateDeviceKeyPair(() => privateKey);
  }
  const made = e2ee.generateDeviceKeyPair((n) => Crypto.getRandomBytes(n));
  await SecureStore.setItemAsync(keySlot, bytesToBase64(made.privateKey), {
    // Background fetch needs this after the first unlock; THIS_DEVICE_ONLY
    // prevents migration to another device and keeps backup behavior device-local.
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return made;
}

export function loadDeviceKey(profileId: string): Promise<e2ee.DeviceKeyPair> {
  let pair = pairs.get(profileId);
  if (!pair) {
    pair = loadOrCreate(profileId).catch((error) => {
      pairs.delete(profileId);
      throw error;
    });
    pairs.set(profileId, pair);
  }
  return pair;
}

export const bytesToHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export const toBytea = (b: Uint8Array): string => `\\x${bytesToHex(b)}`;
export const fromBytea = (s: string): Uint8Array => hexToBytes(s.replace(/^\\x/, ''));

export async function clockId(profileId: string): Promise<string> {
  return bytesToHex((await loadDeviceKey(profileId)).publicKey).slice(0, 16);
}

export async function registerDevice(
  profileId: string,
  register: (publicKeyBytea: string) => Promise<string>,
): Promise<string> {
  const generation = registrationGeneration.get(profileId) ?? 0;
  const { publicKey } = await loadDeviceKey(profileId);
  const id = await register(toBytea(publicKey));
  if (generation !== (registrationGeneration.get(profileId) ?? 0))
    throw new Error('e2ee: device registration outlived its session');
  deviceIds.set(profileId, id);
  return id;
}

export const registeredDeviceId = (profileId: string): string | null =>
  deviceIds.get(profileId) ?? null;
export function forgetDeviceId(profileId?: string): void {
  if (profileId === undefined) {
    for (const key of new Set([...registrationGeneration.keys(), ...deviceIds.keys()]))
      registrationGeneration.set(key, (registrationGeneration.get(key) ?? 0) + 1);
    deviceIds.clear();
  } else {
    registrationGeneration.set(profileId, (registrationGeneration.get(profileId) ?? 0) + 1);
    deviceIds.delete(profileId);
  }
}

// The id this install last registered. Android clears it with the app; the iOS keychain keeps it
// across a reinstall, so a re-registration can say which id it replaces.
const installSlot = (profileId: string) =>
  `waves.e2ee.install-device.${encodeURIComponent(profileId)}`;
export const readInstallDevice = (profileId: string): Promise<string | null> =>
  SecureStore.getItemAsync(installSlot(profileId)).catch(() => null);
export const writeInstallDevice = (profileId: string, id: string): Promise<void> =>
  SecureStore.setItemAsync(installSlot(profileId), id, {
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  }).catch(() => undefined);
