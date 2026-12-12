import { e2ee } from '@waves/core';
import { describe, expect, it, vi } from 'vitest';

import { fromBytea, toBytea } from '../src/e2ee/deviceKey';
import { base64ToBytes } from '../src/sync/rowCipher';
import { pairCacheKey } from '../src/e2ee/mailbox';
import { FakeServer, phone } from './e2eeFake';

vi.mock('expo-secure-store', () => ({}));
vi.mock('expo-crypto', () => ({}));

const G = 'group-1';

function world() {
  const server = new FakeServer();
  server.groups.set(G, [
    { memberId: 'mA', profileId: 'pA' },
    { memberId: 'mB', profileId: 'pB' },
  ]);
  return server;
}

const prop = { name: 'Flat 4', currency: 'INR', status: 'active' };

describe('stale device return', () => {
  it('asks for a snapshot when the server says this device was stale', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await b.sync();
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G))).toEqual(['p1']);
    // While b was stale nothing was addressed to it.
    await a.set(G, 'p2', 'property', prop);
    await a.mailbox.flushOutbox();
    server.mailbox.length = 0;
    a.clock.t += 2 * 3_600_000;
    server.staleDevices.add(await b.deviceId());
    await b.sync();
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G)).sort()).toEqual(['p1', 'p2']);
  });
});

describe('partner device changes', () => {
  it('validates a single operation against the v3 wire limit', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    await a.deviceId();
    await expect(a.space.queue(G, [{ op: 'large', value: 'x'.repeat(65_200) }])).rejects.toThrow(
      'too large to sync',
    );
  });

  it('retains a targeted snapshot for a listed but unapproved device', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.enableV3();
    await b.enableV3();
    await a.set(G, 'initial', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    const pending = phone(server, 'pB', 'mB', 3, a.clock, [G]);
    const pendingId = await pending.deviceId();
    await pending.enableV3();
    await a.space.queue(G, [{ op: 'snapshot-answer' }], pendingId);
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(1);
    server.groups.set(G, [{ memberId: 'mA', profileId: 'pA' }]);
    a.mailbox.forgetDevices();
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(0);
  });

  it('seals to a partner device registered after the directory was cached', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox(); // caches the directory with one B device
    const b2 = phone(server, 'pB', 'mB', 3, a.clock, [G]);
    const b2Id = await b2.deviceId();
    await a.set(G, 'p2', 'property', prop);
    await a.mailbox.flushOutbox(); // well inside the 60s cache
    expect(server.mailbox.some((m) => m.recipient_device_id === b2Id)).toBe(true);
  });

  it('a phone whose device id changed asks for a snapshot', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await b.sync();
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G))).toEqual(['p1']);
    await a.set(G, 'p2', 'property', prop); // goes to the old B id only
    await a.mailbox.flushOutbox();
    server.mailbox.length = 0;
    b.rotateDevice(9);
    a.clock.t += 2 * 3_600_000;
    await b.sync();
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G)).sort()).toEqual(['p1', 'p2']);
  });

  it('does not queue a fresh snapshot request every round while housekeeping keeps failing', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await b.sync();
    await a.sync();
    await b.sync();
    b.rotateDevice(9);
    server.failDirectory = 1000;
    for (let i = 0; i < 5; i++) {
      b.clock.t += 120_000;
      await b.sync().catch(() => undefined);
    }
    expect(b.store.outbox.size).toBeLessThanOrEqual(1);
  });
});

describe('signed membership control ops', () => {
  it('delivers a key rotation signed by the old pinned identity', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.enableV3();
    await b.enableV3();
    await a.set(G, 'initial', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    const old = a.key;
    const fresh = e2ee.generateDeviceKeyPair((length) => new Uint8Array(length).fill(9));
    const aId = await a.deviceId();
    a.replacePair(fresh);
    const directory = await a.mailbox.getDirectory(G);
    const op = e2ee.signDirectoryOp(
      {
        kind: 'key_rotate',
        deviceId: aId,
        x25519Key: fresh.publicKey,
        sigKey: e2ee.signingPublicKey(fresh.privateKey),
        kv: 3,
      },
      G,
      directory!.epoch + 1,
      aId,
      old.privateKey,
    );
    const original = e2ee.seal3;
    const seeds: Uint8Array[] = [];
    vi.spyOn(e2ee, 'seal3').mockImplementation((...args) => {
      seeds.push(args[2]);
      return original(...args);
    });
    await a.mailbox.publishControlOp(G, op, old.privateKey);
    await a.mailbox.flushOutbox();
    expect(
      seeds.some(
        (seed) =>
          seed.length === old.privateKey.length &&
          seed.every((byte, index) => byte === old.privateKey[index]),
      ),
    ).toBe(true);
    vi.mocked(e2ee.seal3).mockRestore();
    await b.sync();
    expect((await b.mailbox.getDirectory(G))?.getDevice(aId)?.sigKey).toEqual(
      e2ee.signingPublicKey(fresh.privateKey),
    );
  });

  it('recovers a queued control op when persisting its local epoch initially fails', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.enableV3();
    await b.enableV3();
    await a.set(G, 'initial', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    const aDirectory = await a.mailbox.getDirectory(G);
    const before = aDirectory!.epoch;
    const op = e2ee.signDirectoryOp(
      { kind: 'member_remove', memberId: 'mB' },
      G,
      before + 1,
      await a.deviceId(),
      a.key.privateKey,
    );
    a.failMetaSet(`directory:${G}`);
    await expect(a.mailbox.publishControlOp(G, op)).rejects.toThrow();
    expect((await a.mailbox.getDirectory(G))?.epoch).toBe(before);
    expect(a.store.outbox.size).toBe(1);
    await a.mailbox.flushOutbox();
    expect((await a.mailbox.getDirectory(G))?.epoch).toBe(before + 1);
  });

  it('applies and persists a removal, then excludes that member from later sends', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.enableV3();
    await b.enableV3();
    await a.set(G, 'before', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    const aId = await a.deviceId();
    const bId = await b.deviceId();
    const changes: string[] = [];
    b.mailbox.onDirectoryChange((_group, kind) => changes.push(kind));
    const remove = e2ee.signDirectoryOp(
      { kind: 'member_remove', memberId: 'mB' },
      G,
      1,
      aId,
      a.key.privateKey,
    );
    await a.mailbox.publishControlOp(G, remove);
    await a.mailbox.flushOutbox();
    expect(server.mailbox.some((row) => row.recipient_device_id === bId)).toBe(true);
    await b.sync();
    expect((await b.mailbox.getDirectory(G))?.getDevice(bId)?.active).toBe(false);
    expect(changes).toContain('member_remove');
    await a.set(G, 'after', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(server.mailbox.some((row) => row.recipient_device_id === bId)).toBe(false);
    a.recreateMailbox();
    expect((await a.mailbox.getDirectory(G))?.getDevice(bId)?.active).toBe(false);
  });

  it('queues a signed catch-up before resuming stale membership sends', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.enableV3();
    await b.enableV3();
    await a.set(G, 'initial', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    const bId = await b.deviceId();
    const before = server.directoryCalls;
    server.mailbox.length = 0;
    a.clock.t += 24 * 60 * 60 * 1000;
    await a.meta.set(`directory-seen:${G}`, String(a.clock.t - 24 * 60 * 60 * 1000));
    await a.set(G, 'paused', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(server.directoryCalls).toBeGreaterThan(before);
    expect(server.mailbox.some((row) => row.recipient_device_id === bId)).toBe(true);
    await b.sync();
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(0);
  });
});

describe('housekeeping failures', () => {
  it('skips a group the server no longer lets this phone into, silently, every round', async () => {
    const server = world();
    server.groups.set('group-lost', [{ memberId: 'mC', profileId: 'pC' }]);
    const a = phone(server, 'pA', 'mA', 1, undefined, [G, 'group-lost']);
    await a.deviceId();
    for (let i = 0; i < 6; i++) {
      a.clock.t += 120_000;
      await a.sync().catch(() => undefined);
    }
    expect(a.reports.map((r) => r.where).filter((w) => w.startsWith('e2ee.housekeeping'))).toEqual(
      [],
    );
  });

  it('turns a group the server no longer lets this phone into a read-only former copy', async () => {
    const server = world();
    server.groups.set('group-lost', [{ memberId: 'mC', profileId: 'pC' }]);
    const a = phone(server, 'pA', 'mA', 1, undefined, [G, 'group-lost']);
    await a.deviceId();
    await a.set('group-lost', 'p1', 'property', prop);
    for (let i = 0; i < 3; i++) {
      a.clock.t += 120_000;
      await a.sync().catch(() => undefined);
    }
    expect(a.space.hasFormer('group-lost')).toBe(true);
    expect(a.space.formerGroups().map((g) => g.groupId)).toEqual(['former:group-lost']);
    expect(a.space.liveGroupIds()).not.toContain('group-lost');
    expect(a.reports.map((r) => r.where).filter((w) => w.startsWith('e2ee.housekeeping'))).toEqual(
      [],
    );
  });

  it('a transient failure is retried silently, a persistent one is reported', async () => {
    const server = world();
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    await b.deviceId();
    await b.sync(); // settle first-run work
    server.failDirectory = 2;
    b.clock.t += 120_000; // past the directory cache
    await b.sync().catch(() => undefined);
    await b.sync().catch(() => undefined);
    expect(b.reports.map((r) => r.where)).not.toContain('e2ee.housekeeping.directory');
    server.failDirectory = 100;
    for (let i = 0; i < 6; i++) {
      b.clock.t += 120_000;
      await b.sync().catch(() => undefined);
    }
    expect(b.reports.map((r) => r.where)).toContain('e2ee.housekeeping.directory');
  });
});

describe('mailbox send', () => {
  it('batches fanout for twelve members with three devices each within server call limits', async () => {
    const server = world();
    server.groups.set(
      G,
      Array.from({ length: 12 }, (_, i) => ({ memberId: `m${i}`, profileId: `p${i}` })),
    );
    const sender = phone(server, 'p0', 'm0', 1, undefined, [G]);
    const senderSibling1 = phone(server, 'p0', 'm0', 11, sender.clock, [G]);
    const senderSibling2 = phone(server, 'p0', 'm0', 12, sender.clock, [G]);
    const peers = Array.from({ length: 11 }, (_, i) =>
      Array.from({ length: 3 }, (_, j) =>
        phone(server, `p${i + 1}`, `m${i + 1}`, 20 + i * 3 + j, sender.clock, [G]),
      ),
    ).flat();
    await Promise.all([sender, senderSibling1, senderSibling2, ...peers].map((p) => p.deviceId()));
    await sender.set(G, 'fanout', 'property', { ...prop, occupants: 12 });
    await sender.mailbox.flushOutbox();
    expect(server.sends.reduce((sum, send) => sum + send.items, 0)).toBe(35);
    expect(server.sends.every((send) => send.items <= 200)).toBe(true);
    expect(new Set(server.sends.flatMap((send) => send.ids)).size).toBe(35);
  });

  it('isolates cached pair keys when two accounts share the same peer device', () => {
    expect(pairCacheKey('account-a-device', 'shared-peer', 'v2')).not.toBe(
      pairCacheKey('account-b-device', 'shared-peer', 'v2'),
    );
  });
  it('retains a partially sealed message and retries the failed recipient', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    const c = phone(server, 'pB', 'mB', 3);
    await Promise.all([a.deviceId(), b.deviceId(), c.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    const seal = e2ee.seal;
    const failedRecipient = await b.deviceId();
    vi.spyOn(e2ee, 'seal').mockImplementation((key, plaintext, aad, nonce) => {
      if (aad.recipientDevice === failedRecipient) throw new Error('temporary key failure');
      return seal(key, plaintext, aad, nonce);
    });
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(1);
    expect(server.mailbox).toHaveLength(1);
    vi.mocked(e2ee.seal).mockRestore();
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(0);
    expect(server.mailbox).toHaveLength(2);
    expect(seal).toBeDefined();
  });

  it('keeps an outbox item when there are zero recipient devices', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    await a.deviceId();
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(1);
  });

  it('does not send an outbox item owned by another profile', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    const row = [...a.store.outbox.values()][0]!;
    row.msg = { ...(row.msg as Record<string, unknown>), owner: 'pB' } as typeof row.msg;
    await a.mailbox.flushOutbox();
    expect(server.mailbox).toHaveLength(0);
    expect(a.store.outbox.has(row.id)).toBe(true);
  });

  it('does not let a no-recipient group block a later group', async () => {
    const server = world();
    server.groups.set('group-2', [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mC', profileId: 'pC' },
    ]);
    const a = phone(server, 'pA', 'mA', 1);
    const c = phone(server, 'pC', 'mC', 2);
    await Promise.all([a.deviceId(), c.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.set('group-2', 'p2', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(server.mailbox.map((row) => row.group_id)).toEqual(['group-2']);
    expect(a.store.outbox.size).toBe(1);
  });

  it('a send refused as not-a-member retires the group and leaves nothing blocked', async () => {
    const server = world();
    server.groups.set('group-lost', [{ memberId: 'mC', profileId: 'pC' }]);
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set('group-lost', 'l1', 'property', prop);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    // The other group still went out; the lost one is a read-only former copy with an empty outbox.
    expect(server.mailbox).toHaveLength(1);
    expect(a.store.outbox.size).toBe(0);
    expect(a.space.hasFormer('group-lost')).toBe(true);
    expect(await a.mailbox.failedOutboxGroups()).toEqual([]);
    expect(a.reports.map((r) => r.where)).not.toContain('e2ee.send.membership:group-lost');
  });

  it('a re-added member gets the group back live: sends work and the partner resyncs', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G))).toEqual(['p1']);
    // A is removed on the server; its next send is refused and the space becomes a former copy.
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    await a.set(G, 'p2', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(a.space.hasFormer(G)).toBe(true);
    // A is added back under the same group id; B writes meanwhile.
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
    ]);
    await b.set(G, 'p3', 'property', prop);
    for (let i = 0; i < 4; i++) {
      a.clock.t += 120_000;
      await a.sync().catch(() => undefined);
      await b.sync().catch(() => undefined);
    }
    expect(a.space.hasFormer(G)).toBe(false);
    expect(a.space.liveGroupIds()).toContain(G);
    await a.set(G, 'p4', 'property', prop);
    await a.sync();
    await b.sync();
    expect(Object.keys(b.data(G)).sort()).toContain('p4');
    expect(Object.keys(a.data(G)).sort()).toEqual(expect.arrayContaining(['p1', 'p3', 'p4']));
  });

  it('a rejoining member receives only records inside the member history grant', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
    const aOld = phone(server, 'pA', 'mA', 3, a.clock, [G]); // A's other phone: the edit goes there
    await Promise.all([a.deviceId(), b.deviceId(), aOld.deviceId()]);
    await a.set(G, 'p1', 'property', { ...prop, occupants: 22 });
    await a.sync();
    await b.sync();
    expect(b.data(G)['p1']).toMatchObject({ occupants: 22 });
    // B is removed; B's refused send retires its copy. A edits meanwhile (sent to nobody).
    server.groups.set(G, [{ memberId: 'mA', profileId: 'pA' }]);
    b.clock.t += 1000;
    await b.set(G, 'p9', 'property', prop);
    await b.mailbox.flushOutbox();
    expect(b.space.hasFormer(G)).toBe(true);
    a.clock.t += 5000;
    await a.set(G, 'p1', 'property', { ...prop, occupants: 40 });
    await a.sync();
    // B is added back under the same group id.
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
    ]);
    await a.mailbox.setHistoryGrant(G, 'pB', { mode: 'none', since: b.clock.t });
    for (let i = 0; i < 5; i++) {
      a.clock.t += 120_000;
      await b.sync().catch(() => undefined);
      await a.sync().catch(() => undefined);
    }
    await b.sync();
    expect(b.space.hasFormer(G)).toBe(false);
    expect(b.data(G)['p1']).toMatchObject({ occupants: 22 }); // pre-grant record was refused
  });

  describe('history grant lookup fails closed', () => {
    async function resync(
      setup: (a: ReturnType<typeof phone>, server: FakeServer) => Promise<void>,
    ) {
      const server = world();
      const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
      const b = phone(server, 'pB', 'mB', 2, a.clock, [G]);
      await Promise.all([a.deviceId(), b.deviceId()]);
      // B is not in the group while A writes, so p1 can only reach B through a snapshot answer.
      server.groups.set(G, [{ memberId: 'mA', profileId: 'pA' }]);
      a.mailbox.forgetDevices();
      await a.set(G, 'p1', 'property', { ...prop, occupants: 22 });
      await a.mailbox.flushOutbox();
      a.store.outbox.clear();
      server.groups.set(G, [
        { memberId: 'mA', profileId: 'pA' },
        { memberId: 'mB', profileId: 'pB' },
      ]);
      a.mailbox.forgetDevices();
      await setup(a, server);
      a.clock.t += 5000;
      await b.mailbox.requestResync(G);
      for (let i = 0; i < 4; i++) {
        a.clock.t += 120_000;
        await a.sync().catch(() => undefined);
        await b.sync().catch(() => undefined);
      }
      return { a, b };
    }

    it('no stored grant for a known member means all (the agreed default)', async () => {
      const { b } = await resync(async () => undefined);
      expect(b.data(G)['p1']).toMatchObject({ occupants: 22 });
    });

    it('a stored grant that does not parse means none from now, never all', async () => {
      const { b } = await resync(async (a) => {
        await a.meta.set(`history-grant:${G}:pB`, '{not json');
      });
      expect(b.data(G)['p1']).toBeUndefined();
    });

    it('an unknown requester is refreshed once, then skipped without an answer', async () => {
      const { a, b } = await resync(async (_a, server) => {
        server.hideProfileIds = true;
      });
      expect(b.data(G)['p1']).toBeUndefined();
      expect(a.store.outbox.size).toBe(0);
    });
  });

  it('drops queued messages of a refused group even when it holds no records', async () => {
    const server = world();
    server.groups.set('group-lost', [{ memberId: 'mC', profileId: 'pC' }]);
    const a = phone(server, 'pA', 'mA', 1);
    await a.deviceId();
    await a.space.queue('group-lost', [{ op: 'resync_req' }]);
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(0);
    expect(await a.mailbox.failedOutboxGroups()).toEqual([]);
  });

  it('expires an outbox item before receipt cleanup and reports the permanent reason', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    const row = [...a.store.outbox.values()][0]!;
    row.createdAt = new Date(a.clock.t - 26 * 24 * 60 * 60 * 1000).toISOString();
    await a.mailbox.flushOutbox();
    expect(server.mailbox).toHaveLength(0);
    expect(await a.mailbox.failedOutboxGroups()).toEqual([{ groupId: G, reason: 'expired' }]);
  });

  it('drops only expired rows and continues sending later rows for the group', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'old', 'property', prop);
    const old = [...a.store.outbox.values()][0]!;
    old.createdAt = new Date(a.clock.t - 26 * 24 * 60 * 60 * 1000).toISOString();
    await a.set(G, 'new', 'property', { ...prop, name: 'Later' });
    await a.mailbox.flushOutbox();
    expect(server.mailbox.length).toBeGreaterThan(0);
    expect([...a.store.outbox.values()].map((row) => row.id)).not.toContain(old.id);
    expect(await a.mailbox.failedOutboxGroups()).toEqual([{ groupId: G, reason: 'expired' }]);
  });

  it('rejects an oversized local edit before it is committed', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    await expect(a.set(G, 'large', 'property', { note: 'x'.repeat(70_000) })).rejects.toMatchObject(
      { code: 'E2EE_MESSAGE_TOO_LARGE' },
    );
    expect(a.store.outbox.size).toBe(0);
    expect(a.data(G).large).toBeUndefined();
  });

  it('persists and reuses delivery ids after the server accepted a lost response', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await b.mailbox.sync(); // persist the authenticated device and member binding locally
    server.failAfterAccept = 1;
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    const first = server.sends[0]!.ids;
    a.clock.t += 60 * 60 * 1000;
    await a.mailbox.flushOutbox();
    expect(server.sends[1]!.ids).toEqual(first);
    expect(server.mailbox).toHaveLength(1);
    expect(server.sends[1]!.eventId).toBe(server.sends[0]!.eventId);
  });

  it('seals one message per recipient device, own other phones included, never this one', async () => {
    const server = world();
    const a1 = phone(server, 'pA', 'mA', 1);
    const a2 = phone(server, 'pA', 'mA', 2);
    const b1 = phone(server, 'pB', 'mB', 3);
    await Promise.all([a1.deviceId(), a2.deviceId(), b1.deviceId()]);

    await a1.set(G, 'p1', 'property', prop);
    await a1.mailbox.flushOutbox();

    const to = server.mailbox.map((r) => r.recipient_device_id).sort();
    expect(to).toEqual([await a2.deviceId(), await b1.deviceId()].sort());
    expect(server.sends).toHaveLength(1);

    // The row opens only with the right pair key and the AAD of its own route.
    const b1Id = await b1.deviceId();
    const a2Id = await a2.deviceId();
    const row = server.mailbox.find((r) => r.recipient_device_id === b1Id)!;
    const bytes = fromBytea(row.ciphertext);
    const senderLength = bytes[1]!;
    const msgOffset = 2 + senderLength;
    const msgLength = bytes[msgOffset]!;
    const msgId = new TextDecoder().decode(
      bytes.subarray(msgOffset + 1, msgOffset + 1 + msgLength),
    );
    const sealed = bytes.subarray(msgOffset + 1 + msgLength);
    const aad = {
      groupId: G,
      senderDevice: await a1.deviceId(),
      recipientDevice: b1Id,
      msgId,
    };
    const key = e2ee.pairKey(b1.key.privateKey, a1.key.publicKey);
    const pt = e2ee.open(key, sealed, aad);
    expect(pt.kv).toBe(2);
    expect(pt.ops[0]).toMatchObject({ op: 'put', id: 'p1', kind: 'property', createdBy: 'mA' });
    expect(() => e2ee.open(key, sealed, { ...aad, recipientDevice: a2Id })).toThrow();
    expect(() => e2ee.open(key, sealed, { ...aad, groupId: 'other' })).toThrow();
  });

  it('authenticates the sender id from the sealed envelope when the row column is null', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    server.mailbox[0]!.sender_device_id = null;
    expect(await b.mailbox.fetch()).toBeGreaterThan(0);
    expect(b.data(G).p1).toMatchObject({ name: 'Flat 4' });
  });

  it('discards a blocked fetch after the account generation changes', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    let release!: () => void;
    let entered!: () => void;
    const atFetch = new Promise<void>((resolve) => (entered = resolve));
    server.fetchGate = new Promise<void>((resolve) => (release = resolve));
    server.fetchStarted = entered;
    const running = b.mailbox.fetch();
    await atFetch;
    b.endSession();
    b.startSession();
    release();
    expect(await running).toBe(0);
    expect(b.data(G)).toEqual({});
    expect(server.mailbox).toHaveLength(1);
  });

  it('sends at most 200 items per call and notifies only on the first', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    await a.deviceId();
    for (let i = 0; i < 450; i++)
      server.devices.push({
        id: server.nextId('x'),
        profileId: 'pB',
        publicKey: e2ee.generateDeviceKeyPair(() => new Uint8Array(32).fill(10 + (i % 200)))
          .publicKey,
      });
    await a.set(G, 't1', 'txn', { kind: 'income', category: 'inc.rent', amount: '100' });
    await a.mailbox.flushOutbox();
    expect(server.sends.map((s) => s.items)).toEqual([200, 200, 50]);
    expect(server.sends.map((s) => s.hint)).toEqual(['rent_recorded', null, null]);
  });

  it('does not hint for an edit or a non-rent entry', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'x', 'txn', { kind: 'expense', category: 'exp.repairs', amount: '5' });
    await a.set(G, 'x', 'txn', { kind: 'expense', category: 'exp.repairs', amount: '6' });
    await a.mailbox.flushOutbox();
    expect(server.sends.map((s) => s.hint)).toEqual([null, null]);
  });

  it('splits a message that would not fit one sealed envelope', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    const big = 'x'.repeat(8_000);
    const ops = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'].map(
      (id) =>
        ({
          op: 'put',
          id,
          kind: 'property',
          createdBy: 'mA',
          create: true,
          fields: { notes: [big, e2ee.tick(null, Date.now(), 'test')] },
        }) as const,
    );
    // Four 20 KB records in one message: over 64 KiB, so it goes as several.
    await a.store.writeE2eeRecords(
      [],
      [
        {
          id: 'm-big',
          groupId: G,
          msg: { plaintext: { v: 1, msgId: 'm-big', ops }, hint: null },
          createdAt: 'x',
        },
      ],
    );
    await a.mailbox.flushOutbox();
    expect(server.mailbox.length).toBeGreaterThan(1);
    expect(server.mailbox.every((r) => fromBytea(r.ciphertext).length <= 65536)).toBe(true);
    const got = await b.mailbox.fetch();
    expect(got).toBeGreaterThan(0);
    expect(Object.keys(b.data(G)).sort(), JSON.stringify(b.reports)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
      'f',
      'g',
      'h',
      'i',
    ]);
  });

  it('keeps a message in the outbox when sending fails, and retries after the backoff', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    server.failSends = 1;
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox().catch(() => undefined);
    expect(a.store.outbox.size).toBe(1);
    expect(server.mailbox).toHaveLength(0);

    await expect(a.mailbox.flushOutbox()).resolves.toBeUndefined(); // still backing off: no call
    expect(a.store.outbox.size).toBe(1);

    a.clock.t += 60 * 60 * 1000;
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(0);
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
  });

  it('holds a message until someone else has a device', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    await a.deviceId();
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(a.store.outbox.size).toBe(1);
    const b = phone(server, 'pB', 'mB', 2);
    await b.deviceId();
    a.mailbox.forgetDevices();
    await a.mailbox.flushOutbox();
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
  });
});

describe('mailbox fetch', () => {
  it('leaves mail unacked on a transient directory failure, then merges on retry', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    b.mailbox.forgetDevices();
    server.failDirectory = 1;
    await b.sync().catch(() => undefined);
    expect(server.mailbox).toHaveLength(1);
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
    expect(server.mailbox).toHaveLength(0);
  });

  it('leaves mail unacked when the own device id read fails during a directory refresh', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    b.mailbox.forgetDevices();
    b.failDeviceId(1);
    await b.sync().catch(() => undefined);
    expect(server.mailbox).toHaveLength(1);
    expect((b.store as any).quarantine).toHaveLength(0);
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
  });

  it('quarantines invalid ciphertext durably before acknowledging it', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    server.mailbox.push({
      id: 'invalid',
      group_id: G,
      sender_device_id: await a.deviceId(),
      recipient_device_id: await b.deviceId(),
      ciphertext: '\\x00',
      created_at: 'x',
    });
    await b.sync();
    expect(server.mailbox).toHaveLength(0);
    expect((b.store as any).quarantine).toHaveLength(1);
  });

  it('reads mail from a sender who has since left the group', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await b.mailbox.sync();
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    b.clock.t += 61_000; // Expire the cached directory to exercise the persisted binding.
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
  });

  it('quarantines mail created after a successful directory refresh removed its sender', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await b.mailbox.sync();
    await a.set(G, 'old', 'property', prop);
    await a.mailbox.flushOutbox();
    const aId = await a.deviceId();
    const bId = await b.deviceId();
    const original = server.mailbox.find(
      (row) => row.sender_device_id === aId && row.recipient_device_id === bId,
    )!;
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    b.clock.t += 61_000;
    // First fetch observes removal; this row was created after that observation.
    server.mailbox = [];
    await b.sync();
    server.mailbox.push({
      ...original,
      id: 'new-after-revocation',
      created_at: new Date(b.clock.t + 1).toISOString(),
    });
    await b.sync();
    expect(b.data(G).old).toBeUndefined();
    expect(b.store.quarantine).toContainEqual(
      expect.objectContaining({ reason: 'revoked-sender' }),
    );
    expect(server.mailbox).toHaveLength(0);
  });

  it('still applies a sender message created before the removal was observed', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await b.mailbox.sync();
    await a.set(G, 'before-removal', 'property', prop);
    await a.mailbox.flushOutbox();
    const created = server.mailbox[0]!.created_at;
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    b.clock.t += 61_000;
    await b.sync(); // successful refresh records the sender's removal
    expect(server.mailbox).toHaveLength(1);
    expect(new Date(created).getTime()).toBeLessThan(b.clock.t);
    await b.sync();
    expect(b.data(G)['before-removal']).toMatchObject(prop);
  });

  it('resets the sender cutoff on rejoin so a later departure gets a new cutoff', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2, undefined, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await b.mailbox.sync();
    await a.set(G, 'cutoff-row', 'property', prop);
    await a.mailbox.flushOutbox();
    const aId = await a.deviceId();
    const bId = await b.deviceId();
    const original = server.mailbox.find((row) => row.sender_device_id === aId)!;
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    b.clock.t += 61_000;
    await b.sync();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
    ]);
    b.clock.t += 61_000;
    await b.sync();
    server.groups.set(G, [{ memberId: 'mB', profileId: 'pB' }]);
    b.clock.t += 61_000;
    await b.sync();
    const cutoff = b.clock.t;
    server.mailbox = [
      {
        ...original,
        id: 'between',
        recipient_device_id: bId,
        created_at: new Date(cutoff - 1).toISOString(),
      },
      {
        ...original,
        id: 'after',
        recipient_device_id: bId,
        created_at: new Date(cutoff + 1).toISOString(),
      },
    ];
    await b.sync();
    expect(b.store.quarantine).toContainEqual(
      expect.objectContaining({ reason: 'revoked-sender' }),
    );
    expect(b.data(G)['cutoff-row']).toMatchObject(prop);
    expect(server.mailbox.map((row) => row.id)).not.toContain('after');
  });

  it('applies the ops, then deletes only this phone’s rows', async () => {
    const server = world();
    const a1 = phone(server, 'pA', 'mA', 1);
    const a2 = phone(server, 'pA', 'mA', 2);
    const b = phone(server, 'pB', 'mB', 3);
    await Promise.all([a1.deviceId(), a2.deviceId(), b.deviceId()]);
    await a1.set(G, 'p1', 'property', prop);
    await a1.mailbox.flushOutbox();
    expect(server.mailbox).toHaveLength(2);

    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
    expect(server.mailbox).toHaveLength(1); // a2's copy is still waiting
    await a2.sync(); // my own other phone gets it too
    expect(a2.data(G).p1).toMatchObject(prop);
    expect(server.mailbox).toHaveLength(0);
  });

  it('applies a whole batch in one write to the local store', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    for (const id of ['p1', 'p2', 'p3']) await a.set(G, id, 'property', { ...prop, name: id });
    await a.mailbox.flushOutbox();
    const before = b.store.writes;
    await b.sync();
    expect(b.store.writes - before).toBe(1);
    expect(Object.keys(b.data(G))).toHaveLength(3);
  });

  it('deletes an undecryptable row, logs it once and keeps the rest flowing', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    const bId = await b.deviceId();
    for (const junk of ['\\x0401020304aa', '\\x00', '\\x03abc' + 'ff'.repeat(60)])
      server.mailbox.push({
        id: server.nextId('bad'),
        group_id: G,
        sender_device_id: await a.deviceId(),
        recipient_device_id: bId,
        ciphertext: junk,
        created_at: '2020-01-01T00:00:00.000Z',
      });
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();

    await b.sync();
    expect(server.mailbox).toHaveLength(0);
    expect(b.data(G).p1).toMatchObject(prop);
    expect(b.reports).toHaveLength(1);
    expect(b.reports[0]!.where).toBe('e2ee.fetch.undecryptable');
  });

  it('keeps the mail when applying it fails, so nothing is lost', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 1);
    const b = phone(server, 'pB', 'mB', 2);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await a.set(G, 'p1', 'property', prop);
    await a.mailbox.flushOutbox();
    const write = b.store.writeE2eeRecords.bind(b.store);
    b.store.writeE2eeRecords = async () => {
      throw new Error('disk full');
    };
    await expect(b.sync()).rejects.toThrow('disk full');
    expect(server.mailbox).toHaveLength(1);
    b.store.writeE2eeRecords = write;
    await b.sync();
    expect(b.data(G).p1).toMatchObject(prop);
    expect(server.mailbox).toHaveLength(0);
  });

  it('ignores a message whose sender is not in the group', async () => {
    const server = world();
    const b = phone(server, 'pB', 'mB', 2);
    await b.deviceId();
    server.mailbox.push({
      id: server.nextId('bad'),
      group_id: G,
      sender_device_id: 'nobody',
      recipient_device_id: await b.deviceId(),
      ciphertext: toBytea(base64ToBytes('AAAA')),
      created_at: '2020-01-01T00:00:00.000Z',
    });
    await b.sync();
    expect(server.mailbox).toHaveLength(0);
    expect(b.data(G)).toEqual({});
  });
});

describe('authenticated envelope v3 opt-in', () => {
  it('clears the in-memory Directory cache with the other account caches', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 19, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 20, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await b.sync();
    const cached = await b.mailbox.getDirectory(G);
    expect(cached).toBeDefined();
    b.mailbox.forgetDevices();
    const restored = await b.mailbox.getDirectory(G);
    expect(restored).toBeDefined();
    expect(restored).not.toBe(cached);
  });

  it('keeps v3 mail pending when the feature flag read is temporarily unavailable', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 41, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 42, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await b.sync();
    await a.set(G, 'flag-retry', 'property', prop);
    await a.mailbox.flushOutbox();
    b.failV3Reads(1);
    await expect(b.sync()).rejects.toThrow('transient mailbox');
    const bId = await b.deviceId();
    expect(server.mailbox.some((row) => row.recipient_device_id === bId)).toBe(true);
    expect(b.store.quarantine).toHaveLength(0);
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('flag-retry');
  });

  it('leaves newer-epoch mail pending until its signed control op is applied', async () => {
    const server = world();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
      { memberId: 'mC', profileId: 'pC' },
    ]);
    const a = phone(server, 'pA', 'mA', 43, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 44, a.clock, [G]);
    const c = phone(server, 'pC', 'mC', 45, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3(), c.enableV3()]);
    await b.sync();
    const aId = await a.deviceId();
    await a.mailbox.publishControlOp(
      G,
      e2ee.signDirectoryOp({ kind: 'member_remove', memberId: 'mC' }, G, 1, aId, a.key.privateKey),
    );
    await a.mailbox.flushOutbox();
    await a.set(G, 'after-epoch', 'property', prop);
    await a.mailbox.flushOutbox();
    const bId = await b.deviceId();
    const control = server.mailbox.find(
      (row) => row.recipient_device_id === bId && row.sender_device_id === aId,
    )!;
    const newer = server.mailbox.find(
      (row) => row.recipient_device_id === bId && row.id !== control.id,
    )!;
    newer.created_at = new Date(0).toISOString();
    control.created_at = new Date(1).toISOString();
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('after-epoch');
    expect((await b.mailbox.getDirectory(G))?.epoch).toBe(1);
    expect(b.store.quarantine).toHaveLength(0);
  });

  it('does not expose or acknowledge a control op when persisting its Directory fails', async () => {
    const server = world();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
      { memberId: 'mC', profileId: 'pC' },
    ]);
    const a = phone(server, 'pA', 'mA', 46, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 47, a.clock, [G]);
    const c = phone(server, 'pC', 'mC', 48, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3(), c.enableV3()]);
    await b.sync();
    const aId = await a.deviceId();
    await a.mailbox.publishControlOp(
      G,
      e2ee.signDirectoryOp({ kind: 'member_remove', memberId: 'mC' }, G, 1, aId, a.key.privateKey),
    );
    await a.mailbox.flushOutbox();
    b.failMetaSet(`directory:${G}`);
    await expect(b.sync()).rejects.toThrow('transient mailbox');
    expect((await b.mailbox.getDirectory(G))?.epoch).toBe(0);
    const bId = await b.deviceId();
    expect(server.mailbox.some((row) => row.recipient_device_id === bId)).toBe(true);
    await b.sync();
    expect((await b.mailbox.getDirectory(G))?.epoch).toBe(1);
  });

  it('keeps authentic mail queued when the replay-counter store cannot be read', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 49, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 50, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await b.sync();
    await a.set(G, 'counter-retry', 'property', prop);
    await a.mailbox.flushOutbox();
    b.store.failNextCounterRead = true;
    await expect(b.sync()).rejects.toThrow('transient mailbox');
    expect(server.mailbox.length).toBeGreaterThan(0);
    expect(b.store.quarantine).toHaveLength(0);
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('counter-retry');
  });

  it('retries a resync answer when snapshot outbox persistence fails before counter commit', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 51, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 52, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await a.set(G, 'snapshot-record', 'property', prop);
    await a.mailbox.flushOutbox();
    server.mailbox = [];
    await b.mailbox.requestResync(G);
    await b.mailbox.flushOutbox();
    a.store.failNextRecordsWrite = true;
    await a.sync().catch(() => undefined);
    expect(server.mailbox.length).toBeGreaterThan(0);
    expect(a.store.counters.size).toBe(0);
    await a.sync();
    const aId = await a.deviceId();
    expect(server.mailbox.some((row) => row.sender_device_id === aId)).toBe(true);
    expect(a.store.counters.size).toBe(1);
  });

  it('round trips only after both devices advertise v3 and the flag is on', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 21, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 22, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await a.set(G, 'v3-property', 'property', prop);
    await a.mailbox.flushOutbox();
    const bId = await b.deviceId();
    const row = server.mailbox.find((m) => m.recipient_device_id === bId);
    expect(row).toBeDefined();
    const bytes = fromBytea(row!.ciphertext);
    const senderLength = bytes[1]!;
    const idLengthAt = 2 + senderLength;
    const msgLength = bytes[idLengthAt]!;
    const sealed = bytes.subarray(idLengthAt + 1 + msgLength);
    expect(e2ee.isEnvelope3(sealed)).toBe(true);
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('v3-property');
  });

  it('a server-substituted key for a pinned device is refused and nothing is applied', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 23, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 24, a.clock, [G]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await a.set(G, 'first', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('first');
    // The relay swaps A's published signing key; A keeps sealing with its real key.
    const aId = await a.deviceId();
    server.setCaps(aId, e2ee.signingPublicKey(new Uint8Array(32).fill(9)));
    b.mailbox.forgetDevices();
    await a.set(G, 'second', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).not.toContain('second');
  });

  it('an unknown sender is refused until verified, accepted after, and refused again after a key swap', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 25, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 26, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    // B adopts its signed baseline while A is still a legacy (kv 2) phone, so A is not vouched for.
    await b.enableV3();
    await b.sync();
    await a.enableV3();
    const aId = await a.deviceId();
    b.mailbox.forgetDevices();
    await a.set(G, 'hello', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).not.toContain('hello');
    expect(await b.mailbox.isVerified(G, aId)).toBe(false);
    const displayedFingerprint = (await b.mailbox.safetyOf(G, aId))!.fingerprint;
    await expect(b.mailbox.markVerified(G, aId, 'stale-displayed-fingerprint')).rejects.toThrow(
      'safety number changed',
    );
    await b.mailbox.markVerified(G, aId, displayedFingerprint);
    expect(await b.mailbox.isVerified(G, aId)).toBe(true);
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('hello');
    // The relay swaps A's published key: the verification no longer matches, so mail is refused.
    server.setCaps(aId, e2ee.signingPublicKey(new Uint8Array(32).fill(7)));
    b.mailbox.forgetDevices();
    expect(await b.mailbox.isVerified(G, aId)).toBe(false);
    await a.set(G, 'after-swap', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).not.toContain('after-swap');
  });

  it('delayed removal across three phones: a removed phone that has not heard is dropped once the others did', async () => {
    const server = world();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
      { memberId: 'mC', profileId: 'pC' },
    ]);
    const a = phone(server, 'pA', 'mA', 27, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 28, a.clock, [G]);
    const c = phone(server, 'pC', 'mC', 29, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId(), c.deviceId()]);
    await Promise.all([a.enableV3(), b.enableV3(), c.enableV3()]);
    await a.set(G, 'shared', 'property', prop);
    await a.mailbox.flushOutbox();
    await b.sync();
    await c.sync();
    const aId = await a.deviceId();
    const cId = await c.deviceId();
    // C writes just before the removal reaches B: that mail predates it and is kept.
    a.clock.t += 1000;
    await c.set(G, 'early', 'property', prop);
    await c.mailbox.flushOutbox();
    a.clock.t += 1000;
    await a.mailbox.publishControlOp(
      G,
      e2ee.signDirectoryOp({ kind: 'member_remove', memberId: 'mC' }, G, 1, aId, a.key.privateKey),
    );
    await a.mailbox.flushOutbox();
    a.clock.t += 1000;
    await b.sync();
    expect(Object.keys(b.data(G))).toContain('early');
    expect((await b.mailbox.getDirectory(G))?.getDevice(cId)?.active).toBe(false);
    // C, still unaware, keeps sending at the old epoch after B applied the removal: dropped.
    a.clock.t += 5000;
    await c.set(G, 'late', 'property', prop);
    await c.mailbox.flushOutbox();
    a.clock.t += 1000;
    await b.sync().catch(() => undefined);
    await a.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).not.toContain('late');
    expect(Object.keys(a.data(G))).not.toContain('late');
  });

  it('after a removal, old-epoch mail from the removed phone is accepted only up to the counter the remover saw, whatever the relay clock says', async () => {
    const server = world();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
      { memberId: 'mC', profileId: 'pC' },
    ]);
    const a = phone(server, 'pA', 'mA', 31, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 32, a.clock, [G]);
    const c = phone(server, 'pC', 'mC', 33, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId(), c.deviceId()]);
    await Promise.all([a.enableV3(), b.enableV3(), c.enableV3()]);
    await a.set(G, 'shared', 'property', prop);
    await a.mailbox.flushOutbox();
    await Promise.all([b.sync(), c.sync()]);
    const aId = await a.deviceId();
    const bId = await b.deviceId();
    const cId = await c.deviceId();
    await c.set(G, 'within', 'property', prop);
    await c.mailbox.flushOutbox();
    await a.sync(); // A has now seen C's first counter
    await c.set(G, 'above', 'property', prop);
    await c.mailbox.flushOutbox();
    // Hold C's mail to B back so B learns of the removal first.
    const held = server.mailbox.filter(
      (r) => r.sender_device_id === cId && r.recipient_device_id === bId,
    );
    server.mailbox = server.mailbox.filter((r) => !held.includes(r));
    const lastSeen = await a.mailbox.lastSeenFrom(G, 'mC');
    expect(lastSeen[cId]!.length).toBeGreaterThan(0);
    await a.mailbox.publishControlOp(
      G,
      e2ee.signDirectoryOp(
        { kind: 'member_remove', memberId: 'mC', lastSeen },
        G,
        1,
        aId,
        a.key.privateKey,
      ),
    );
    await a.mailbox.flushOutbox();
    server.groups.set(G, [
      { memberId: 'mA', profileId: 'pA' },
      { memberId: 'mB', profileId: 'pB' },
    ]);
    b.clock.t += 61_000;
    await b.sync();
    expect((await b.mailbox.getDirectory(G))?.getDevice(cId)?.active).toBe(false);
    // The relay backdates everything so created_at proves nothing; only the signed counter counts.
    for (const row of held) server.mailbox.push({ ...row, created_at: new Date(0).toISOString() });
    await b.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).toContain('within');
    expect(Object.keys(b.data(G))).not.toContain('above');
  });

  it('rejects a replayed envelope and a reused counter, survives a restart, and takes bounded out-of-order arrival once', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 35, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 36, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    const bId = await b.deviceId();
    const aId = await a.deviceId();
    const mine = () => server.mailbox.filter((r) => r.recipient_device_id === bId);
    const ctr = () => a.meta.get(`sendctr:${G}`);
    await a.set(G, 'one', 'property', prop);
    await a.mailbox.flushOutbox();
    const first = mine()[0]!;
    expect(await b.sync()).toBeGreaterThan(0);
    expect(Object.keys(b.data(G))).toContain('one');
    // Replay of the very same envelope (new row id): dropped, not applied.
    server.mailbox.push({ ...first, id: 'replay-1' });
    expect(await b.sync()).toBe(0);
    expect(server.mailbox.some((r) => r.id === 'replay-1')).toBe(false);
    // The counter is persisted and strictly increases per sealed message, also across a restart.
    const before = Number(await ctr());
    a.recreateMailbox();
    await a.set(G, 'two', 'property', prop);
    await a.mailbox.flushOutbox();
    expect(Number(await ctr())).toBeGreaterThan(before);
    // Receiver restart keeps replay state: the old envelope is still refused.
    b.recreateMailbox();
    const second = mine().find((r) => r.id !== first.id && r.id !== 'replay-1')!;
    expect(await b.sync()).toBeGreaterThan(0);
    server.mailbox.push({ ...first, id: 'replay-2' }, { ...second, id: 'replay-3' });
    expect(await b.sync()).toBe(0);
    // Out of order, inside the window: the lower counter arrives after the higher one, once only.
    await a.set(G, 'three', 'property', prop);
    await a.mailbox.flushOutbox();
    await a.set(G, 'four', 'property', prop);
    await a.mailbox.flushOutbox();
    const [three, four] = mine().slice(-2) as [
      (typeof server.mailbox)[number],
      (typeof server.mailbox)[number],
    ];
    server.mailbox = server.mailbox.filter((r) => r !== three && r !== four);
    server.mailbox.push(four);
    expect(await b.sync()).toBeGreaterThan(0);
    server.mailbox.push(three);
    expect(await b.sync()).toBeGreaterThan(0);
    expect(Object.keys(b.data(G))).toEqual(expect.arrayContaining(['three', 'four']));
    server.mailbox.push({ ...three, id: 'replay-4' });
    expect(await b.sync()).toBe(0);
    expect(aId).toBeTruthy();
  });

  it('a failure between applying a message and its counter changes nothing, so the redelivery applies once', async () => {
    const server = world();
    const a = phone(server, 'pA', 'mA', 37, undefined, [G]);
    const b = phone(server, 'pB', 'mB', 38, a.clock, [G]);
    await Promise.all([a.deviceId(), b.deviceId()]);
    await Promise.all([a.enableV3(), b.enableV3()]);
    await a.set(G, 'crashy', 'property', prop);
    await a.mailbox.flushOutbox();
    // The commit fails after the payload was merged in memory but before it reached the database.
    b.store.failNextRecordsWrite = true;
    await b.sync().catch(() => undefined);
    expect(Object.keys(b.data(G))).not.toContain('crashy');
    expect(b.store.counters.size).toBe(0);
    expect([...b.store.records.values()].some((r) => r.id === 'crashy')).toBe(false);
    // After a restart the same mail is still queued and now applies exactly once.
    b.recreateMailbox();
    expect(await b.sync()).toBeGreaterThan(0);
    expect(Object.keys(b.data(G))).toContain('crashy');
    expect(b.store.counters.size).toBe(1);
    // Payload and counter landed together, so a replay is refused.
    const bId = await b.deviceId();
    const row = server.mailbox.find((r) => r.recipient_device_id === bId);
    expect(row).toBeUndefined();
  });
});
