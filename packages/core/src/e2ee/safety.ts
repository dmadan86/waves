import { hkdf } from '@noble/hashes/hkdf.js';
import { sha512 } from '@noble/hashes/sha2.js';

export interface SafetyIdentity {
  readonly stableId: string;
  readonly x25519PublicKey: Uint8Array;
  readonly ed25519PublicKey: Uint8Array;
}

function canonical(a: SafetyIdentity, b: SafetyIdentity): Uint8Array {
  const idA = new TextEncoder().encode(a.stableId);
  const idB = new TextEncoder().encode(b.stableId);
  const parts = [
    [idA, a.x25519PublicKey, a.ed25519PublicKey],
    [idB, b.x25519PublicKey, b.ed25519PublicKey],
  ].sort((x, y) => compare(x[0]!, y[0]!));
  return concat(...parts.flatMap((p) => p.map(withLength)));
}
function compare(a: Uint8Array, b: Uint8Array): number {
  const aa = Array.from(a),
    bb = Array.from(b);
  for (let i = 0; i < Math.min(aa.length, bb.length); i++)
    if (aa[i] !== bb[i]) return aa[i]! - bb[i]!;
  return aa.length - bb.length;
}
function withLength(b: Uint8Array): Uint8Array {
  const n = b.length;
  return concat(Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n), b);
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

export function safetyFingerprint(a: SafetyIdentity, b: SafetyIdentity): Uint8Array {
  for (const k of [a.x25519PublicKey, a.ed25519PublicKey, b.x25519PublicKey, b.ed25519PublicKey])
    if (k.length !== 32) throw new Error('e2ee: safety keys must be 32 bytes');
  let value = hkdf(
    sha512,
    canonical(a, b),
    new Uint8Array(0),
    new TextEncoder().encode('waves/e2ee/safety/v1'),
    64,
  );
  for (let i = 0; i < 5_200; i++) value = sha512(value);
  return value;
}

/** 60 decimal digits, formatted as twelve groups of five. */
export function safetyNumber(a: SafetyIdentity, b: SafetyIdentity): string {
  const bytes = safetyFingerprint(a, b);
  const integer = BigInt(`0x${toHex(bytes)}`) % 10n ** 60n;
  const decimal = integer.toString().padStart(60, '0');
  return decimal.match(/.{5}/g)!.join(' ');
}
export function safetyQrPayload(a: SafetyIdentity, b: SafetyIdentity): string {
  return `waves-safety:v1:${toHex(safetyFingerprint(a, b))}`;
}
const toHex = (b: Uint8Array): string =>
  Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');

export interface VerificationBadge {
  readonly fingerprint: string;
  readonly verified: boolean;
}
export function updateVerificationBadge(
  previous: VerificationBadge | null,
  fingerprint: Uint8Array,
): VerificationBadge {
  const value = toHex(fingerprint);
  return {
    fingerprint: value,
    verified: previous?.fingerprint === value && previous.verified === true,
  };
}
