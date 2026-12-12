/** Ed25519 identity signing keys are deterministically derived from device X25519 seeds. */
import { ed25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

const INFO = new TextEncoder().encode('waves/e2ee/sign/v1');

export function signingPrivateKey(deviceSeed: Uint8Array): Uint8Array {
  if (deviceSeed.length !== 32) throw new Error('e2ee: device seed must be 32 bytes');
  return hkdf(sha256, deviceSeed, new Uint8Array(0), INFO, 32);
}

export function signingPublicKey(deviceSeed: Uint8Array): Uint8Array {
  return ed25519.getPublicKey(signingPrivateKey(deviceSeed));
}

export function signDevice(deviceSeed: Uint8Array, message: Uint8Array): Uint8Array {
  return ed25519.sign(message, signingPrivateKey(deviceSeed));
}

export function verifyDeviceSignature(
  signature: Uint8Array,
  message: Uint8Array,
  publicKey: Uint8Array,
): boolean {
  if (signature.length !== 64 || publicKey.length !== 32) return false;
  try {
    return ed25519.verify(signature, message, publicKey);
  } catch {
    return false;
  }
}
