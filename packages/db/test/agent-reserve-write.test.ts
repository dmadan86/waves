/**
 * Reserve-then-write and the per-day count caps (migration 20270320090000_agent_reserve_write).
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { asRole, connect } from './helpers.js';

let client: Client;
let profileId: string;

beforeAll(async () => {
  client = await connect();
  profileId = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'Reserve owner', 'INR')`,
    [profileId],
  );
});

afterAll(async () => {
  if (profileId) await client.query(`DELETE FROM profiles WHERE id = $1`, [profileId]);
  await client?.end();
});

const asApp = (sub: string) => ({ role: 'authenticated', sub });
const asAgent = (sub: string) => ({ role: 'authenticated', sub, client_id: 'assistant-r' });
const reserve = (action: string, amount: string | null, currency: string | null) =>
  client.query(`SELECT waves_agent_reserve_write($1, NULL, NULL, $2::bigint, $3::text) AS id`, [
    action,
    amount,
    currency,
  ]);

describe('waves_agent_reserve_write', () => {
  it('is a no-op for the app', async () => {
    await asRole(client, 'authenticated', asApp(profileId), async () => {
      const { rows } = await reserve('expense.add', '999999999', 'USD');
      expect(rows[0].id).toBeNull();
    });
  });

  it('inserts the audit row at once, so the next reservation sees it', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      // USD: 500,000 a write and 2,000,000 a day by default.
      for (let i = 0; i < 4; i += 1) {
        const { rows } = await reserve('expense.add', '500000', 'USD');
        expect(rows[0].id).toBeTruthy();
      }
      await expect(reserve('expense.add', '1', 'USD')).rejects.toThrow(/AGENT_CAP_DAILY/);
    });
  });

  it('refuses a single write past the cap and leaves no row behind', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      await client.query('SAVEPOINT s');
      await expect(reserve('expense.add', '500001', 'USD')).rejects.toThrow(/AGENT_CAP_SINGLE/);
      await client.query('ROLLBACK TO s');
      const { rows } = await client.query(
        `SELECT count(*)::int AS n FROM agent_writes WHERE profile_id = $1`,
        [profileId],
      );
      expect(rows[0].n).toBe(0);
    });
  });

  it('marks the row reserved', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      const id = (await reserve('expense.write', '100', 'USD')).rows[0].id;
      const { rows } = await client.query(`SELECT status FROM agent_writes WHERE id = $1`, [id]);
      expect(rows[0].status).toBe('reserved');
    });
  });
});

describe('waves_agent_finish_write (service role only)', () => {
  const finish = (id: string, action: string | null) =>
    client.query(`SELECT waves_agent_finish_write($1, $2, $3) AS done`, [profileId, id, action]);

  it.each(['authenticated', 'anon'] as const)('is not callable by %s', async (role) => {
    await asRole(client, role, asAgent(profileId), async () => {
      await expect(finish(randomUUID(), null)).rejects.toThrow(/permission denied/);
    });
  });

  it('relabels a reserved expense.write only within its family, then commits', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      const id = (await reserve('expense.write', '100', 'USD')).rows[0].id;
      await client.query('RESET ROLE');
      expect((await finish(id, 'settlement.record')).rows[0].done).toBe(false);
      expect((await finish(id, 'expense.edit')).rows[0].done).toBe(true);
      const { rows } = await client.query(`SELECT action, status FROM agent_writes WHERE id = $1`, [
        id,
      ]);
      expect(rows[0]).toEqual({ action: 'expense.edit', status: 'committed' });
    });
  });

  it('cannot release or relabel a committed row', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      const { rows } = await client.query(
        `SELECT waves_record_agent_write('expense.add', NULL, NULL, 100::bigint, 'USD') AS id`,
      );
      await client.query('RESET ROLE');
      expect((await finish(rows[0].id, null)).rows[0].done).toBe(false);
      expect((await finish(rows[0].id, 'expense.edit')).rows[0].done).toBe(false);
      const left = await client.query(`SELECT 1 FROM agent_writes WHERE id = $1`, [rows[0].id]);
      expect(left.rowCount).toBe(1);
    });
  });

  it('releases a reserved row, but not for another person or after ten minutes', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      const released = (await reserve('expense.write', '100', 'USD')).rows[0].id;
      const stale = (await reserve('expense.write', '100', 'USD')).rows[0].id;
      await client.query('RESET ROLE');
      await client.query(
        `UPDATE agent_writes SET created_at = now() - interval '11 minutes' WHERE id = $1`,
        [stale],
      );
      expect(
        (
          await client.query(`SELECT waves_agent_finish_write($1, $2, NULL) AS done`, [
            randomUUID(),
            released,
          ])
        ).rows[0].done,
      ).toBe(false);
      expect((await finish(released, null)).rows[0].done).toBe(true);
      expect((await finish(stale, 'expense.add')).rows[0].done).toBe(false);
      expect((await finish(stale, null)).rows[0].done).toBe(false);
    });
  });
});

describe('count caps for actions with no amount', () => {
  it.each([
    ['expense.delete', 50],
    ['invite.create', 20],
    ['member.add', 20],
  ])('%s stops after %i a day', async (action, limit) => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      for (let i = 0; i < limit; i += 1) {
        await client.query(`SELECT waves_record_agent_write($1)`, [action]);
      }
      await expect(client.query(`SELECT waves_record_agent_write($1)`, [action])).rejects.toThrow(
        /AGENT_CAP_COUNT/,
      );
    });
  });

  it('does not limit the app, or other actions', async () => {
    await asRole(client, 'authenticated', asApp(profileId), async () => {
      for (let i = 0; i < 25; i += 1) {
        await client.query(`SELECT waves_record_agent_write('invite.create')`);
      }
    });
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      for (let i = 0; i < 60; i += 1) {
        await client.query(`SELECT waves_record_agent_write('group.create')`);
      }
    });
  });
});
