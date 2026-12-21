/**
 * At-rest encryption for the offline mirror's payloads (ADR-005 durability +
 * privacy).
 *
 * The mirror is a plain SQLite file in the app sandbox (`driver.ts`). The
 * sandbox and full-disk encryption keep it from other apps and from a powered-
 * off, locked device — but a rooted/jailbroken phone or a file-level backup can
 * read that file, and it holds the whole ledger: groups, expenses, splits,
 * balances, the mutation queue, autosaved drafts. So every value SQLite stores
 * in a `json` column is sealed here before it is written and opened after it is
 * read.
 *
 * Why application-layer and not SQLCipher: the sensitive content lives *only* in
 * the `json` columns, always read and written whole — no query ever filters or
 * sorts on it (see the SELECTs in `driver.ts`). Sealing that one column covers
 * the payload without swapping the native SQLite module, which on this Expo pin
 * would break autolinking (see the RN 0.87 revert). This is pure JS: a
 * ChaCha-family AEAD from `@noble/ciphers`, a random nonce per value, and a
 * 256-bit data-encryption key kept in the OS keystore.
 *
 * Trust boundary: this protects data *at rest* against off-device extraction,
 * rooted-filesystem access and backup theft. It does not defend a running,
 * unlocked, compromised device — the key is available to the app at runtime,
 * the same posture as the session token and BYOK model keys already held in
 * SecureStore (see `secureStorage.ts`, `aiKeys.ts`). A lock-gated key is a
 * possible future hardening, deliberately out of scope here.
 *
 * The module splits into a pure core (`seal`/`open`, key and nonce passed in,
 * no native imports) so the crypto round-trips can be unit-tested, and a thin
 * native layer (`loadKey`/`encryptWith`/`decryptWith`/`destroyKey`) that owns
 * the keystore and the RNG.
 */

import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { bytesToUtf8, concatBytes, utf8ToBytes } from '@noble/ciphers/utils.js';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { yieldToEventLoop } from './hydrateChunk';

/** Marks a sealed value. An unprefixed value is refused (see `open`). */
const VERSION_TAG = 'v1:';
/** XChaCha20 takes a 192-bit (24-byte) nonce — wide enough that a random nonce
 *  per value never collides in practice, so no counter to persist. */
const NONCE_BYTES = 24;
/** ChaCha20-Poly1305 key length. */
const KEY_BYTES = 32;
/** The keystore slot the data-encryption key lives in. */
const DEK_STORE_KEY = 'waves.mirror.dek.v1';
/** A separate slot for the couple e2ee tables: `destroyKey` (sign-out of the mirror) must not
 *  make records that live only on this phone unreadable. Only `destroyE2eeKey` removes it. */
const E2EE_DEK_STORE_KEY = 'waves.e2ee.dek.v1';

/** v2 = native AES-256-GCM (expo-crypto), base64(iv12 | ciphertext | tag16). */
const V2_TAG = 'v2:';
/** The v2 keys live in their own keystore slots: a different algorithm gets a different key,
 *  and each slot dies with the same wipe as its v1 twin (`destroyKey` / `destroyE2eeKey`). */
const AES_STORE_KEY = 'waves.mirror.aes.v2';
const E2EE_AES_STORE_KEY = 'waves.e2ee.aes.v2';

/**
 * Phase switch for the v2 format. While false this build still READS v2 but only WRITES v1, so
 * an OTA rollback to an older bundle never meets a value it cannot open. Flip to true only once
 * the reading build is the oldest bundle still in use (see the phase-2 note in the release log).
 */
export const WRITE_V2 = false;

/** Which keystore pair a store uses: the mirror's, or the couple e2ee tables'. */
export type CipherScope = 'mirror' | 'e2ee';

/** An opaque 256-bit key. Only this module should construct one. */
export type MirrorKey = Uint8Array;

// --- base64 (pure, no reliance on Hermes btoa/atob) -------------------------

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_CODES = new Int8Array(128).fill(-1);
for (let i = 0; i < B64_CHARS.length; i += 1) B64_CODES[B64_CHARS.charCodeAt(i)] = i;

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n =
      ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8) | (bytes[i + 2] as number);
    out +=
      B64_CHARS[(n >> 18) & 63] +
      B64_CHARS[(n >> 12) & 63] +
      B64_CHARS[(n >> 6) & 63] +
      B64_CHARS[n & 63];
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = (bytes[i] as number) << 16;
    out += B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63] + '==';
  } else if (rem === 2) {
    const n = ((bytes[i] as number) << 16) | ((bytes[i + 1] as number) << 8);
    out += B64_CHARS[(n >> 18) & 63] + B64_CHARS[(n >> 12) & 63] + B64_CHARS[(n >> 6) & 63] + '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  // Char-code table, no regex pass or per-char string lookups: this runs once per
  // mirror row at cold start. Anything outside the alphabet (padding, newlines) is skipped.
  const out = new Uint8Array(Math.floor((b64.length * 6) / 8));
  let bits = 0;
  let val = 0;
  let oi = 0;
  for (let i = 0; i < b64.length; i += 1) {
    const v = B64_CODES[b64.charCodeAt(i)];
    if (v === undefined || v < 0) continue;
    val = ((val << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[oi] = (val >> bits) & 0xff;
      oi += 1;
    }
  }
  return out.subarray(0, oi);
}

// --- pure core --------------------------------------------------------------

/** True if `stored` is a sealed value rather than legacy plaintext. */
export function isSealed(stored: string): boolean {
  return stored.startsWith(VERSION_TAG);
}

/**
 * Seal `plain` with `key` and a caller-supplied `nonce`. Pure — the native
 * layer supplies a random nonce; tests can pin one.
 *
 * `aad` (associated data) is authenticated but not encrypted: it binds the
 * ciphertext to its storage context — the table and the row's identity — so a
 * blob copied to a different row (a different id, group or seq) fails to open.
 * The exact same `aad` must be supplied to {@link open}.
 */
export function seal(key: MirrorKey, nonce: Uint8Array, plain: string, aad?: string): string {
  const cipher = xchacha20poly1305(key, nonce, aad === undefined ? undefined : utf8ToBytes(aad));
  const ct = cipher.encrypt(utf8ToBytes(plain));
  return VERSION_TAG + bytesToBase64(concatBytes(nonce, ct));
}

/** Thrown by {@link open} for a value that carries no version tag. */
export class UnsealedValueError extends Error {
  constructor() {
    super('Refusing an unsealed value');
    this.name = 'UnsealedValueError';
  }
}

/** Open a value sealed by {@link seal}, with the identical `aad`. A tampered or
 *  corrupt sealed value, or one whose `aad` does not match (e.g. a ciphertext
 *  moved to another row), throws when the AEAD tag fails.
 *
 *  A value WITHOUT the version tag throws too ({@link UnsealedValueError}). It
 *  used to be passed through as pre-encryption plaintext, which let anyone who
 *  could write the app's files plant rows that no key or row identity vouched
 *  for. Nothing legitimate is untagged any more: the mirror seals its legacy
 *  plaintext in `driver.ts`'s `migrate` (user_version 1) before its connection
 *  is handed to any reader, so no `open` can run ahead of that step; the bank-
 *  message store and backups were sealed from the day they were written. Every
 *  caller already treats a throw as "this row is corrupt": skipped,
 *  quarantined, or reported as a key that does not open. */
export function open(key: MirrorKey, stored: string, aad?: string): string {
  if (!isSealed(stored)) throw new UnsealedValueError();
  const raw = base64ToBytes(stored.slice(VERSION_TAG.length));
  const nonce = raw.subarray(0, NONCE_BYTES);
  const ct = raw.subarray(NONCE_BYTES);
  const cipher = xchacha20poly1305(key, nonce, aad === undefined ? undefined : utf8ToBytes(aad));
  return bytesToUtf8(cipher.decrypt(ct));
}

// --- native layer: keystore-backed key + RNG --------------------------------

// The key is fetched from the keystore once and cached for the process. A
// failed load is not cached, so a transient keystore error at launch does not
// permanently wedge the store (mirrors the open-retry logic in driver.ts).
let keyPromise: Promise<MirrorKey> | null = null;

async function loadOrCreateKey(slot: string = DEK_STORE_KEY): Promise<MirrorKey> {
  const existing = await SecureStore.getItemAsync(slot);
  if (existing) return base64ToBytes(existing);
  const key = Crypto.getRandomBytes(KEY_BYTES);
  await SecureStore.setItemAsync(slot, bytesToBase64(key), {
    // Readable after the first unlock following a boot, so background sync can
    // decrypt without the user having just unlocked — but not before first
    // unlock. The THIS_DEVICE_ONLY variant also keeps the key from ever
    // migrating to another device through an iCloud/iTunes backup restore: the
    // key stays put, so a restored copy of the DB is unreadable on the new
    // device (which is the intent — the ciphertext should not travel with a key
    // that opens it).
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return key;
}

/** The mirror's data-encryption key, loading (or minting) it once. Callers hold
 *  the resolved key and run {@link encryptWith}/{@link decryptWith} synchronously
 *  per row, so a hydration loop pays the keystore cost once, not per value. */
export function loadKey(): Promise<MirrorKey> {
  keyPromise ??= loadOrCreateKey().catch((error) => {
    keyPromise = null;
    throw error;
  });
  return keyPromise;
}

/** Seal `plain` with a fresh random nonce, bound to `aad` (the row's storage
 *  context — see {@link seal}). Synchronous given a loaded key. */
export function encryptWith(key: MirrorKey, plain: string, aad?: string): string {
  return seal(key, Crypto.getRandomBytes(NONCE_BYTES), plain, aad);
}

/** Open `stored` with the identical `aad`; an unsealed value throws (see
 *  {@link open}). Synchronous given a key. */
export function decryptWith(key: MirrorKey, stored: string, aad?: string): string {
  return open(key, stored, aad);
}

/**
 * Destroy the data-encryption key. Called on sign-out after the rows are wiped:
 * any ciphertext still physically present in the file's WAL or free pages is
 * then unrecoverable, and the next account mints a fresh key.
 */
export async function destroyKey(): Promise<void> {
  keyPromise = null;
  aesKeys.delete('mirror');
  await SecureStore.deleteItemAsync(DEK_STORE_KEY);
  await SecureStore.deleteItemAsync(AES_STORE_KEY);
}

let e2eeKeyPromise: Promise<MirrorKey> | null = null;

/** The key for the end-to-end encrypted couple tables (see {@link E2EE_DEK_STORE_KEY}). */
export function loadE2eeKey(): Promise<MirrorKey> {
  e2eeKeyPromise ??= loadOrCreateKey(E2EE_DEK_STORE_KEY).catch((error) => {
    e2eeKeyPromise = null;
    throw error;
  });
  return e2eeKeyPromise;
}

/** Called only when those tables are wiped (sign-out). */
export async function destroyE2eeKey(): Promise<void> {
  e2eeKeyPromise = null;
  aesKeys.delete('e2ee');
  await SecureStore.deleteItemAsync(E2EE_DEK_STORE_KEY);
  await SecureStore.deleteItemAsync(E2EE_AES_STORE_KEY);
}

// --- v2: native AES-256-GCM, async, two-version aware ------------------------
//
// `sealRow`/`openRow`/`openRows`/`sealRows` are what `driver.ts` uses: they read v1 (JS
// XChaCha) and v2 (native AES-GCM) values and write whichever `WRITE_V2` says, falling back
// to v1 whenever the native module is missing or fails its self-test. The small stores that
// call the sync `encryptWith`/`decryptWith` directly (home snapshot, drafts of SMS, forecast,
// ask sessions, receipts) deliberately stay v1: one value each, no cold-start cost, nothing
// to migrate, and a rollback can always read them.

type AesApi = {
  AESEncryptionKey: { import(b: string, enc: 'base64'): Promise<unknown> };
  AESSealedData: { fromCombined(b: string): unknown };
  aesEncryptAsync(plain: string, key: unknown, o?: { additionalData?: string }): Promise<unknown>;
  aesDecryptAsync(
    sealed: unknown,
    key: unknown,
    o?: { additionalData?: string },
  ): Promise<Uint8Array>;
};

let aesProbe: Promise<AesApi | null> | null = null;

/** The native AES module, or null when this binary lacks it or it fails a round trip. */
function aesApi(): Promise<AesApi | null> {
  aesProbe ??= (async () => {
    try {
      const api = Crypto as unknown as AesApi;
      const key = await api.AESEncryptionKey.import(
        bytesToBase64(Crypto.getRandomBytes(KEY_BYTES)),
        'base64',
      );
      const aad = bytesToBase64(utf8ToBytes('probe'));
      const sealed = (await api.aesEncryptAsync(bytesToBase64(utf8ToBytes('ok')), key, {
        additionalData: aad,
      })) as { combined(e: 'base64'): Promise<string> };
      const back = await api.aesDecryptAsync(
        api.AESSealedData.fromCombined(await sealed.combined('base64')),
        key,
        { additionalData: aad },
      );
      return bytesToUtf8(back) === 'ok' ? api : null;
    } catch {
      return null;
    }
  })();
  return aesProbe;
}

/** True when v2 values can be opened and written on this binary. */
export async function v2Available(): Promise<boolean> {
  return (await aesApi()) !== null;
}

export class V2UnavailableError extends Error {
  constructor() {
    super('A v2 value cannot be opened: native AES is unavailable');
    this.name = 'V2UnavailableError';
  }
}

const aesKeys = new Map<CipherScope, Promise<unknown>>();
const aesSlot = (scope: CipherScope): string =>
  scope === 'mirror' ? AES_STORE_KEY : E2EE_AES_STORE_KEY;

async function loadAesKey(scope: CipherScope, api: AesApi, create: boolean): Promise<unknown> {
  let pending = aesKeys.get(scope);
  if (!pending) {
    pending = (async () => {
      const slot = aesSlot(scope);
      let b64 = await SecureStore.getItemAsync(slot);
      // Reading never mints: a missing key under existing v2 data must fail, not open garbage.
      if (!b64) {
        if (!create) throw new Error('v2 key missing');
        b64 = bytesToBase64(Crypto.getRandomBytes(KEY_BYTES));
        await SecureStore.setItemAsync(slot, b64, {
          keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
        });
      }
      return api.AESEncryptionKey.import(b64, 'base64');
    })().catch((error) => {
      aesKeys.delete(scope);
      throw error;
    });
    aesKeys.set(scope, pending);
  }
  return pending;
}

const v1Key = (scope: CipherScope): Promise<MirrorKey> =>
  scope === 'mirror' ? loadKey() : loadE2eeKey();

export const isSealedV2 = (stored: string): boolean => stored.startsWith(V2_TAG);

async function openV2(scope: CipherScope, stored: string, aad?: string): Promise<string> {
  const api = await aesApi();
  if (!api) throw new V2UnavailableError();
  const key = await loadAesKey(scope, api, false);
  const plain = await api.aesDecryptAsync(
    api.AESSealedData.fromCombined(stored.slice(V2_TAG.length)),
    key,
    {
      additionalData: aad === undefined ? undefined : bytesToBase64(utf8ToBytes(aad)),
    },
  );
  return bytesToUtf8(plain);
}

async function sealV2(
  scope: CipherScope,
  api: AesApi,
  plain: string,
  aad?: string,
): Promise<string> {
  const key = await loadAesKey(scope, api, true);
  const sealed = (await api.aesEncryptAsync(bytesToBase64(utf8ToBytes(plain)), key, {
    additionalData: aad === undefined ? undefined : bytesToBase64(utf8ToBytes(aad)),
  })) as { combined(e: 'base64'): Promise<string> };
  return V2_TAG + (await sealed.combined('base64'));
}

/** Open a v1 or v2 value. Throws like {@link open} when it will not open. */
export async function openRow(scope: CipherScope, stored: string, aad?: string): Promise<string> {
  if (isSealedV2(stored)) return openV2(scope, stored, aad);
  return decryptWith(await v1Key(scope), stored, aad);
}

/** Seal one value in the current write format (v2 only when `WRITE_V2` and native AES works). */
export async function sealRow(
  scope: CipherScope,
  plain: string,
  aad?: string,
  forceV2 = false,
): Promise<string> {
  if (WRITE_V2 || forceV2) {
    const api = await aesApi();
    if (api) return sealV2(scope, api, plain, aad);
  }
  return encryptWith(await v1Key(scope), plain, aad);
}

const CONCURRENCY = 128;
/** Longest stretch of synchronous decrypting before the JS thread is handed back for a frame. */
const SLICE_MS = 8;

/** Seal many values; native calls run `CONCURRENCY` at a time so they do not serialise. */
export async function sealRows(
  scope: CipherScope,
  items: readonly { plain: string; aad?: string }[],
  forceV2 = false,
): Promise<string[]> {
  const out: string[] = new Array<string>(items.length);
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    const slice = items.slice(i, i + CONCURRENCY);
    const done = await Promise.all(slice.map((it) => sealRow(scope, it.plain, it.aad, forceV2)));
    for (let j = 0; j < done.length; j += 1) out[i + j] = done[j] as string;
  }
  return out;
}

/**
 * Open many values, one result each: the plaintext, or the Error that value raised (so the
 * caller can quarantine one row and keep the rest). v1 values open synchronously in chunks that
 * yield to the event loop; v2 values open `CONCURRENCY` at a time through the native module.
 */
export async function openRows(
  scope: CipherScope,
  items: readonly { stored: string; aad?: string }[],
): Promise<(string | Error)[]> {
  const out: (string | Error)[] = new Array<string | Error>(items.length);
  const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));
  let key1: MirrorKey | null = null;
  // Time-sliced, not row-counted: on a slow phone 512 JS decrypts were a ~0.6 s freeze under a
  // Home the user is already scrolling. Give the frame back every ~8 ms of work.
  let sliceStart = Date.now();
  for (let i = 0; i < items.length; i += CONCURRENCY) {
    const end = Math.min(i + CONCURRENCY, items.length);
    const pending: Promise<void>[] = [];
    for (let j = i; j < end; j += 1) {
      const it = items[j] as { stored: string; aad?: string };
      if (isSealedV2(it.stored)) {
        pending.push(
          openV2(scope, it.stored, it.aad).then(
            (v) => {
              out[j] = v;
            },
            (e) => {
              out[j] = asError(e);
            },
          ),
        );
        continue;
      }
      try {
        key1 ??= await v1Key(scope);
        out[j] = decryptWith(key1, it.stored, it.aad);
      } catch (e) {
        out[j] = asError(e);
      }
      if (Date.now() - sliceStart >= SLICE_MS) {
        await yieldToEventLoop();
        sliceStart = Date.now();
      }
    }
    await Promise.all(pending);
  }
  return out;
}
