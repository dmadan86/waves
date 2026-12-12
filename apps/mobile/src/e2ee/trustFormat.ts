import { sha256, sha512 } from '@noble/hashes/sha2.js';

/**
 * Full device fingerprint: 256-bit hex (for the QR) and 60 digits (typed fallback, ~199 bits).
 * A short code would let a hostile relay grind device keys until the codes collide.
 */
export function deviceFingerprint(
  deviceId: string,
  x25519Key: Uint8Array,
  sigKey: Uint8Array,
): { hex: string; digits: string } {
  const id = new TextEncoder().encode(`waves-device-fp-v1:${deviceId}`);
  const input = new Uint8Array([...id, ...x25519Key, ...sigKey]);
  const hex = Array.from(sha256(input), (b) => b.toString(16).padStart(2, '0')).join('');
  const wide = sha512(input);
  let digits = '';
  for (let i = 0; i < 12; i++) {
    const n =
      (wide[i * 4]! * 0x1000000 +
        wide[i * 4 + 1]! * 0x10000 +
        wide[i * 4 + 2]! * 0x100 +
        wide[i * 4 + 3]!) >>>
      0;
    digits += String(n % 100000).padStart(5, '0');
  }
  return { hex, digits };
}

/** True when the scanned QR text or typed digits match this device's full fingerprint. */
export function fingerprintMatches(proof: string, fp: { hex: string; digits: string }): boolean {
  const text = proof.trim().toLowerCase();
  return text === fp.hex || text.replace(/\D/g, '') === fp.digits;
}

export function formatSafetyNumber(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length !== 60) throw new Error('Safety number must contain 60 digits');
  return digits.match(/.{5}/g)!.join(' ');
}
