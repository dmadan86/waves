import { beforeEach, describe, expect, it, vi } from 'vitest';

const secure = vi.hoisted(() => ({ items: new Map<string, string>() }));
vi.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'after-first-unlock-this-device-only',
  getItemAsync: async (key: string) => secure.items.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => void secure.items.set(key, value),
  deleteItemAsync: async (key: string) => void secure.items.delete(key),
}));
vi.mock('expo-crypto', () => ({
  getRandomBytes: (length: number) => globalThis.crypto.getRandomValues(new Uint8Array(length)),
}));

beforeEach(() => {
  secure.items.clear();
  vi.resetModules();
});

describe('persisted E2EE device key rotation', () => {
  it('persists the rotated key and retired key across restart, then destroys the retired key after seven days', async () => {
    const device = await import('../src/e2ee/deviceKey');
    const core = await import('@waves/core');
    const t0 = 1_800_000_000_000;
    const ring = await device.loadDeviceKeyring('profile');
    const old = ring.current();
    ring.rotate(t0, (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
    const current = ring.current();
    await device.saveKeyring('profile', ring);

    vi.resetModules();
    const restarted = await import('../src/e2ee/deviceKey');
    const restored = await restarted.loadDeviceKeyring('profile');
    expect(Array.from(restored.current().publicKey)).toEqual(Array.from(current.publicKey));
    expect(
      restored.openWith(t0 + 1, (pair) => {
        if (pair.publicKey.some((byte, index) => byte !== old.publicKey[index]))
          throw new Error('not retired key');
        return true;
      }),
    ).toBe(true);
    const retiredPrivate = restored.exportState().previous!.pair.privateKey;
    restored.purge(t0 + core.e2ee.RETIRED_KEY_TTL_MS);
    await restarted.saveKeyring('profile', restored);
    expect(retiredPrivate.every((byte) => byte === 0)).toBe(true);
    vi.resetModules();
    const afterExpiry = await (await import('../src/e2ee/deviceKey')).loadDeviceKeyring('profile');
    expect(afterExpiry.exportState().previous).toBeNull();
  }, 15_000);

  it('opens in-flight envelope mail with the retired key but the new key cannot open it alone', async () => {
    const device = await import('../src/e2ee/deviceKey');
    const core = await import('@waves/core');
    const ring = await device.loadDeviceKeyring('profile');
    const old = ring.current();
    const peer = core.e2ee.generateDeviceKeyPair((n) =>
      globalThis.crypto.getRandomValues(new Uint8Array(n)),
    );
    const aad = { groupId: 'g', senderDevice: 'sender', recipientDevice: 'receiver', msgId: 'm' };
    const sealed = core.e2ee.seal3(
      { v: 1, msgId: 'm', ops: [] },
      aad,
      peer.privateKey,
      old.publicKey,
      2,
      1,
      (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)),
    );
    ring.rotate(Date.now(), (n) => globalThis.crypto.getRandomValues(new Uint8Array(n)));
    const current = ring.current();
    expect(() =>
      core.e2ee.open3(sealed, aad, {
        recipientPrivateKey: current.privateKey,
        expectedSenderSigKey: core.e2ee.signingPublicKey(peer.privateKey),
        expectedEpoch: 2,
      }),
    ).toThrow();
    expect(
      ring.openWith(
        Date.now(),
        (pair) =>
          core.e2ee.open3(sealed, aad, {
            recipientPrivateKey: pair.privateKey,
            expectedSenderSigKey: core.e2ee.signingPublicKey(peer.privateKey),
            expectedEpoch: 2,
          }).plaintext.msgId,
      ),
    ).toBe('m');
  }, 15_000);
});
