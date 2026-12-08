/** ota_checkins: service_role only; one row per install per day; the admin read returns each install's latest check. */

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});

const record = (hash: string, current: string | null) =>
  client.query(
    `SELECT public.waves_record_ota_checkin($1,'ios','native-test','production',$2,'emb','new','msg',now())`,
    [hash, current],
  );

describe('ota_checkins', () => {
  it.each(['anon', 'authenticated'])(
    '%s can neither read, write nor call the functions',
    async (role) => {
      for (const sql of [
        `SELECT * FROM public.ota_checkins`,
        `SELECT public.waves_admin_ota_installs(30)`,
        `SELECT public.waves_record_ota_checkin('h','ios','r','c',NULL,NULL,NULL,NULL,NULL)`,
      ]) {
        await client.query('BEGIN');
        try {
          await client.query(`SET LOCAL ROLE ${role}`);
          await expectDenied(client.query(sql));
        } finally {
          await client.query('ROLLBACK');
        }
      }
    },
  );

  it('upserts one row per install per day and reports the latest check', async () => {
    await client.query('BEGIN');
    try {
      await record('h1', null);
      await record('h1', 'new');
      await record('h2', 'old');
      const { rows } = await client.query(
        `SELECT client_hash, checks FROM public.ota_checkins WHERE runtime = 'native-test' ORDER BY 1`,
      );
      expect(rows).toEqual([
        { client_hash: 'h1', checks: 2 },
        { client_hash: 'h2', checks: 1 },
      ]);
      const { rows: out } = await client.query(`SELECT public.waves_admin_ota_installs(30) AS r`);
      const h1 = out[0].r.find((r: { client_hash: string }) => r.client_hash === 'h1');
      expect(h1.current_update_id).toBe('new');
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
