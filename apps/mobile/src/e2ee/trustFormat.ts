import { sha256 } from '@noble/hashes/sha2.js';

const bytesCompare = (a: Uint8Array, b: Uint8Array): number => {
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return a.length - b.length;
};

/** Stable six-digit comparison code from one device's two public keys. */
export function shortCode(x25519Key: Uint8Array, sigKey: Uint8Array): string {
  const ordered = bytesCompare(x25519Key, sigKey) <= 0 ? [x25519Key, sigKey] : [sigKey, x25519Key];
  const digest = sha256(new Uint8Array([...ordered[0]!, ...ordered[1]!]));
  const value =
    ((digest[0]! * 0x1000000 + digest[1]! * 0x10000 + digest[2]! * 0x100 + digest[3]!) >>> 0) %
    1_000_000;
  return String(value).padStart(6, '0');
}

export function formatSafetyNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 60) throw new Error('Safety number must contain 60 digits');
  return digits.match(/.{5}/g)!.join(' ');
}
