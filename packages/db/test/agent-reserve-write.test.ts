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

  it('finish_write relabels a reservation, or releases it', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      const first = (await reserve('expense.add', '100', 'USD')).rows[0].id;
      await client.query(`SELECT waves_agent_finish_write($1, 'expense.edit', NULL)`, [first]);
      const second = (await reserve('expense.add', '100', 'USD')).rows[0].id;
      await client.query(`SELECT waves_agent_finish_write($1, NULL, NULL)`, [second]);
      const { rows } = await client.query(
        `SELECT id, action FROM agent_writes WHERE profile_id = $1`,
        [profileId],
      );
      expect(rows).toEqual([{ id: first, action: 'expense.edit' }]);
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
