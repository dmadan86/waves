/**
 * E2EE mailbox: devices, send validation, per-recipient access, leave cleanup,
 * the content-free rent hint, and the retirement of group_records.
 */

import { randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import {
  connect,
  expectDenied,
  roomInWindow,
  seedGroup,
  seedVerifiedGroup,
  type SeededGroup,
} from './helpers';

let client: Client;
let family: SeededGroup;
let trip: SeededGroup;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  family = await seedVerifiedGroup(client, { memberCount: 2, name: 'Us' });
  await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
  trip = await seedGroup(client, { memberCount: 2, name: 'Trip' });
});

async function as<T>(profileId: string, run: () => Promise<T>, role = 'authenticated') {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role }),
  ]);
  await client.query(`SET ROLE ${role}`);
  try {
    return await run();
  } finally {
    await client.query('RESET ROLE');
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

const [alice, bob] = [0, 1] as const;

async function register(profileId: string, key = randomBytes(32)): Promise<string> {
  const r = await as(profileId, () =>
    client.query(`SELECT waves_register_device($1::bytea) AS id`, [key]),
  );
  return r.rows[0].id;
}

const ct = (n = 16) => randomBytes(n).toString('base64');

async function send(
  profileId: string,
  groupId: string,
  sender: string,
  items: unknown[],
  hint: string | null = null,
  eventId: string | null = null,
) {
  return as(profileId, () =>
    client.query(`SELECT waves_mailbox_send($1, $2, $3::jsonb, $4, $5) AS n`, [
      groupId,
      sender,
      JSON.stringify(items),
      hint,
      eventId,
    ]),
  );
}

async function n(sql: string, params: unknown[]) {
  return Number((await client.query(sql, params)).rows[0].n);
}

describe('devices', () => {
  it('registers idempotently and only the owner can remove', async () => {
    const key = randomBytes(32);
    const a = await register(family.profileIds[alice]!, key);
    expect(await register(family.profileIds[alice]!, key)).toBe(a);
    await as(family.profileIds[bob]!, () => client.query(`SELECT waves_remove_device($1)`, [a]));
    expect(await n(`SELECT count(*) n FROM e2ee_devices WHERE id = $1`, [a])).toBe(1);
    await as(family.profileIds[alice]!, () => client.query(`SELECT waves_remove_device($1)`, [a]));
    expect(await n(`SELECT count(*) n FROM e2ee_devices WHERE id = $1`, [a])).toBe(0);
  });

  it('keeps a removed device key revoked for its profile only', async () => {
    const profile = family.profileIds[alice]!;
    const otherProfile = family.profileIds[bob]!;
    const removedKey = randomBytes(32);
    const removedId = await register(profile, removedKey);
    await as(profile, () => client.query(`SELECT waves_remove_device($1)`, [removedId]));

    await expect(register(profile, removedKey)).rejects.toThrow('DEVICE_REVOKED');
    expect(await register(profile, randomBytes(32))).toBeTruthy();
    expect(await register(otherProfile, removedKey)).toBeTruthy();
  });

  it('rejects a key that is not 32 bytes and direct writes', async () => {
    await expect(register(family.profileIds[alice]!, randomBytes(31))).rejects.toThrow();
    await expectDenied(
      as(family.profileIds[alice]!, () =>
        client.query(`INSERT INTO e2ee_devices (profile_id, public_key) VALUES ($1, $2::bytea)`, [
          family.profileIds[alice],
          randomBytes(32),
        ]),
      ),
    );
  });

  it('keeps at most ten devices (dropping the oldest, never refusing) while allowing idempotent re-registration', async () => {
    // The 3-phone family cap is not what this test is about: register as a plain group.
    await client.query(`UPDATE groups SET type = 'trip' WHERE id = $1`, [family.groupId]);
    const profile = family.profileIds[alice]!;
    const firstKey = randomBytes(32);
    const first = await register(profile, firstKey);
    expect(await register(profile, firstKey)).toBe(first);
    for (let i = 1; i < 10; i++) await register(profile);
    await register(profile); // past ten: the oldest row is dropped, no error
    expect(
      (
        await client.query(`SELECT count(*)::int n FROM e2ee_devices WHERE profile_id = $1`, [
          profile,
        ])
      ).rows[0].n,
    ).toBe(10);
  });

  it('removing a device cascades its mailbox rows', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await as(family.profileIds[bob]!, () => client.query(`SELECT waves_remove_device($1)`, [b]));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [family.groupId]),
    ).toBe(0);
  });

  it('group_devices works for live family members only', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const rows = await as(family.profileIds[alice]!, () =>
      client.query(`SELECT * FROM waves_group_devices($1)`, [family.groupId]),
    );
    expect(rows.rows.map((r) => r.device_id).sort()).toEqual([a, b].sort());
    // A trip group is not a household space.
    await expect(
      as(trip.profileIds[alice]!, () =>
        client.query(`SELECT * FROM waves_group_devices($1)`, [trip.groupId]),
      ),
    ).rejects.toThrow();
    // An outsider.
    await expect(
      as(trip.profileIds[bob]!, () =>
        client.query(`SELECT * FROM waves_group_devices($1)`, [family.groupId]),
      ),
    ).rejects.toThrow();
  });

  it('negotiates device caps only for the owner and appends directory columns', async () => {
    const own = await register(family.profileIds[alice]!);
    const sig = randomBytes(32);
    await as(family.profileIds[alice]!, () =>
      client.query(`SELECT waves_set_device_caps($1, 3::smallint, $2::bytea)`, [own, sig]),
    );
    await expect(
      as(family.profileIds[bob]!, () =>
        client.query(`SELECT waves_set_device_caps($1, 2::smallint, NULL)`, [own]),
      ),
    ).rejects.toThrow();
    await expect(
      as(family.profileIds[alice]!, () =>
        client.query(`SELECT waves_set_device_caps($1, 3::smallint, $2::bytea)`, [
          own,
          randomBytes(31),
        ]),
      ),
    ).rejects.toThrow();
    const rows = await as(family.profileIds[alice]!, () =>
      client.query(`SELECT * FROM waves_group_devices($1) WHERE device_id = $2`, [
        family.groupId,
        own,
      ]),
    );
    expect(Object.keys(rows.rows[0]!)).toEqual([
      'device_id',
      'member_id',
      'profile_id',
      'public_key',
      'sig_key',
      'kv',
    ]);
    expect(rows.rows[0]!.sig_key).toEqual(sig);
    expect(rows.rows[0]!.kv).toBe(3);
  });
});

describe('mailbox membership locking', () => {
  it('rejects sends from a sender whose membership has already been removed', async () => {
    const profile = family.profileIds[alice]!;
    const sender = await register(profile);
    await client.query(`UPDATE group_members SET removed_at = now() WHERE id = $1`, [
      family.memberIds[alice],
    ]);
    await expect(send(profile, family.groupId, sender, [])).rejects.toThrow();
  });

  it('waits for a concurrent member removal, then rejects the departed recipient', async () => {
    const other = await connect();
    const senderProfile = family.profileIds[alice]!;
    const recipientProfile = family.profileIds[bob]!;
    const sender = await register(senderProfile);
    const recipient = await register(recipientProfile);
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE group_members SET removed_at = now() WHERE id = $1`, [
        family.memberIds[bob],
      ]);
      await other.query('BEGIN');
      await other.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: senderProfile, role: 'authenticated' }),
      ]);
      await other.query('SET LOCAL ROLE authenticated');
      let settled = false;
      const sending = other
        .query(`SELECT waves_mailbox_send($1, $2, $3::jsonb, NULL, NULL)`, [
          family.groupId,
          sender,
          JSON.stringify([
            { recipient_device: recipient, ciphertext: ct(), delivery_id: randomUUID() },
          ]),
        ])
        .finally(() => {
          settled = true;
        });
      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(settled).toBe(false);
      await client.query('COMMIT');
      await expect(sending).rejects.toThrow('A recipient is not in this group');
      await other.query('ROLLBACK').catch(() => undefined);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      await other.end();
    }
  });
});

describe('send validation', () => {
  it('does not limit family size: a 19 member family still joins and sends to everyone', async () => {
    const big = await seedVerifiedGroup(client, { memberCount: 19, name: 'Nineteen' });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [big.groupId]);
    const devices: string[] = [];
    for (const profile of big.profileIds) devices.push(await register(profile));
    const items = devices.slice(1).map((id) => ({
      recipient_device: id,
      ciphertext: ct(100),
      delivery_id: randomUUID(),
    }));
    expect((await send(big.profileIds[0]!, big.groupId, devices[0]!, items)).rows[0].n).toBe(18);
    const extra = await seedVerifiedGroup(client, { memberCount: 1, name: 'Twentieth' });
    await client.query(`UPDATE group_members SET group_id = $1 WHERE id = $2`, [
      big.groupId,
      extra.memberIds[0],
    ]);
  });

  it('fans out to 35 devices in a twelve member family', async () => {
    const family = await seedVerifiedGroup(client, { memberCount: 12, name: 'Family fanout' });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    const devices: { profile: string; id: string }[] = [];
    for (const profile of family.profileIds)
      for (let i = 0; i < 3; i++) devices.push({ profile, id: await register(profile) });
    const sender = devices[0]!;
    const recipients = devices.slice(1).map(({ id }) => ({
      recipient_device: id,
      ciphertext: ct(100),
      delivery_id: randomUUID(),
    }));
    expect(recipients).toHaveLength(35);
    expect((await send(sender.profile, family.groupId, sender.id, recipients)).rows[0].n).toBe(35);
  });

  it('accepts a roughly 2 MiB snapshot to eleven family devices in compliant chunks', async () => {
    const family = await seedVerifiedGroup(client, { memberCount: 12, name: 'Snapshot quota' });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    const senderProfile = family.profileIds[11]!;
    const sender = await register(senderProfile);
    const recipients: string[] = [];
    for (const p of family.profileIds.slice(0, 11)) recipients.push(await register(p!));
    let total = 0;
    // 32 x 64 KiB = 2 MiB, split into four 8-item calls (512 KiB each).
    for (let call = 0; call < 4; call++) {
      const items = Array.from({ length: 8 }, (_, i) => ({
        recipient_device: recipients[(call * 8 + i) % recipients.length]!,
        ciphertext: ct(65_536),
        delivery_id: randomUUID(),
      }));
      total += (await send(senderProfile, family.groupId, sender, items)).rows[0].n;
    }
    expect(total).toBe(32);
  });

  it('keeps mail a member already sent when they leave on their own', async () => {
    const family = await seedVerifiedGroup(client, {
      memberCount: 3,
      name: 'Leave keeps sent mail',
    });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    const [p1, p2, p3] = family.profileIds;
    const d1 = await register(p1!);
    await register(p2!);
    const d3 = await register(p3!);
    await send(p3!, family.groupId, d3, [
      { recipient_device: d1, ciphertext: ct(), delivery_id: randomUUID() },
    ]);
    await send(p1!, family.groupId, d1, [
      { recipient_device: d3, ciphertext: ct(), delivery_id: randomUUID() },
    ]);
    await client.query('UPDATE group_members SET left_at = now() WHERE id = $1', [
      family.memberIds[2],
    ]);
    expect(
      await n(
        'SELECT count(*) n FROM group_mailbox WHERE group_id = $1 AND recipient_device_id = $2',
        [family.groupId, d1],
      ),
    ).toBe(1);
    expect(
      await n(
        'SELECT count(*) n FROM group_mailbox WHERE group_id = $1 AND recipient_device_id = $2',
        [family.groupId, d3],
      ),
    ).toBe(0);
  });

  it('purges incoming and outgoing queued mail when an admin removes a member', async () => {
    const family = await seedVerifiedGroup(client, { memberCount: 3, name: 'Removal cleanup' });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    const [p1, p2, p3] = family.profileIds;
    const d1 = await register(p1!);
    const d2 = await register(p2!);
    const d3 = await register(p3!);
    await send(p1!, family.groupId, d1, [
      { recipient_device: d3, ciphertext: ct(), delivery_id: randomUUID() },
    ]);
    await send(p3!, family.groupId, d3, [
      { recipient_device: d2, ciphertext: ct(), delivery_id: randomUUID() },
    ]);
    await as(p1!, () => client.query(`SELECT waves_remove_member($1)`, [family.memberIds[2]]));
    expect(
      await n('SELECT count(*) n FROM group_mailbox WHERE group_id = $1', [family.groupId]),
    ).toBe(0);
    await expect(
      send(p3!, family.groupId, d3, [
        { recipient_device: d2, ciphertext: ct(), delivery_id: randomUUID() },
      ]),
    ).rejects.toThrow('Not a member');
    await expect(
      send(p1!, family.groupId, d1, [
        { recipient_device: d3, ciphertext: ct(), delivery_id: randomUUID() },
      ]),
    ).rejects.toThrow('A recipient is not in this group');
    expect(
      (
        await send(p2!, family.groupId, d2, [
          { recipient_device: d1, ciphertext: ct(), delivery_id: randomUUID() },
        ])
      ).rows[0].n,
    ).toBe(1);
  });

  it('retires the least recently seen phone when a family member registers a 4th, without an error', async () => {
    const fam = await seedVerifiedGroup(client, { memberCount: 2, name: 'Phones' });
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [fam.groupId]);
    const p = fam.profileIds[0]!;
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push(await register(p));
    await client.query(
      `UPDATE e2ee_devices SET last_seen_at = now() - interval '3 days' WHERE id = $1`,
      [ids[1]],
    );
    await client.query(
      `UPDATE e2ee_devices SET last_seen_at = now() - interval '1 day' WHERE id = $1`,
      [ids[0]],
    );
    const fourth = await register(p);
    const rows = await client.query(
      `SELECT id, replaced_at FROM e2ee_devices WHERE profile_id = $1`,
      [p],
    );
    const replaced = rows.rows.filter((r) => r.replaced_at).map((r) => r.id);
    expect(replaced).toEqual([ids[1]]);
    expect(rows.rows.find((r) => r.id === fourth)?.replaced_at).toBeNull();
    const dir = await as(fam.profileIds[1]!, () =>
      client.query(`SELECT device_id FROM waves_group_devices($1)`, [fam.groupId]),
    );
    expect(dir.rows.map((r) => r.device_id)).not.toContain(ids[1]);
  });

  it('retires a profile with many live phones down to three, and past ten rows drops the oldest instead of failing', async () => {
    const fam = await seedVerifiedGroup(client, { memberCount: 2, name: 'Nine phones' });
    const p = fam.profileIds[0]!;
    for (let i = 0; i < 9; i++) await register(p); // plain group at this point: nothing retired
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [fam.groupId]);
    await register(p);
    const live = await client.query(
      `SELECT count(*)::int n FROM e2ee_devices WHERE profile_id = $1 AND replaced_at IS NULL`,
      [p],
    );
    expect(live.rows[0].n).toBe(3);
    expect(
      (await client.query(`SELECT count(*)::int n FROM e2ee_devices WHERE profile_id = $1`, [p]))
        .rows[0].n,
    ).toBeLessThanOrEqual(10);
  });

  it('does not reinsert a delivery after the receiver acknowledged it', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const deliveryId = randomUUID();
    const item = { recipient_device: b, ciphertext: ct(), delivery_id: deliveryId };
    expect((await send(family.profileIds[alice]!, family.groupId, a, [item])).rows[0].n).toBe(1);
    await as(family.profileIds[bob]!, () => client.query('DELETE FROM group_mailbox'));
    expect((await send(family.profileIds[alice]!, family.groupId, a, [item])).rows[0].n).toBe(0);
    expect(
      await n('SELECT count(*) n FROM group_mailbox WHERE recipient_device_id = $1', [b]),
    ).toBe(0);
  });

  it('keeps sender profile retained-byte accounting after sender device deletion', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await as(family.profileIds[alice]!, () => client.query('SELECT waves_remove_device($1)', [a]));
    expect(
      await n('SELECT count(*) n FROM group_mailbox WHERE sender_profile_id = $1', [
        family.profileIds[alice],
      ]),
    ).toBe(1);
  });

  it('delivers to partner and to own other device', async () => {
    const a1 = await register(family.profileIds[alice]!);
    const a2 = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const r = await send(family.profileIds[alice]!, family.groupId, a1, [
      { recipient_device: b, ciphertext: ct() },
      { recipient_device: a2, ciphertext: ct() },
    ]);
    expect(r.rows[0].n).toBe(2);
  });

  it('refuses a foreign sender device, non-member recipient, other group types, oversize, too many', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const outsider = await register(trip.profileIds[alice]!);
    const item = (to: string, c = ct()) => ({ recipient_device: to, ciphertext: c });

    await expect(send(family.profileIds[alice]!, family.groupId, b, [item(b)])).rejects.toThrow();
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [item(outsider)]),
    ).rejects.toThrow();
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [item(randomUUID())]),
    ).rejects.toThrow();

    const ta = await register(trip.profileIds[alice]!);
    const tb = await register(trip.profileIds[bob]!);
    await expect(send(trip.profileIds[alice]!, trip.groupId, ta, [item(tb)])).rejects.toThrow();

    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [item(b, ct(65537))]),
    ).rejects.toThrow();
    const ok = await send(family.profileIds[alice]!, family.groupId, a, [item(b, ct(65536))]);
    expect(ok.rows[0].n).toBe(1);

    await expect(
      send(
        family.profileIds[alice]!,
        family.groupId,
        a,
        Array.from({ length: 201 }, () => item(b)),
      ),
    ).rejects.toThrow();
  });

  it('refuses a sender who is not in the group', async () => {
    const b = await register(family.profileIds[bob]!);
    const x = await register(trip.profileIds[alice]!);
    await expect(
      send(trip.profileIds[alice]!, family.groupId, x, [{ recipient_device: b, ciphertext: ct() }]),
    ).rejects.toThrow();
  });

  it('rejects duplicate recipients and calls over the aggregate ciphertext byte limit', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow('DUPLICATE_RECIPIENT_DEVICE');
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [
        { recipient_device: b, ciphertext: ct(65536) },
        { recipient_device: a, ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
        { recipient_device: randomUUID(), ciphertext: ct(65536) },
      ]),
    ).rejects.toThrow('CALL_BYTES_LIMIT_EXCEEDED');
  });

  it('rejects sends that would exceed retained bytes per recipient device', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    // Seed the pending mailbox at the 8 MiB recipient ceiling.
    await client.query(
      `INSERT INTO group_mailbox(group_id, sender_device_id, sender_profile_id, recipient_device_id, ciphertext)
      SELECT $1, $2, $3, $4, decode(repeat('00', 65536), 'hex') FROM generate_series(1, 128)`,
      [family.groupId, a, family.profileIds[alice], b],
    );
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow('RECIPIENT_MAILBOX_BYTES_LIMIT_EXCEEDED');
  });

  it('rejects sends that would exceed retained bytes per sender profile', async () => {
    // The 3-phone family cap is not what this test is about: register as a plain group.
    await client.query(`UPDATE groups SET type = 'trip' WHERE id = $1`, [family.groupId]);
    const a = await register(family.profileIds[alice]!);
    const ownSecondDevice = await register(family.profileIds[alice]!);
    const partnerDevices = await Promise.all(
      Array.from({ length: 4 }, () => register(family.profileIds[bob]!)),
    );
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    for (const device of partnerDevices) {
      await client.query(
        `INSERT INTO group_mailbox(group_id, sender_device_id, sender_profile_id, recipient_device_id, ciphertext)
        SELECT $1, $2, $3, $4, decode(repeat('00', 65536), 'hex') FROM generate_series(1, 128)`,
        [family.groupId, a, family.profileIds[alice], device],
      );
    }
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [
        { recipient_device: ownSecondDevice, ciphertext: ct() },
      ]),
    ).rejects.toThrow('SENDER_PROFILE_MAILBOX_BYTES_LIMIT_EXCEEDED');
  });

  it('enforces the 120 sends per 60 seconds profile limit', async () => {
    const profile = family.profileIds[alice]!;
    const sender = await register(profile);
    const recipient = await register(profile);
    await roomInWindow(client, 60, 25);
    for (let i = 0; i < 120; i++) {
      await send(profile, family.groupId, sender, [
        { recipient_device: recipient, ciphertext: ct(), delivery_id: randomUUID() },
      ]);
    }
    await expect(
      send(profile, family.groupId, sender, [
        { recipient_device: recipient, ciphertext: ct(), delivery_id: randomUUID() },
      ]),
    ).rejects.toThrow('Slow down');
  }, 55_000);

  it('enforces 8192 4-KiB byte credits per 60 seconds at the call byte ceiling', async () => {
    // The 3-phone family cap is not what this test is about: register as a plain group.
    await client.query(`UPDATE groups SET type = 'trip' WHERE id = $1`, [family.groupId]);
    const sender = await register(family.profileIds[alice]!);
    const recipients = await Promise.all(
      Array.from({ length: 8 }, () => register(family.profileIds[bob]!)),
    );
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [family.groupId]);
    await roomInWindow(client, 60, 45);
    for (let call = 0; call < 64; call++) {
      await send(
        family.profileIds[alice]!,
        family.groupId,
        sender,
        recipients.map((recipient) => ({
          recipient_device: recipient,
          ciphertext: ct(65_536),
        })),
      );
      await as(family.profileIds[bob]!, () => client.query('DELETE FROM group_mailbox'));
    }
    await expect(
      send(family.profileIds[alice]!, family.groupId, sender, [
        { recipient_device: recipients[0]!, ciphertext: ct(4096) },
      ]),
    ).rejects.toThrow('BYTE_RATE_LIMIT_EXCEEDED');
  }, 105_000);
});

describe('mailbox access', () => {
  it('recipient sees and deletes only own rows; no direct insert', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    const seen = (p: string) =>
      as(p, () => client.query(`SELECT id FROM group_mailbox`)).then((r) => r.rows.length);
    expect(await seen(family.profileIds[alice]!)).toBe(0);
    expect(await seen(family.profileIds[bob]!)).toBe(1);
    expect(await seen(trip.profileIds[alice]!)).toBe(0);

    await expectDenied(
      as(family.profileIds[alice]!, () =>
        client.query(
          `INSERT INTO group_mailbox (group_id, recipient_device_id, ciphertext) VALUES ($1, $2, $3::bytea)`,
          [family.groupId, b, randomBytes(4)],
        ),
      ),
    );
    await as(family.profileIds[alice]!, () => client.query(`DELETE FROM group_mailbox`));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [family.groupId]),
    ).toBe(1);
    await as(family.profileIds[bob]!, () => client.query(`DELETE FROM group_mailbox`));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [family.groupId]),
    ).toBe(0);
  });

  it('leaving deletes the leaver’s rows and stops delivery to them', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
      family.memberIds[bob],
    ]);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [family.groupId]),
    ).toBe(0);
    expect(
      (await as(family.profileIds[bob]!, () => client.query(`SELECT id FROM group_mailbox`))).rows,
    ).toHaveLength(0);
    await expect(
      as(family.profileIds[bob]!, () =>
        client.query(`SELECT * FROM waves_group_devices($1)`, [family.groupId]),
      ),
    ).rejects.toThrow();
    await expect(
      send(family.profileIds[alice]!, family.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow();
  });
});

describe('rent hint', () => {
  it('notifies the partner, not the actor, without an amount, once per retry', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const items = [{ recipient_device: b, ciphertext: ct() }];
    await send(family.profileIds[alice]!, family.groupId, a, items, 'rent_recorded');
    await send(family.profileIds[alice]!, family.groupId, a, items, 'rent_recorded');

    const rows = await client.query(
      `SELECT profile_id, title, body, payload FROM notifications WHERE group_id = $1 AND kind = 'rent_recorded'`,
      [family.groupId],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].profile_id).toBe(family.profileIds[bob]);
    expect(
      JSON.stringify([rows.rows[0].title, rows.rows[0].body, rows.rows[0].payload]),
    ).not.toMatch(/amount|\d{3,}/);
    const act = await client.query(
      `SELECT payload FROM activity_log WHERE group_id = $1 AND verb = 'rent_recorded'`,
      [family.groupId],
    );
    expect(act.rows).toHaveLength(1);
    expect(act.rows[0].payload).toEqual({});
  });

  it('deduplicates stable delivery ids and a logical rent event across resealed retries', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const deliveryId = randomUUID();
    const eventId = randomUUID();
    await send(
      family.profileIds[alice]!,
      family.groupId,
      a,
      [{ recipient_device: b, ciphertext: ct(), delivery_id: deliveryId }],
      'rent_recorded',
      eventId,
    );
    await send(
      family.profileIds[alice]!,
      family.groupId,
      a,
      [{ recipient_device: b, ciphertext: ct(), delivery_id: deliveryId }],
      'rent_recorded',
      eventId,
    );
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE recipient_device_id = $1`, [b]),
    ).toBe(1);
    expect(
      await n(
        `SELECT count(*) n FROM notifications WHERE group_id = $1 AND kind = 'rent_recorded'`,
        [family.groupId],
      ),
    ).toBe(1);
    expect(
      await n(
        `SELECT count(*) n FROM activity_log WHERE group_id = $1 AND verb = 'rent_recorded'`,
        [family.groupId],
      ),
    ).toBe(1);
  });
});

describe('family reminder hint', () => {
  it('pushes only the group name, once per send event, with no activity row', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const items = [{ recipient_device: b, ciphertext: ct() }];
    for (let i = 0; i < 2; i++)
      await send(family.profileIds[alice]!, family.groupId, a, items, 'family_reminder');
    const { rows } = await client.query(
      `SELECT profile_id, title, body, payload FROM notifications WHERE kind = 'family_reminder' AND group_id = $1`,
      [family.groupId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ profile_id: family.profileIds[bob], body: 'Us' });
    expect(rows[0].payload).toEqual({ group: 'Us' });
    const q = `SELECT count(*) n FROM activity_log WHERE group_id = $1 AND verb = 'family_reminder'`;
    expect(await n(q, [family.groupId])).toBe(0);
  });
});

describe('surface', () => {
  it('anon cannot execute any new function', async () => {
    for (const sig of [
      'waves_register_device(bytea)',
      'waves_rotate_device_key(uuid, bytea, bytea)',
      'waves_remove_device(uuid)',
      'waves_group_devices(uuid)',
      'waves_mailbox_send(uuid, uuid, jsonb, text, text)',
      'waves_device_seen(uuid)',
      'waves_e2ee_device_gone(uuid)',
      'waves_e2ee_device_inactive(timestamp with time zone, timestamp with time zone)',
      'waves_replace_device(uuid, uuid)',
      'waves_mailbox_skip_stale()',
      'waves_mailbox_member_left()',
      'waves_purge_mailbox()',
    ]) {
      const r = await client.query(`SELECT has_function_privilege('anon', $1, 'EXECUTE') AS ok`, [
        `public.${sig}`,
      ]);
      expect(r.rows[0].ok, sig).toBe(false);
    }
    const oldSend = await client.query(
      `SELECT to_regprocedure('public.waves_mailbox_send(uuid,uuid,jsonb,text)') AS fn`,
    );
    expect(oldSend.rows[0].fn).toBeNull();
    const authSend = await client.query(
      `SELECT has_function_privilege('authenticated', 'public.waves_mailbox_send(uuid,uuid,jsonb,text,text)', 'EXECUTE') AS ok`,
    );
    expect(authSend.rows[0].ok).toBe(true);
    const purgeServiceOnly = await client.query(
      `SELECT has_function_privilege('authenticated', 'public.waves_purge_mailbox()', 'EXECUTE') AS auth,
              has_function_privilege('service_role', 'public.waves_purge_mailbox()', 'EXECUTE') AS service`,
    );
    expect(purgeServiceOnly.rows[0]).toEqual({ auth: false, service: true });
  });

  it('group_records is gone', async () => {
    const r = await client.query(`SELECT to_regclass('public.group_records') AS t`);
    expect(r.rows[0].t).toBeNull();
  });

  it('keeps mailbox columns on the ciphertext-only allow-list and checks the push hint contract', async () => {
    const columns = await client.query(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name IN ('e2ee_devices', 'group_mailbox', 'group_mailbox_receipts')
        ORDER BY table_name, ordinal_position`,
    );
    const names = (table: string) =>
      columns.rows.filter((row) => row.table_name === table).map((row) => row.column_name);
    expect(names('e2ee_devices')).toEqual([
      'id',
      'profile_id',
      'public_key',
      'created_at',
      'last_seen_at',
      'replaced_at',
      'sig_key',
      'kv',
    ]);
    expect(names('group_mailbox')).toEqual([
      'id',
      'group_id',
      'sender_device_id',
      'recipient_device_id',
      'ciphertext',
      'created_at',
      'delivery_id',
      'sender_profile_id',
    ]);
    expect(names('group_mailbox_receipts')).toEqual([
      'sender_device_id',
      'delivery_id',
      'sender_profile_id',
      'created_at',
    ]);
    // pg_cron is absent on plain Postgres (local, CI); the job is checked where it exists.
    if ((await client.query(`SELECT to_regclass('cron.job') AS t`)).rows[0].t) {
      const purge = await client.query(
        `SELECT jobname, schedule, command FROM cron.job WHERE jobname = 'waves-purge-mailbox'`,
      );
      expect(purge.rows).toHaveLength(1);
      expect(purge.rows[0].command).toContain('waves_purge_mailbox');
    }
    // Existing clients send this value to request the rent notification; it intentionally reveals
    // only the event category, never a record, amount, tenant, or plaintext event body.
    expect(
      (
        await client.query(
          `SELECT pg_get_functiondef('public.waves_mailbox_send(uuid,uuid,jsonb,text,text)'::regprocedure) AS body`,
        )
      ).rows[0].body,
    ).toContain("p_hint = 'rent_recorded'");
  });

  it('purges undelivered mail after 30 days, keeps younger mail, and preserves delivery receipts', async () => {
    const a = await register(family.profileIds[alice]!);
    const b = await register(family.profileIds[bob]!);
    const oldDelivery = randomUUID();
    const recentDelivery = randomUUID();
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct(), delivery_id: oldDelivery },
    ]);
    await send(family.profileIds[alice]!, family.groupId, a, [
      { recipient_device: b, ciphertext: ct(), delivery_id: recentDelivery },
    ]);
    await client.query(
      `UPDATE group_mailbox SET created_at = now() - CASE WHEN delivery_id = $1 THEN interval '31 days' ELSE interval '29 days' END`,
      [oldDelivery],
    );
    await client.query(`SELECT waves_purge_mailbox()`);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE delivery_id = $1`, [oldDelivery]),
    ).toBe(0);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE delivery_id = $1`, [recentDelivery]),
    ).toBe(1);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox_receipts WHERE delivery_id = $1`, [
        oldDelivery,
      ]),
    ).toBe(1);
    await as(family.profileIds[bob]!, () =>
      client.query(`DELETE FROM group_mailbox WHERE delivery_id = $1`, [recentDelivery]),
    );
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE delivery_id = $1`, [recentDelivery]),
    ).toBe(0);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox_receipts WHERE delivery_id = $1`, [
        recentDelivery,
      ]),
    ).toBe(1);
  });
});
