import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ mailbox: null as any, pair: null as any, enabled: true }));
vi.mock('../src/e2ee/runtime', () => ({
  getActiveMailbox: () => fake.mailbox,
  getActiveE2eeProfileId: () => 'profile-a',
  ensureDeviceId: async () => 'own-device',
}));
vi.mock('../src/e2ee/deviceKey', () => ({ loadDeviceKey: async () => fake.pair }));

import { e2ee } from '@waves/core';
import { approveDevice, getTrustState } from '../src/e2ee/trust';
import { formatSafetyNumber, shortCode } from '../src/e2ee/trustFormat';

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

  it('returns the same six digit code regardless of key order', () => {
    const xKey = new Uint8Array(32).fill(11);
    const sigKey = new Uint8Array(32).fill(29);
    expect(shortCode(xKey, sigKey)).toBe(shortCode(sigKey, xKey));
    expect(shortCode(xKey, sigKey)).toMatch(/^\d{6}$/);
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

  it('publishes an epoch-advanced signed device_add for an eligible pending phone', async () => {
    await approveDevice('group', 'pending-device');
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
