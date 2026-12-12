import { describe, expect, it } from 'vitest';
import { generateDeviceKeyPair } from '../src/e2ee/keys';
import { seal3, open3, peekEpoch, peekCounter } from '../src/e2ee/envelope3';
import { signingPublicKey, signDevice, verifyDeviceSignature } from '../src/e2ee/sign';
import {
  Directory,
  signDirectoryOp,
  membershipIsStale,
  MembershipForkError,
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
  it('retains each unexpired retired key across consecutive rotations', () => {
    const first = generateDeviceKeyPair(rand(31));
    const ring = new DeviceKeyring(first, 0);
    const second = ring.rotate(1_000, rand(32));
    const third = ring.rotate(2_000, rand(33));
    expect(ring.exportState().previous).toHaveLength(2);
    expect(
      ring.openWith(2_001, (pair) => {
        if (pair !== first) throw Error('not first retired identity');
        return pair.publicKey;
      }),
    ).toEqual(first.publicKey);
    ring.purge(1_000 + RETIRED_KEY_TTL_MS);
    expect(first.privateKey.every((v) => v === 0)).toBe(true);
    expect(second.privateKey.some((v) => v !== 0)).toBe(true);
    expect(third.privateKey.some((v) => v !== 0)).toBe(true);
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
      { kind: 'member_remove', memberId: 'user', lastSeen: { 'user-phone': [4, 5] } },
      'g',
      3,
      admin.deviceId,
      adminSeed,
    );
    directory.apply(remove, 10_000);
    // Removed devices are restricted to the exact counter commitments in the signed removal.
    expect(directory.acceptHistorical('user-phone', 2, 5)).toBe(true);
    expect(directory.acceptHistorical('user-phone', 2, 3)).toBe(false);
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
  describe('same-epoch membership competitors', () => {
    const seeds = { admin: rand(61)(32), user: rand(63)(32), newKey: rand(65)(32) };
    const dev = (id: string, member: string, seed: Uint8Array, n: number) => ({
      deviceId: id,
      memberId: member,
      x25519Key: rand(n)(32),
      sigKey: signingPublicKey(seed),
      kv: 3 as const,
    });
    const adminDev = dev('admin1', 'admin', seeds.admin, 62);
    const userDev = dev('u1', 'u', seeds.user, 64);
    const seed2 = rand(90)(32);
    const admin2 = dev('admin2', 'admin2', seed2, 91);
    const base = () =>
      new Directory('g', {
        epoch: 0,
        members: [
          { memberId: 'admin', admin: true, active: true },
          { memberId: 'admin2', admin: true, active: true },
          { memberId: 'u', admin: false, active: true },
        ],
        devices: [adminDev, admin2, userDev],
      });
    const addMember = (id: string) =>
      signDirectoryOp(
        { kind: 'member_add', memberId: id, devices: [] },
        'g',
        1,
        'admin1',
        seeds.admin,
      );
    const view = (d: Directory) => {
      const x = d.exportState();
      return {
        epoch: x.epoch,
        members: x.members,
        devices: x.devices.map((v) => [v.deviceId, v.active, hex(v.sigKey)]),
      };
    };
    const hex = (b: Uint8Array) => Array.from(b, (v) => v.toString(16).padStart(2, '0')).join('');
    const both = (a: ReturnType<typeof addMember>, b: ReturnType<typeof addMember>) => {
      const one = base();
      one.apply(a);
      one.apply(b);
      const two = base();
      two.apply(b);
      two.apply(a);
      return [one, two] as const;
    };
    it('two honest concurrent ops converge identically in either arrival order', () => {
      const [one, two] = both(addMember('a'), addMember('b'));
      expect(view(one)).toEqual(view(two));
      expect(
        view(one).members.filter((m) => m.memberId !== 'admin' && m.memberId !== 'u'),
      ).toHaveLength(1);
    });
    it("a removed member's same-epoch op cannot revert their removal", () => {
      const remove = signDirectoryOp(
        { kind: 'member_remove', memberId: 'u' },
        'g',
        1,
        'admin1',
        seeds.admin,
      );
      const extra = dev('u2', 'u', rand(66)(32), 67);
      const comeback = signDirectoryOp(
        { kind: 'device_add', device: extra },
        'g',
        1,
        'u1',
        seeds.user,
      );
      const [one, two] = both(remove, comeback);
      expect(view(one)).toEqual(view(two));
      expect(one.getDevice('u1')?.active).toBe(false);
      expect(one.getDevice('u2')).toBeUndefined();
    });
    it('the old key cannot revert a rotation', () => {
      const fresh = rand(68)(32);
      const rotate = signDirectoryOp(
        {
          kind: 'key_rotate',
          deviceId: 'u1',
          x25519Key: rand(69)(32),
          sigKey: signingPublicKey(fresh),
          kv: 3,
        },
        'g',
        1,
        'u1',
        seeds.user,
      );
      const other = signDirectoryOp(
        { kind: 'device_add', device: dev('u2', 'u', rand(70)(32), 71) },
        'g',
        1,
        'u1',
        seeds.user,
      );
      const [one, two] = both(rotate, other);
      expect(view(one)).toEqual(view(two));
      expect(hex(one.getDevice('u1')!.sigKey)).toBe(hex(signingPublicKey(fresh)));
      expect(one.getDevice('u2')).toBeUndefined();
    });
    it('a non-admin op cannot replace an admin op', () => {
      const adminOp = addMember('a');
      const userOp = signDirectoryOp(
        { kind: 'device_add', device: dev('u2', 'u', rand(72)(32), 73) },
        'g',
        1,
        'u1',
        seeds.user,
      );
      const [one, two] = both(adminOp, userOp);
      expect(view(one)).toEqual(view(two));
      expect(one.getDevice('u2')).toBeUndefined();
      expect(view(one).members.some((m) => m.memberId === 'a')).toBe(true);
    });
    it('a late competitor after a later epoch is quarantined as a fork and never adopted', () => {
      const d = base();
      const first = addMember('a');
      const rival = addMember('b');
      d.apply(first);
      d.apply(
        signDirectoryOp(
          { kind: 'member_add', memberId: 'c', devices: [] },
          'g',
          2,
          'admin1',
          seeds.admin,
        ),
      );
      const before = JSON.stringify(view(d));
      expect(() => d.apply(rival)).toThrow(MembershipForkError);
      expect(JSON.stringify(view(d))).toBe(before);
      expect(d.apply(first)).toBe(false); // the same op again is only a duplicate
    });
    it('three rival ops whose precedence rules would cycle still converge in every arrival order', () => {
      const fresh = rand(80)(32);
      // Admin device a2 (member 'adm2') signs a member_add; its key is rotated; and member adm2 is removed.
      const mk = () =>
        new Directory('g', {
          epoch: 0,
          members: [
            { memberId: 'admin', admin: true, active: true },
            { memberId: 'adm2', admin: true, active: true },
          ],
          devices: [adminDev, dev('a2', 'adm2', seeds.user, 64)],
        });
      const A = signDirectoryOp(
        { kind: 'member_add', memberId: 'zz', devices: [] },
        'g',
        1,
        'a2',
        seeds.user,
      );
      const B = signDirectoryOp(
        {
          kind: 'key_rotate',
          deviceId: 'a2',
          x25519Key: rand(81)(32),
          sigKey: signingPublicKey(fresh),
          kv: 3,
        },
        'g',
        1,
        'a2',
        seeds.user,
      );
      const C = signDirectoryOp(
        { kind: 'member_remove', memberId: 'adm2' },
        'g',
        1,
        'admin1',
        seeds.admin,
      );
      const orders = [
        [A, B, C],
        [A, C, B],
        [B, A, C],
        [B, C, A],
        [C, A, B],
        [C, B, A],
      ];
      const views = orders.map((order) => {
        const d = mk();
        for (const op of order) {
          try {
            d.apply(op);
          } catch {
            /* a rival that the first one already beat may be refused */
          }
        }
        return JSON.stringify(view(d));
      });
      expect(new Set(views).size).toBe(1);
    });
    it('a cyclic pair (two admins each removing the other) resolves to both removals, never by hash', () => {
      const x = signDirectoryOp(
        { kind: 'member_remove', memberId: 'admin2' },
        'g',
        1,
        'admin1',
        seeds.admin,
      );
      const y = signDirectoryOp(
        { kind: 'member_remove', memberId: 'admin' },
        'g',
        1,
        'admin2',
        seed2,
      );
      const [one, two] = both(x, y);
      expect(view(one)).toEqual(view(two));
      expect(one.getDevice('admin1')?.active).toBe(false);
      expect(one.getDevice('admin2')?.active).toBe(false);
    });
    it('a member flooding rivals cannot block an admin removal', () => {
      const d = base();
      d.apply(
        signDirectoryOp(
          { kind: 'device_add', device: dev('u2', 'u', rand(92)(32), 93) },
          'g',
          1,
          'u1',
          seeds.user,
        ),
      );
      for (let i = 0; i < 12; i++)
        d.apply(
          signDirectoryOp(
            { kind: 'device_add', device: dev(`f${i}`, 'u', rand(94 + i)(32), 110 + i) },
            'g',
            1,
            'u1',
            seeds.user,
          ),
        );
      const remove = signDirectoryOp(
        { kind: 'member_remove', memberId: 'u' },
        'g',
        1,
        'admin1',
        seeds.admin,
      );
      expect(d.apply(remove)).toBe(true);
      expect(d.getDevice('u1')?.active).toBe(false);
      expect(d.getDevice('u2')).toBeUndefined();
    });
    it('a device signing two different ops for one epoch is flagged as an equivocator and neither is adopted', () => {
      const d = base();
      d.apply(addMember('a'));
      d.apply(addMember('b'));
      expect(d.equivocators()).toEqual(['admin1']);
      expect(view(d).members.some((m) => m.memberId === 'a' || m.memberId === 'b')).toBe(false);
    });
    it('a device flooding distinct ops cannot change the outcome by arrival order, and its removal still lands', () => {
      const ops = [
        ...['a', 'b', 'c', 'd', 'e', 'f'].map((m) => addMember(m)),
        signDirectoryOp({ kind: 'member_remove', memberId: 'u' }, 'g', 1, 'admin1', seeds.admin),
      ];
      const run = (list: typeof ops) => {
        const d = base();
        for (const o of list) d.apply(o);
        return d;
      };
      const forward = run(ops);
      const backward = run([...ops].reverse());
      const shuffled = run([ops[3]!, ops[6]!, ops[0]!, ops[5]!, ops[1]!, ops[4]!, ops[2]!]);
      expect(view(forward)).toEqual(view(backward));
      expect(view(forward)).toEqual(view(shuffled));
      expect(forward.getDevice('u1')?.active).toBe(false);
    });
    it("an admin device flooding rotations cannot crowd out another admin's removal of a member", () => {
      const rotations = [0, 1, 2, 3, 4, 5].map((i) =>
        signDirectoryOp(
          {
            kind: 'key_rotate',
            deviceId: 'admin1',
            x25519Key: rand(120 + i)(32),
            sigKey: signingPublicKey(rand(130 + i)(32)),
            kv: 3,
          },
          'g',
          1,
          'admin1',
          seeds.admin,
        ),
      );
      const remove = signDirectoryOp(
        { kind: 'member_remove', memberId: 'u' },
        'g',
        1,
        'admin2',
        seed2,
      );
      const run = (list: typeof rotations) => {
        const d = base();
        for (const o of list) d.apply(o);
        return d;
      };
      const one = run([...rotations, remove]);
      const two = run([remove, ...rotations.reverse()]);
      expect(view(one)).toEqual(view(two));
      expect(one.getDevice('u1')?.active).toBe(false);
    });
    it('a same-epoch re-add cannot reactivate a member that a rival op removes', () => {
      const make = () => {
        const d = base();
        d.apply(
          signDirectoryOp({ kind: 'member_remove', memberId: 'u' }, 'g', 1, 'admin1', seeds.admin),
        );
        return d;
      };
      const remove = signDirectoryOp(
        { kind: 'member_remove', memberId: 'u' },
        'g',
        2,
        'admin1',
        seeds.admin,
      );
      const readd = signDirectoryOp(
        { kind: 'member_add', memberId: 'u', devices: [] },
        'g',
        2,
        'admin2',
        seed2,
      );
      for (const order of [
        [remove, readd],
        [readd, remove],
      ]) {
        const d = make();
        for (const o of order) d.apply(o);
        expect(view(d).members.find((m) => m.memberId === 'u')?.active).toBe(false);
      }
    });
    it('an invalid competitor changes nothing', () => {
      const d = base();
      d.apply(addMember('a'));
      const forged = signDirectoryOp(
        { kind: 'member_add', memberId: 'b', devices: [] },
        'g',
        1,
        'admin1',
        seeds.user,
      );
      const before = JSON.stringify(view(d));
      expect(() => d.apply(forged)).toThrow(/signature/);
      expect(JSON.stringify(view(d))).toBe(before);
    });
  });
  it('rejects mail from before device admission and preserves the admission epoch on restore', () => {
    const adminSeedLocal = rand(41)(32);
    const userSeedLocal = rand(42)(32);
    const adminLocal = {
      deviceId: 'admin-phone',
      memberId: 'admin',
      x25519Key: rand(43)(32),
      sigKey: signingPublicKey(adminSeedLocal),
      kv: 3 as const,
    };
    const userLocal = {
      deviceId: 'user-phone',
      memberId: 'user',
      x25519Key: rand(44)(32),
      sigKey: signingPublicKey(userSeedLocal),
      kv: 3 as const,
    };
    const directory = new Directory('g', {
      epoch: 4,
      members: [
        { memberId: 'admin', admin: true, active: true },
        { memberId: 'user', admin: false, active: true },
      ],
      devices: [adminLocal, userLocal],
    });
    const newPhone = {
      ...userLocal,
      deviceId: 'new-phone',
      x25519Key: rand(33)(32),
      sigKey: signingPublicKey(rand(34)(32)),
    };
    const approved = signDirectoryOp(
      { kind: 'device_add', device: newPhone },
      'g',
      5,
      adminLocal.deviceId,
      adminSeedLocal,
    );
    directory.apply(approved);
    expect(directory.acceptHistorical('new-phone', 4, 1)).toBe(false);
    expect(directory.acceptHistorical('new-phone', 5, 1)).toBe(true);
    const restored = Directory.restore('g', directory.exportState());
    expect(restored.acceptHistorical('new-phone', 4, 1)).toBe(false);
    expect(restored.acceptHistorical('new-phone', 5, 1)).toBe(true);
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
