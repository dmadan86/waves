/** voice_outcomes: counts only, service_role only; the recorder allow-lists its arguments. */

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

describe('voice_outcomes', () => {
  it.each(['anon', 'authenticated'])(
    '%s can neither read, write nor call the functions',
    async (role) => {
      for (const sql of [
        `SELECT * FROM public.voice_outcomes`,
        `SELECT * FROM public.waves_admin_voice_outcomes(30)`,
        `SELECT public.waves_record_voice_outcome('ios','agent','ok')`,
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

  it('counts per day and outcome, and refuses values outside the allow-lists', async () => {
    await client.query('BEGIN');
    try {
      const rec = (o: string, p = 'ios') =>
        client.query(`SELECT public.waves_record_voice_outcome($1,'agent',$2)`, [p, o]);
      await rec('ok');
      await rec('ok');
      await rec('error');
      const { rows } = await client.query(
        `SELECT outcome, n::int AS n FROM public.waves_admin_voice_outcomes(30) ORDER BY outcome`,
      );
      expect(rows).toEqual([
        { outcome: 'error', n: 1 },
        { outcome: 'ok', n: 2 },
      ]);
      await client.query('SAVEPOINT bad');
      await expect(rec('transcript text here')).rejects.toThrow();
      await client.query('ROLLBACK TO bad');
      await expect(rec('ok', 'a-user-id')).rejects.toThrow();
    } finally {
      await client.query('ROLLBACK');
    }
  });
});
