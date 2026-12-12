/** Additive authenticated envelope v3. Legacy envelope.ts remains byte-for-byte untouched. */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { decodeJson, encodeJson, type Plaintext } from './envelope';
import { signDevice, signingPublicKey, verifyDeviceSignature } from './sign';

const te = new TextEncoder();
const td = new TextDecoder();
const PREFIX = Uint8Array.of(0x57, 0x33, 3);
const HEADER_LEN = 3 + 4 + 4 + 32 + 24;

export interface Envelope3Aad {
  readonly groupId: string;
  readonly senderDevice: string;
  readonly recipientDevice: string;
  readonly msgId: string;
}
export interface Envelope3OpenOptions {
  readonly recipientPrivateKey: Uint8Array;
  readonly expectedSenderSigKey: Uint8Array;
  readonly expectedEpoch: number;
  /**
   * Older epochs are refused unless this says the sender device was a member at that epoch and the
   * signed per-sender counter is within what the removal op recorded. The relay's clock is never used.
   */
  readonly acceptHistoricalEpoch?: (
    epoch: number,
    senderDevice: string,
    counter: number,
  ) => boolean;
}
export interface Envelope3Plaintext {
  readonly v: 1;
  readonly kv: 3;
  readonly msgId: string;
  readonly ops: readonly unknown[];
}
export interface Envelope3Result {
  readonly plaintext: Envelope3Plaintext;
  readonly epoch: number;
  readonly counter: number;
  readonly senderSigKey: Uint8Array;
}

function u32(n: number): Uint8Array {
  if (!Number.isInteger(n) || n < 0 || n > 0xffffffff) throw new Error('e2ee: invalid epoch');
  return Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n);
}
function readU32(b: Uint8Array): number {
  return ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
}
function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}
function aadBytes(
  a: Envelope3Aad,
  epoch: number,
  counter: number,
  eph: Uint8Array,
  sigKey: Uint8Array,
): Uint8Array {
  // JSON array has an unambiguous encoding for arbitrary IDs.
  return te.encode(
    JSON.stringify([
      a.groupId,
      a.senderDevice,
      a.recipientDevice,
      a.msgId,
      epoch,
      counter,
      hex(eph),
      hex(sigKey),
    ]),
  );
}
const hex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
function keyFor(
  shared: Uint8Array,
  eph: Uint8Array,
  recipient: Uint8Array,
  aad: Uint8Array,
): Uint8Array {
  return hkdf(sha256, shared, aad, concat(te.encode('waves/e2ee/envelope/v3'), eph, recipient), 32);
}

export function isEnvelope3(bytes: Uint8Array): boolean {
  return (
    bytes.length >= HEADER_LEN + 16 + 64 &&
    bytes[0] === PREFIX[0] &&
    bytes[1] === PREFIX[1] &&
    bytes[2] === 3
  );
}

/** Read a v3 envelope's membership epoch without attempting authentication or decryption. */
export function peekEpoch(bytes: Uint8Array): number {
  if (!isEnvelope3(bytes)) throw new Error('e2ee: invalid v3 envelope');
  return readU32(bytes.subarray(3, 7));
}

/** The sender's signed per-group message counter (monotonic, starts at 1). */
export function peekCounter(bytes: Uint8Array): number {
  if (!isEnvelope3(bytes)) throw new Error('e2ee: invalid v3 envelope');
  return readU32(bytes.subarray(7, 11));
}

export function seal3(
  plaintext: Omit<Plaintext, 'kv'>,
  aad: Envelope3Aad,
  senderDeviceSeed: Uint8Array,
  recipientPublicKey: Uint8Array,
  epoch: number,
  counter: number,
  randomBytes: (length: number) => Uint8Array,
): Uint8Array {
  if (recipientPublicKey.length !== 32) throw new Error('e2ee: recipient key must be 32 bytes');
  if (!Number.isInteger(counter) || counter < 1) throw new Error('e2ee: counter starts at 1');
  const ephPriv = randomBytes(32);
  const nonce = randomBytes(24);
  if (ephPriv.length !== 32 || nonce.length !== 24) throw new Error('e2ee: invalid random bytes');
  const ephPub = x25519.getPublicKey(ephPriv);
  const sigKey = signingPublicKey(senderDeviceSeed);
  const header = concat(PREFIX, u32(epoch), u32(counter), ephPub, nonce);
  const aadData = aadBytes(aad, epoch, counter, ephPub, sigKey);
  const recipientPub = recipientPublicKey;
  const shared = x25519.getSharedSecret(ephPriv, recipientPub);
  if (shared.every((x) => x === 0)) throw new Error('e2ee: degenerate shared secret');
  const ct = xchacha20poly1305(
    keyFor(shared, ephPub, recipientPub, aadData),
    nonce,
    aadData,
  ).encrypt(te.encode(encodeJson({ ...plaintext, kv: 3 })));
  const signature = signDevice(senderDeviceSeed, concat(header, ct, aadData));
  return concat(header, ct, signature);
}

/** Checks sender identity before attempting authenticated decryption. */
export function open3(
  bytes: Uint8Array,
  aad: Envelope3Aad,
  options: Envelope3OpenOptions,
): Envelope3Result {
  if (!isEnvelope3(bytes)) throw new Error('e2ee: invalid v3 envelope');
  const epoch = peekEpoch(bytes);
  const counter = peekCounter(bytes);
  if (counter < 1) throw new Error('e2ee: invalid counter');
  if (epoch > options.expectedEpoch) throw new Error('e2ee: unknown newer epoch');
  if (
    epoch < options.expectedEpoch &&
    !options.acceptHistoricalEpoch?.(epoch, aad.senderDevice, counter)
  )
    throw new Error('e2ee: stale membership epoch');
  const ephPub = bytes.subarray(11, 43);
  const nonce = bytes.subarray(43, 67);
  const ct = bytes.subarray(67, bytes.length - 64);
  const signature = bytes.subarray(bytes.length - 64);
  const aadData = aadBytes(aad, epoch, counter, ephPub, options.expectedSenderSigKey);
  if (
    !verifyDeviceSignature(
      signature,
      concat(bytes.subarray(0, bytes.length - 64), aadData),
      options.expectedSenderSigKey,
    )
  )
    throw new Error('e2ee: invalid sender signature');
  const recipientPub = x25519.getPublicKey(options.recipientPrivateKey);
  const shared = x25519.getSharedSecret(options.recipientPrivateKey, ephPub);
  if (shared.every((x) => x === 0)) throw new Error('e2ee: degenerate shared secret');
  try {
    const text = td.decode(
      xchacha20poly1305(keyFor(shared, ephPub, recipientPub, aadData), nonce, aadData).decrypt(ct),
    );
    const p = decodeJson(text) as Envelope3Plaintext;
    if (
      !p ||
      p.v !== 1 ||
      (p as { kv?: number }).kv !== 3 ||
      typeof p.msgId !== 'string' ||
      !Array.isArray(p.ops)
    )
      throw new Error('e2ee: bad v3 plaintext');
    if (p.msgId !== aad.msgId) throw new Error('e2ee: message id mismatch');
    return { plaintext: p, epoch, counter, senderSigKey: options.expectedSenderSigKey.slice() };
  } catch {
    throw new Error('e2ee: v3 decryption failed');
  }
}
