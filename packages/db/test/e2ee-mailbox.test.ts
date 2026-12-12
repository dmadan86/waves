/**
 * E2EE mailbox: devices, send validation, per-recipient access, leave cleanup,
 * the content-free rent hint, and the retirement of group_records.
 */

import { randomBytes, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied, seedGroup, seedVerifiedGroup, type SeededGroup } from './helpers';

let client: Client;
let couple: SeededGroup;
let trip: SeededGroup;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  couple = await seedVerifiedGroup(client, { memberCount: 2, name: 'Us' });
  await client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [couple.groupId]);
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
    const a = await register(couple.profileIds[alice]!, key);
    expect(await register(couple.profileIds[alice]!, key)).toBe(a);
    await as(couple.profileIds[bob]!, () => client.query(`SELECT waves_remove_device($1)`, [a]));
    expect(await n(`SELECT count(*) n FROM e2ee_devices WHERE id = $1`, [a])).toBe(1);
    await as(couple.profileIds[alice]!, () => client.query(`SELECT waves_remove_device($1)`, [a]));
    expect(await n(`SELECT count(*) n FROM e2ee_devices WHERE id = $1`, [a])).toBe(0);
  });

  it('keeps a removed device key revoked for its profile only', async () => {
    const profile = couple.profileIds[alice]!;
    const otherProfile = couple.profileIds[bob]!;
    const removedKey = randomBytes(32);
    const removedId = await register(profile, removedKey);
    await as(profile, () => client.query(`SELECT waves_remove_device($1)`, [removedId]));

    await expect(register(profile, removedKey)).rejects.toThrow('DEVICE_REVOKED');
    expect(await register(profile, randomBytes(32))).toBeTruthy();
    expect(await register(otherProfile, removedKey)).toBeTruthy();
  });

  it('rejects a key that is not 32 bytes and direct writes', async () => {
    await expect(register(couple.profileIds[alice]!, randomBytes(31))).rejects.toThrow();
    await expectDenied(
      as(couple.profileIds[alice]!, () =>
        client.query(`INSERT INTO e2ee_devices (profile_id, public_key) VALUES ($1, $2::bytea)`, [
          couple.profileIds[alice],
          randomBytes(32),
        ]),
      ),
    );
  });

  it('caps registered devices at ten while allowing idempotent re-registration', async () => {
    const profile = couple.profileIds[alice]!;
    const firstKey = randomBytes(32);
    const first = await register(profile, firstKey);
    expect(await register(profile, firstKey)).toBe(first);
    for (let i = 1; i < 10; i++) await register(profile);
    await expect(register(profile)).rejects.toThrow('DEVICE_LIMIT_REACHED');
  });

  it('removing a device cascades its mailbox rows', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    await send(couple.profileIds[alice]!, couple.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await as(couple.profileIds[bob]!, () => client.query(`SELECT waves_remove_device($1)`, [b]));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [couple.groupId]),
    ).toBe(0);
  });

  it('group_devices works for live couple members only', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const rows = await as(couple.profileIds[alice]!, () =>
      client.query(`SELECT * FROM waves_group_devices($1)`, [couple.groupId]),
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
        client.query(`SELECT * FROM waves_group_devices($1)`, [couple.groupId]),
      ),
    ).rejects.toThrow();
  });
});

describe('mailbox membership locking', () => {
  it('rejects sends from a sender whose membership has already been removed', async () => {
    const profile = couple.profileIds[alice]!;
    const sender = await register(profile);
    await client.query(`UPDATE group_members SET removed_at = now() WHERE id = $1`, [
      couple.memberIds[alice],
    ]);
    await expect(send(profile, couple.groupId, sender, [])).rejects.toThrow();
  });

  it('waits for a concurrent member removal, then rejects the departed recipient', async () => {
    const other = await connect();
    const senderProfile = couple.profileIds[alice]!;
    const recipientProfile = couple.profileIds[bob]!;
    const sender = await register(senderProfile);
    const recipient = await register(recipientProfile);
    try {
      await client.query('BEGIN');
      await client.query(`UPDATE group_members SET removed_at = now() WHERE id = $1`, [
        couple.memberIds[bob],
      ]);
      await other.query('BEGIN');
      await other.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: senderProfile, role: 'authenticated' }),
      ]);
      await other.query('SET LOCAL ROLE authenticated');
      let settled = false;
      const sending = other
        .query(`SELECT waves_mailbox_send($1, $2, $3::jsonb, NULL, NULL)`, [
          couple.groupId,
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
  it('does not reinsert a delivery after the receiver acknowledged it', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const deliveryId = randomUUID();
    const item = { recipient_device: b, ciphertext: ct(), delivery_id: deliveryId };
    expect((await send(couple.profileIds[alice]!, couple.groupId, a, [item])).rows[0].n).toBe(1);
    await as(couple.profileIds[bob]!, () => client.query('DELETE FROM group_mailbox'));
    expect((await send(couple.profileIds[alice]!, couple.groupId, a, [item])).rows[0].n).toBe(0);
    expect(
      await n('SELECT count(*) n FROM group_mailbox WHERE recipient_device_id = $1', [b]),
    ).toBe(0);
  });

  it('keeps sender profile retained-byte accounting after sender device deletion', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    await send(couple.profileIds[alice]!, couple.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await as(couple.profileIds[alice]!, () => client.query('SELECT waves_remove_device($1)', [a]));
    expect(
      await n('SELECT count(*) n FROM group_mailbox WHERE sender_profile_id = $1', [
        couple.profileIds[alice],
      ]),
    ).toBe(1);
  });

  it('delivers to partner and to own other device', async () => {
    const a1 = await register(couple.profileIds[alice]!);
    const a2 = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const r = await send(couple.profileIds[alice]!, couple.groupId, a1, [
      { recipient_device: b, ciphertext: ct() },
      { recipient_device: a2, ciphertext: ct() },
    ]);
    expect(r.rows[0].n).toBe(2);
  });

  it('refuses a foreign sender device, non-member recipient, other group types, oversize, too many', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const outsider = await register(trip.profileIds[alice]!);
    const item = (to: string, c = ct()) => ({ recipient_device: to, ciphertext: c });

    await expect(send(couple.profileIds[alice]!, couple.groupId, b, [item(b)])).rejects.toThrow();
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [item(outsider)]),
    ).rejects.toThrow();
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [item(randomUUID())]),
    ).rejects.toThrow();

    const ta = await register(trip.profileIds[alice]!);
    const tb = await register(trip.profileIds[bob]!);
    await expect(send(trip.profileIds[alice]!, trip.groupId, ta, [item(tb)])).rejects.toThrow();

    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [item(b, ct(65537))]),
    ).rejects.toThrow();
    const ok = await send(couple.profileIds[alice]!, couple.groupId, a, [item(b, ct(65536))]);
    expect(ok.rows[0].n).toBe(1);

    await expect(
      send(
        couple.profileIds[alice]!,
        couple.groupId,
        a,
        Array.from({ length: 201 }, () => item(b)),
      ),
    ).rejects.toThrow();
  });

  it('refuses a sender who is not in the group', async () => {
    const b = await register(couple.profileIds[bob]!);
    const x = await register(trip.profileIds[alice]!);
    await expect(
      send(trip.profileIds[alice]!, couple.groupId, x, [{ recipient_device: b, ciphertext: ct() }]),
    ).rejects.toThrow();
  });

  it('rejects duplicate recipients and calls over the aggregate ciphertext byte limit', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow('DUPLICATE_RECIPIENT_DEVICE');
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [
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
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    // Seed the pending mailbox at the 8 MiB recipient ceiling.
    await client.query(
      `INSERT INTO group_mailbox(group_id, sender_device_id, sender_profile_id, recipient_device_id, ciphertext)
      SELECT $1, $2, $3, $4, decode(repeat('00', 65536), 'hex') FROM generate_series(1, 128)`,
      [couple.groupId, a, couple.profileIds[alice], b],
    );
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow('RECIPIENT_MAILBOX_BYTES_LIMIT_EXCEEDED');
  });

  it('rejects sends that would exceed retained bytes per sender profile', async () => {
    const a = await register(couple.profileIds[alice]!);
    const ownSecondDevice = await register(couple.profileIds[alice]!);
    const partnerDevices = await Promise.all(
      Array.from({ length: 4 }, () => register(couple.profileIds[bob]!)),
    );
    for (const device of partnerDevices) {
      await client.query(
        `INSERT INTO group_mailbox(group_id, sender_device_id, sender_profile_id, recipient_device_id, ciphertext)
        SELECT $1, $2, $3, $4, decode(repeat('00', 65536), 'hex') FROM generate_series(1, 128)`,
        [couple.groupId, a, couple.profileIds[alice], device],
      );
    }
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [
        { recipient_device: ownSecondDevice, ciphertext: ct() },
      ]),
    ).rejects.toThrow('SENDER_PROFILE_MAILBOX_BYTES_LIMIT_EXCEEDED');
  });

  it('enforces the 120 sends per 60 seconds profile limit', async () => {
    const profile = couple.profileIds[alice]!;
    const sender = await register(profile);
    const recipient = await register(profile);
    for (let i = 0; i < 120; i++) {
      await send(profile, couple.groupId, sender, [
        { recipient_device: recipient, ciphertext: ct(), delivery_id: randomUUID() },
      ]);
    }
    await expect(
      send(profile, couple.groupId, sender, [
        { recipient_device: recipient, ciphertext: ct(), delivery_id: randomUUID() },
      ]),
    ).rejects.toThrow('Slow down');
  }, 30_000);

  it('enforces 8192 4-KiB byte credits per 60 seconds at the call byte ceiling', async () => {
    const sender = await register(couple.profileIds[alice]!);
    const recipients = await Promise.all(
      Array.from({ length: 8 }, () => register(couple.profileIds[bob]!)),
    );
    for (let call = 0; call < 64; call++) {
      await send(
        couple.profileIds[alice]!,
        couple.groupId,
        sender,
        recipients.map((recipient) => ({
          recipient_device: recipient,
          ciphertext: ct(65_536),
        })),
      );
      await as(couple.profileIds[bob]!, () => client.query('DELETE FROM group_mailbox'));
    }
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, sender, [
        { recipient_device: recipients[0]!, ciphertext: ct(4096) },
      ]),
    ).rejects.toThrow('BYTE_RATE_LIMIT_EXCEEDED');
  }, 60_000);
});

describe('mailbox access', () => {
  it('recipient sees and deletes only own rows; no direct insert', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    await send(couple.profileIds[alice]!, couple.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    const seen = (p: string) =>
      as(p, () => client.query(`SELECT id FROM group_mailbox`)).then((r) => r.rows.length);
    expect(await seen(couple.profileIds[alice]!)).toBe(0);
    expect(await seen(couple.profileIds[bob]!)).toBe(1);
    expect(await seen(trip.profileIds[alice]!)).toBe(0);

    await expectDenied(
      as(couple.profileIds[alice]!, () =>
        client.query(
          `INSERT INTO group_mailbox (group_id, recipient_device_id, ciphertext) VALUES ($1, $2, $3::bytea)`,
          [couple.groupId, b, randomBytes(4)],
        ),
      ),
    );
    await as(couple.profileIds[alice]!, () => client.query(`DELETE FROM group_mailbox`));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [couple.groupId]),
    ).toBe(1);
    await as(couple.profileIds[bob]!, () => client.query(`DELETE FROM group_mailbox`));
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [couple.groupId]),
    ).toBe(0);
  });

  it('leaving deletes the leaver’s rows and stops delivery to them', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    await send(couple.profileIds[alice]!, couple.groupId, a, [
      { recipient_device: b, ciphertext: ct() },
    ]);
    await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
      couple.memberIds[bob],
    ]);
    expect(
      await n(`SELECT count(*) n FROM group_mailbox WHERE group_id = $1`, [couple.groupId]),
    ).toBe(0);
    expect(
      (await as(couple.profileIds[bob]!, () => client.query(`SELECT id FROM group_mailbox`))).rows,
    ).toHaveLength(0);
    await expect(
      as(couple.profileIds[bob]!, () =>
        client.query(`SELECT * FROM waves_group_devices($1)`, [couple.groupId]),
      ),
    ).rejects.toThrow();
    await expect(
      send(couple.profileIds[alice]!, couple.groupId, a, [
        { recipient_device: b, ciphertext: ct() },
      ]),
    ).rejects.toThrow();
  });
});

describe('rent hint', () => {
  it('notifies the partner, not the actor, without an amount, once per retry', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const items = [{ recipient_device: b, ciphertext: ct() }];
    await send(couple.profileIds[alice]!, couple.groupId, a, items, 'rent_recorded');
    await send(couple.profileIds[alice]!, couple.groupId, a, items, 'rent_recorded');

    const rows = await client.query(
      `SELECT profile_id, title, body, payload FROM notifications WHERE group_id = $1 AND kind = 'rent_recorded'`,
      [couple.groupId],
    );
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0].profile_id).toBe(couple.profileIds[bob]);
    expect(
      JSON.stringify([rows.rows[0].title, rows.rows[0].body, rows.rows[0].payload]),
    ).not.toMatch(/amount|\d{3,}/);
    const act = await client.query(
      `SELECT payload FROM activity_log WHERE group_id = $1 AND verb = 'rent_recorded'`,
      [couple.groupId],
    );
    expect(act.rows).toHaveLength(1);
    expect(act.rows[0].payload).toEqual({});
  });

  it('deduplicates stable delivery ids and a logical rent event across resealed retries', async () => {
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const deliveryId = randomUUID();
    const eventId = randomUUID();
    await send(
      couple.profileIds[alice]!,
      couple.groupId,
      a,
      [{ recipient_device: b, ciphertext: ct(), delivery_id: deliveryId }],
      'rent_recorded',
      eventId,
    );
    await send(
      couple.profileIds[alice]!,
      couple.groupId,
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
        [couple.groupId],
      ),
    ).toBe(1);
    expect(
      await n(
        `SELECT count(*) n FROM activity_log WHERE group_id = $1 AND verb = 'rent_recorded'`,
        [couple.groupId],
      ),
    ).toBe(1);
  });
});

describe('surface', () => {
  it('anon cannot execute any new function', async () => {
    for (const sig of [
      'waves_register_device(bytea)',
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
    const a = await register(couple.profileIds[alice]!);
    const b = await register(couple.profileIds[bob]!);
    const oldDelivery = randomUUID();
    const recentDelivery = randomUUID();
    await send(couple.profileIds[alice]!, couple.groupId, a, [
      { recipient_device: b, ciphertext: ct(), delivery_id: oldDelivery },
    ]);
    await send(couple.profileIds[alice]!, couple.groupId, a, [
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
    await as(couple.profileIds[bob]!, () =>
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
