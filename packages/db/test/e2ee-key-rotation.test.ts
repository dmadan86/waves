import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';
import { connect, seedVerifiedGroup, type SeededGroup } from './helpers';

let client: Client;
let group: SeededGroup;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});
beforeEach(async () => {
  group = await seedVerifiedGroup(client, { memberCount: 2, name: 'Rotation' });
  await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [group.groupId]);
});

async function as<T>(profile: string, run: () => Promise<T>) {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profile, role: 'authenticated' }),
  ]);
  await client.query('SET ROLE authenticated');
  try {
    return await run();
  } finally {
    await client.query('RESET ROLE');
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

describe('waves_rotate_device_key', () => {
  it('keeps the device id, revokes the prior public key, and publishes the new key in group_devices', async () => {
    const profile = group.profileIds[0]!;
    const oldKey = randomBytes(32),
      nextKey = randomBytes(32),
      sig = randomBytes(32);
    const { rows } = await as(profile, () =>
      client.query(`SELECT waves_register_device($1::bytea) id`, [oldKey]),
    );
    const id = rows[0]!.id;
    await as(profile, () =>
      client.query(`SELECT waves_rotate_device_key($1, $2::bytea, $3::bytea)`, [id, nextKey, sig]),
    );
    const device = await client.query(
      `SELECT id, public_key, sig_key, kv FROM e2ee_devices WHERE id = $1`,
      [id],
    );
    expect(device.rows[0]).toMatchObject({ id, public_key: nextKey, sig_key: sig, kv: 3 });
    expect(
      (
        await client.query(
          `SELECT count(*)::int n FROM e2ee_revoked_keys WHERE profile_id = $1 AND public_key = $2`,
          [profile, oldKey],
        )
      ).rows[0]!.n,
    ).toBe(1);
    await expect(
      as(profile, () => client.query(`SELECT waves_register_device($1::bytea)`, [oldKey])),
    ).rejects.toThrow('DEVICE_REVOKED');
    const visible = await as(profile, () =>
      client.query(
        `SELECT device_id, public_key, sig_key, kv FROM waves_group_devices($1) WHERE device_id = $2`,
        [group.groupId, id],
      ),
    );
    expect(visible.rows[0]).toMatchObject({
      device_id: id,
      public_key: nextKey,
      sig_key: sig,
      kv: 3,
    });
  });

  it('refuses another member and malformed public or signature keys', async () => {
    const idResult = await as(group.profileIds[0]!, () =>
      client.query(`SELECT waves_register_device($1::bytea) id`, [randomBytes(32)]),
    );
    const id = idResult.rows[0]!.id;
    await expect(
      as(group.profileIds[1]!, () =>
        client.query(`SELECT waves_rotate_device_key($1, $2::bytea, $3::bytea)`, [
          id,
          randomBytes(32),
          randomBytes(32),
        ]),
      ),
    ).rejects.toThrow();
    await expect(
      as(group.profileIds[0]!, () =>
        client.query(`SELECT waves_rotate_device_key($1, $2::bytea, $3::bytea)`, [
          id,
          randomBytes(31),
          randomBytes(32),
        ]),
      ),
    ).rejects.toThrow();
    await expect(
      as(group.profileIds[0]!, () =>
        client.query(`SELECT waves_rotate_device_key($1, $2::bytea, $3::bytea)`, [
          id,
          randomBytes(32),
          randomBytes(31),
        ]),
      ),
    ).rejects.toThrow();
  });
});
