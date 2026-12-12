import { describe, expect, it } from 'vitest';
import { generateDeviceKeyPair } from '../src/e2ee/keys';
import { seal3, open3, peekEpoch, peekCounter } from '../src/e2ee/envelope3';
import { signingPublicKey, signDevice, verifyDeviceSignature } from '../src/e2ee/sign';
import {
  Directory,
  signDirectoryOp,
  membershipIsStale,
  acceptSenderEpoch,
} from '../src/e2ee/membership';
import { DeviceKeyring, RETIRED_KEY_TTL_MS } from '../src/e2ee/keyring';
import { safetyNumber, safetyFingerprint, updateVerificationBadge } from '../src/e2ee/safety';

const rand = (seed: number) => (n: number) =>
  Uint8Array.from({ length: n }, (_, i) => (seed + i * 29) & 255);
const aad = { groupId: 'g1', senderDevice: 'd1', recipientDevice: 'd2', msgId: 'm1' };
const plain = { v: 1 as const, msgId: 'm1', ops: [{ op: 'put', amount: 42 }] };

describe('v3 authenticated E2EE primitives', () => {
  it('derives signing identity and verifies signatures', () => {
    const seed = rand(2)(32),
      pub = signingPublicKey(seed),
      message = new TextEncoder().encode('payload');
    expect(verifyDeviceSignature(signDevice(seed, message), message, pub)).toBe(true);
    expect(
      verifyDeviceSignature(signDevice(seed, message), new TextEncoder().encode('other'), pub),
    ).toBe(false);
  });
  it('round trips v3 and binds routing, epoch, signature, ciphertext and sender attribution', () => {
    const senderSeed = rand(1)(32),
      recipient = generateDeviceKeyPair(rand(9));
    const env = seal3(plain, aad, senderSeed, recipient.publicKey, 7, 5, rand(45));
    expect(peekEpoch(env)).toBe(7);
    expect(peekCounter(env)).toBe(5);
    expect(env.slice(0, 3)).toEqual(Uint8Array.of(0x57, 0x33, 3));
    expect(
      open3(env, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(senderSeed),
        expectedEpoch: 7,
      }).plaintext,
    ).toEqual({ ...plain, kv: 3 });
    expect(() =>
      open3(
        env,
        { ...aad, groupId: 'other' },
        {
          recipientPrivateKey: recipient.privateKey,
          expectedSenderSigKey: signingPublicKey(senderSeed),
          expectedEpoch: 7,
        },
      ),
    ).toThrow();
    expect(() =>
      open3(
        env,
        { ...aad, recipientDevice: 'd3' },
        {
          recipientPrivateKey: recipient.privateKey,
          expectedSenderSigKey: signingPublicKey(senderSeed),
          expectedEpoch: 7,
        },
      ),
    ).toThrow();
    expect(() =>
      open3(env, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(rand(90)(32)),
        expectedEpoch: 7,
      }),
    ).toThrow(/signature/);
    expect(() =>
      open3(env, aad, {
        recipientPrivateKey: generateDeviceKeyPair(rand(33)).privateKey,
        expectedSenderSigKey: signingPublicKey(senderSeed),
        expectedEpoch: 7,
      }),
    ).toThrow();
    expect(() =>
      open3(env, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(senderSeed),
        expectedEpoch: 6,
      }),
    ).toThrow('e2ee: unknown newer epoch');
    expect(
      open3(env, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(senderSeed),
        expectedEpoch: 8,
        acceptHistoricalEpoch: (e, d) => e === 7 && d === aad.senderDevice,
      }).epoch,
    ).toBe(7);
    let counter: number | undefined;
    open3(env, aad, {
      recipientPrivateKey: recipient.privateKey,
      expectedSenderSigKey: signingPublicKey(senderSeed),
      expectedEpoch: 8,
      acceptHistoricalEpoch: (_e, _d, c) => {
        counter = c;
        return true;
      },
    });
    expect(counter).toBe(5);
    // The counter is signed: rewriting it breaks the signature.
    const forgedCounter = env.slice();
    forgedCounter[10] = 1;
    expect(() =>
      open3(forgedCounter, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(senderSeed),
        expectedEpoch: 7,
      }),
    ).toThrow('e2ee: invalid sender signature');
    // No predicate (or a removed device, sent after its removal): an old epoch is refused.
    const old = {
      recipientPrivateKey: recipient.privateKey,
      expectedSenderSigKey: signingPublicKey(senderSeed),
      expectedEpoch: 8,
    };
    expect(() => open3(env, aad, old)).toThrow('e2ee: stale membership epoch');
    expect(() => open3(env, aad, { ...old, acceptHistoricalEpoch: () => false })).toThrow(
      'e2ee: stale membership epoch',
    );
    const tamperOffsets = Array.from({ length: 67 }, (_, i) => i).concat(
      Array.from({ length: 64 }, (_, i) => env.length - 64 + i),
    );
    for (const i of tamperOffsets) {
      const changed = env.slice();
      changed[i] = changed[i]! ^ 1;
      expect(() =>
        open3(changed, aad, {
          recipientPrivateKey: recipient.privateKey,
          expectedSenderSigKey: signingPublicKey(senderSeed),
          expectedEpoch: 7,
        }),
      ).toThrow();
    }
  });
  it('rejects a valid envelope falsely attributed to another member', () => {
    const seed = rand(10)(32),
      recipient = generateDeviceKeyPair(rand(20));
    const env = seal3(plain, aad, seed, recipient.publicKey, 1, 1, rand(90));
    expect(() =>
      open3(env, aad, {
        recipientPrivateKey: recipient.privateKey,
        expectedSenderSigKey: signingPublicKey(rand(11)(32)),
        expectedEpoch: 1,
      }),
    ).toThrow();
  });
  it('rotates and keeps only seven days of in-flight decrypt capability', () => {
    const old = generateDeviceKeyPair(rand(1)),
      ring = new DeviceKeyring(old, 0);
    const next = ring.rotate(1_000, rand(5));
    expect(next.publicKey).not.toEqual(old.publicKey);
    expect(
      ring.openWith(1_000 + RETIRED_KEY_TTL_MS - 1, (pair) => {
        if (pair === next) throw Error('wrong key');
        return pair.publicKey;
      }),
    ).toEqual(old.publicKey);
    ring.purge(1_000 + RETIRED_KEY_TTL_MS);
    expect(old.privateKey.every((v) => v === 0)).toBe(true);
    expect(() =>
      ring.openWith(1_000 + RETIRED_KEY_TTL_MS, () => {
        throw Error('cannot decrypt');
      }),
    ).toThrow('cannot decrypt');
  });
  it('enforces signed directory approval, removal, baseline trust, replay and epoch freshness', () => {
    const adminSeed = rand(1)(32),
      userSeed = rand(2)(32),
      fakeSeed = rand(3)(32);
    const admin = {
      deviceId: 'admin-phone',
      memberId: 'admin',
      x25519Key: rand(11)(32),
      sigKey: signingPublicKey(adminSeed),
      kv: 3 as const,
    };
    const stranger = {
      deviceId: 'user-phone',
      memberId: 'user',
      x25519Key: rand(12)(32),
      sigKey: signingPublicKey(userSeed),
      kv: 3 as const,
    };
    const directory = new Directory('g', {
      epoch: 0,
      members: [{ memberId: 'admin', admin: true, active: true }],
      devices: [admin],
    });
    expect(directory.canSend('unknown', true)).toBe(false);
    expect(directory.recipients()).toHaveLength(1);
    const add = signDirectoryOp(
      { kind: 'member_add', memberId: 'user', devices: [stranger] },
      'g',
      1,
      admin.deviceId,
      adminSeed,
    );
    expect(directory.apply(add)).toBe(true);
    expect(directory.apply(add)).toBe(false);
    const phone2 = {
      ...stranger,
      deviceId: 'user-phone-2',
      x25519Key: rand(13)(32),
      sigKey: signingPublicKey(rand(4)(32)),
    };
    const forged = signDirectoryOp(
      { kind: 'device_add', device: { ...phone2, deviceId: 'forged-phone' } },
      'g',
      2,
      stranger.deviceId,
      fakeSeed,
    );
    expect(() => directory.apply(forged)).toThrow(/signature/);
    const approved = signDirectoryOp(
      { kind: 'device_add', device: phone2 },
      'g',
      2,
      stranger.deviceId,
      userSeed,
    );
    directory.apply(approved);
    expect(directory.recipients().some((d) => d.deviceId === phone2.deviceId)).toBe(true);
    const remove = signDirectoryOp(
      { kind: 'member_remove', memberId: 'user', lastSeen: { 'user-phone': 5 } },
      'g',
      3,
      admin.deviceId,
      adminSeed,
    );
    directory.apply(remove, 10_000);
    // Removed device: in-flight mail up to the counter the remover saw is accepted; a backdated
    // message above it, a message at the removal epoch, or an unknown device is not.
    expect(directory.acceptHistorical('user-phone', 2, 5)).toBe(true);
    expect(directory.acceptHistorical('user-phone', 2, 6)).toBe(false);
    expect(directory.acceptHistorical('user-phone', 3, 1)).toBe(false);
    expect(directory.acceptHistorical('unknown-phone', 2, 1)).toBe(false);
    expect(directory.getDevice(stranger.deviceId)?.active).toBe(false);
    expect(directory.recipients().some((d) => d.memberId === 'user')).toBe(false);
    expect(directory.canSend('user-phone', true)).toBe(false);
    expect(membershipIsStale(0, 24 * 60 * 60 * 1000, true)).toBe(true);
    expect(membershipIsStale(0, 30 * 24 * 60 * 60 * 1000, false)).toBe(false);
    expect(acceptSenderEpoch(2, 3, 2)).toBe(false);
  });
  it('makes symmetric safety numbers and clears verification when a key changes', () => {
    const a = { stableId: 'a', x25519PublicKey: rand(1)(32), ed25519PublicKey: rand(2)(32) };
    const b = { stableId: 'b', x25519PublicKey: rand(3)(32), ed25519PublicKey: rand(4)(32) };
    const aSide = safetyNumber(a, b),
      bSide = safetyNumber(b, a);
    expect(aSide).toBe(bSide);
    expect(aSide.replaceAll(' ', '')).toMatch(/^\d{60}$/);
    const fp = safetyFingerprint(a, b),
      verified = {
        fingerprint: Array.from(fp, (x) => x.toString(16).padStart(2, '0')).join(''),
        verified: true,
      };
    expect(updateVerificationBadge(verified, fp).verified).toBe(true);
    const changed = {
      ...b,
      x25519PublicKey: Uint8Array.from(b.x25519PublicKey, (v, i) => (i ? v : v ^ 1)),
    };
    expect(safetyNumber(a, changed)).not.toBe(aSide);
    expect(updateVerificationBadge(verified, safetyFingerprint(a, changed)).verified).toBe(false);
  });

  it('a key rotation only counts when a trusted device signed it', () => {
    const adminSeed = rand(31)(32);
    const admin = {
      deviceId: 'a1',
      memberId: 'admin',
      x25519Key: rand(32)(32),
      sigKey: signingPublicKey(adminSeed),
      kv: 3 as const,
    };
    const directory = new Directory('g', {
      epoch: 1,
      members: [{ memberId: 'admin', admin: true, active: true }],
      devices: [admin],
    });
    const newKey = signingPublicKey(rand(33)(32));
    const forged = signDirectoryOp(
      { kind: 'key_rotate', deviceId: 'a1', x25519Key: rand(34)(32), sigKey: newKey, kv: 3 },
      'g',
      2,
      'a1',
      rand(35)(32), // not the admin's key
    );
    expect(() => directory.apply(forged)).toThrow(/signature/);
    expect(directory.wasRotatedBySignedOp('a1', newKey)).toBe(false);
    const good = signDirectoryOp(
      { kind: 'key_rotate', deviceId: 'a1', x25519Key: rand(34)(32), sigKey: newKey, kv: 3 },
      'g',
      2,
      'a1',
      adminSeed,
    );
    expect(directory.apply(good)).toBe(true);
    expect(directory.wasRotatedBySignedOp('a1', newKey)).toBe(true);
    // The baseline key was never rotated by an op.
    expect(directory.wasRotatedBySignedOp('a1', admin.sigKey)).toBe(false);
  });
});
