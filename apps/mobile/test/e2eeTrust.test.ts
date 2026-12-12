import { beforeEach, describe, expect, it, vi } from 'vitest';

import { e2ee } from '@waves/core';
import { approveDevice, getTrustState } from '../src/e2ee/trust';
import { deviceFingerprint, fingerprintMatches, formatSafetyNumber } from '../src/e2ee/trustFormat';

const fake = vi.hoisted(() => ({ mailbox: null as any, pair: null as any, enabled: true }));
vi.mock('../src/e2ee/runtime', () => ({
  getActiveMailbox: () => fake.mailbox,
  getActiveE2eeProfileId: () => 'profile-a',
  ensureDeviceId: async () => 'own-device',
}));
vi.mock('../src/e2ee/deviceKey', () => ({ loadDeviceKey: async () => fake.pair }));

const ownPair = e2ee.generateDeviceKeyPair((n) => new Uint8Array(n).fill(7));
const peerKey = (n: number) => new Uint8Array(32).fill(n);

function fakeDirectory() {
  const entries = new Map<string, any>([
    ['own-device', { deviceId: 'own-device', memberId: 'member-a', active: true, trusted: true }],
    [
      'trusted-device',
      { deviceId: 'trusted-device', memberId: 'member-b', active: true, trusted: true },
    ],
  ]);
  return {
    epoch: 4,
    hasAdopted: () => true,
    getDevice: (id: string) => entries.get(id),
    exportState: () => ({
      members: [{ memberId: 'member-a' }, { memberId: 'member-b' }],
      devices: [...entries.values()],
    }),
  };
}

beforeEach(() => {
  fake.pair = ownPair;
  fake.enabled = true;
  const directory = fakeDirectory();
  const devices = [
    {
      deviceId: 'own-device',
      memberId: 'member-a',
      publicKey: ownPair.publicKey,
      sigKey: e2ee.signingPublicKey(ownPair.privateKey),
      kv: 3,
    },
    {
      deviceId: 'trusted-device',
      memberId: 'member-b',
      publicKey: peerKey(3),
      sigKey: peerKey(4),
      kv: 3,
    },
    {
      deviceId: 'pending-device',
      memberId: 'member-b',
      publicKey: peerKey(5),
      sigKey: peerKey(6),
      kv: 3,
    },
    {
      deviceId: 'quarantined-device',
      memberId: 'member-b',
      publicKey: peerKey(8),
      sigKey: peerKey(9),
      kv: 3,
    },
  ];
  const published: any[] = [];
  fake.mailbox = {
    v3Enabled: async () => fake.enabled,
    groupDevices: async () => devices,
    getDirectory: async () => directory,
    trustMeta: async (key: string) =>
      key.includes('quarantined-device') ? 'sender-key-changed' : null,
    safetyOf: async (_group: string, id: string) =>
      id === 'own-device' ? null : { number: '12345'.repeat(12), fingerprint: `fp:${id}` },
    isVerified: async (_group: string, id: string) => id === 'trusted-device',
    markVerified: async () => undefined,
    publishControlOp: async (_group: string, op: unknown) => {
      published.push(op);
    },
    published,
  };
});

describe('E2EE trust display helpers', () => {
  it('formats a 60-digit safety number as twelve groups of five', () => {
    expect(formatSafetyNumber('1234567890'.repeat(6))).toBe(
      '12345 67890 12345 67890 12345 67890 12345 67890 12345 67890 12345 67890',
    );
  });

  it('rejects malformed safety numbers instead of displaying a partial value', () => {
    expect(() => formatSafetyNumber('12345')).toThrow('60 digits');
  });

  it('derives a full 256-bit fingerprint plus 60 digits and matches only the exact keys', () => {
    const xKey = new Uint8Array(32).fill(11);
    const sigKey = new Uint8Array(32).fill(29);
    const fp = deviceFingerprint('dev', xKey, sigKey);
    expect(fp.hex).toMatch(/^[0-9a-f]{64}$/);
    expect(fp.digits).toMatch(/^\d{60}$/);
    expect(fingerprintMatches(fp.hex, fp)).toBe(true);
    expect(fingerprintMatches(formatSafetyNumber(fp.digits), fp)).toBe(true);
    const other = deviceFingerprint('dev', xKey, new Uint8Array(32).fill(30));
    expect(fingerprintMatches(other.hex, fp)).toBe(false);
    expect(fingerprintMatches('123456', fp)).toBe(false);
  });

  it('keeps trust hidden with the flag off and reports pending, trusted and quarantined devices', async () => {
    fake.enabled = false;
    expect(await getTrustState('group')).toEqual({ enabled: false, ownDevice: null, members: [] });
    fake.enabled = true;
    const result = await getTrustState('group');
    const devices = result.members.flatMap((member) => member.devices);
    expect(devices.find((device) => device.deviceId === 'trusted-device')).toMatchObject({
      status: 'trusted',
      verified: true,
    });
    expect(devices.find((device) => device.deviceId === 'pending-device')).toMatchObject({
      status: 'pending',
      verified: false,
    });
    expect(devices.find((device) => device.deviceId === 'quarantined-device')?.status).toBe(
      'quarantined',
    );
  });

  it('builds the own fingerprint from the locally stored X25519 public key', async () => {
    fake.mailbox.groupDevices = async () => [
      {
        deviceId: 'own-device',
        memberId: 'member-a',
        publicKey: peerKey(99),
        sigKey: e2ee.signingPublicKey(ownPair.privateKey),
        kv: 3,
      },
    ];
    const result = await getTrustState('group');
    expect(result.ownDevice?.fingerprint).toEqual(
      deviceFingerprint('own-device', ownPair.publicKey, e2ee.signingPublicKey(ownPair.privateKey)),
    );
  });

  it('publishes an epoch-advanced signed device_add for an eligible pending phone', async () => {
    const proof = deviceFingerprint('pending-device', peerKey(5), peerKey(6)).hex;
    await expect(approveDevice('group', 'pending-device', '123456')).rejects.toThrow(
      'does not match',
    );
    // The relay swaps the key after the new phone showed its code: the old proof no longer matches.
    const swapped = deviceFingerprint('pending-device', peerKey(5), peerKey(7)).hex;
    await expect(approveDevice('group', 'pending-device', swapped)).rejects.toThrow(
      'does not match',
    );
    expect(fake.mailbox.published).toHaveLength(0);
    await approveDevice('group', 'pending-device', proof);
    const op = fake.mailbox.published[0];
    expect(op).toMatchObject({
      kind: 'device_add',
      groupId: 'group',
      epoch: 5,
      signerDeviceId: 'own-device',
      device: { deviceId: 'pending-device' },
    });
    expect(op.signature).toBeInstanceOf(Uint8Array);
  });
});
