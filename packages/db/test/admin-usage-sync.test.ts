import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
const tag = `usage-${randomUUID()}`;
const normal = randomUUID();
const testUser = randomUUID();
const groupId = randomUUID();
const deviceId = randomUUID();
const testDeviceId = randomUUID();
const ids = [normal, testUser];

const usage = async (days = 7, includeTest = false) =>
  (await client.query(`SELECT public.waves_admin_usage_sync($1,$2) AS v`, [days, includeTest]))
    .rows[0].v;

beforeAll(async () => {
  client = await connect();
  await client.query(`INSERT INTO public.profiles(id,display_name) VALUES ($1,$3),($2,$4)`, [
    normal,
    testUser,
    `${tag} normal`,
    `${tag} test`,
  ]);
  await client.query(`INSERT INTO public.test_accounts(user_id) VALUES ($1)`, [testUser]);
  await client.query(
    `INSERT INTO public.groups(id,name,type,created_by) VALUES ($1,$2,'trip',$3)`,
    [groupId, `${tag} group`, normal],
  );
  await client.query(
    `INSERT INTO public.group_members(id,group_id,profile_id,role,joined_via) VALUES ($1,$2,$3,'admin','creator')`,
    [randomUUID(), groupId, normal],
  );
  await client.query(
    `INSERT INTO public.device_sessions(profile_id,device_id,platform,app_version) VALUES ($1,$2,'android','1.0.0'),($3,$4,'ios','2.0.0')`,
    [normal, `${tag}-phone`, testUser, `${tag}-test-phone`],
  );
  await client.query(
    `INSERT INTO public.sync_mutations(client_mutation_id,profile_id,group_id,kind) VALUES ($1,$2,$3,$4),($5,$6,$3,$4)`,
    [randomUUID(), normal, groupId, tag, randomUUID(), testUser],
  );
  await client.query(
    `INSERT INTO public.sync_refusals(profile_id,group_id,kind,code) VALUES ($1,$2,$3,$4),($5,$2,$3,$4)`,
    [normal, groupId, tag, `${tag}-refusal`, testUser],
  );
  await client.query(
    `INSERT INTO public.e2ee_devices(id,profile_id,public_key) VALUES ($1,$2,decode(repeat('11',32),'hex')),($3,$4,decode(repeat('22',32),'hex'))`,
    [deviceId, normal, testDeviceId, testUser],
  );
  await client.query(
    `INSERT INTO public.group_mailbox(group_id,sender_device_id,sender_profile_id,recipient_device_id,ciphertext) VALUES ($1,$2,$3,$2,decode('aabbcc','hex')),($1,$4,$5,$4,decode('aabb','hex'))`,
    [groupId, deviceId, normal, testDeviceId, testUser],
  );
  await client.query(
    `INSERT INTO public.group_mailbox_receipts(sender_device_id,delivery_id,sender_profile_id) VALUES ($1,$2,$3),($4,$5,$6)`,
    [deviceId, randomUUID(), normal, testDeviceId, randomUUID(), testUser],
  );
});

afterAll(async () => {
  await client?.query(`DELETE FROM public.group_mailbox_receipts WHERE sender_profile_id=ANY($1)`, [
    ids,
  ]);
  await client?.query(`DELETE FROM public.group_mailbox WHERE sender_profile_id=ANY($1)`, [ids]);
  await client?.query(`DELETE FROM public.e2ee_devices WHERE profile_id=ANY($1)`, [ids]);
  await client?.query(`DELETE FROM public.sync_refusals WHERE profile_id=ANY($1)`, [ids]);
  await client?.query(`DELETE FROM public.sync_mutations WHERE profile_id=ANY($1)`, [ids]);
  await client?.query(`DELETE FROM public.device_sessions WHERE profile_id=ANY($1)`, [ids]);
  await client?.query(`DELETE FROM public.groups WHERE id=$1`, [groupId]);
  await client?.query(`DELETE FROM public.test_accounts WHERE user_id=$1`, [testUser]);
  await client?.query(`DELETE FROM public.profiles WHERE id=ANY($1)`, [ids]);
  await client?.end();
});

describe('waves_admin_usage_sync', () => {
  it('returns the aggregate shape and zero-filled daily buckets', async () => {
    const v = await usage();
    expect(Object.keys(v).sort()).toEqual(['mailbox', 'spaces', 'sync', 'users']);
    expect(Object.keys(v.users).sort()).toEqual(
      [
        'active_30d',
        'active_7d',
        'by_platform',
        'by_version',
        'devices_per_user',
        'min_version',
        'new_30d',
        'new_7d',
        'signups_daily',
        'total',
      ].sort(),
    );
    expect(v.users.signups_daily).toHaveLength(7);
    expect(v.spaces.created_daily).toHaveLength(7);
    expect(v.sync.pushes_daily).toHaveLength(7);
    expect(v.mailbox.sent_daily).toHaveLength(7);
    expect(v.users.total).toBeGreaterThanOrEqual(1);
    expect(v.spaces.created_total.group).toBeGreaterThanOrEqual(1);
    expect(v.mailbox.pending_bytes).toBeGreaterThanOrEqual(3);
  });

  it('excludes test users and their groups/devices/mailbox unless requested, and exposes no seeded identity', async () => {
    const ordinary = JSON.stringify(await usage());
    const included = await usage(7, true);
    for (const secret of [
      ...ids,
      groupId,
      deviceId,
      `${tag} normal`,
      `${tag} test`,
      `${tag} group`,
      `${tag}-phone`,
    ])
      expect(ordinary).not.toContain(secret);
    expect(included.mailbox.devices_registered).toBeGreaterThanOrEqual(2);
    expect(included.mailbox.pending).toBeGreaterThanOrEqual(2);
    expect(
      included.sync.refusals.find((r: { code: string }) => r.code === `${tag}-refusal`)?.count,
    ).toBeGreaterThanOrEqual(2);
  });

  it('clamps the daily window to 1..365 days', async () => {
    expect((await usage(0)).users.signups_daily).toHaveLength(1);
    expect((await usage(9999)).users.signups_daily).toHaveLength(365);
  });

  it('is denied to anon and authenticated', async () => {
    for (const role of ['anon', 'authenticated']) {
      await client.query('BEGIN');
      try {
        await client.query(`SET LOCAL ROLE ${role}`);
        const message = await expectDenied(client.query(`SELECT public.waves_admin_usage_sync()`));
        expect(message).toMatch(/permission denied/);
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });
});
