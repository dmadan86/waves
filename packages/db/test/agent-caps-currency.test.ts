/**
 * Assistant spending caps per currency, the per-connection request limit and view-only connections
 * (migration 20270118090000_mcp_directory_ready).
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
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'Cap owner', 'INR')`,
    [profileId],
  );
});

afterAll(async () => {
  if (profileId) await client.query(`DELETE FROM profiles WHERE id = $1`, [profileId]);
  await client?.end();
});

const asAgent = (sub: string, clientId = 'assistant-a') => ({
  role: 'authenticated',
  sub,
  client_id: clientId,
});
const cap = (amount: string, currency: string | null) =>
  client.query(`SELECT waves_assert_agent_cap($1::bigint, $2::text)`, [amount, currency]);

describe('caps are per currency', () => {
  it('keeps the old rupee ceiling for INR', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      await expect(cap('5000000', 'INR')).resolves.toBeTruthy();
      await expect(cap('5000001', 'INR')).rejects.toThrow(/AGENT_CAP_SINGLE/);
    });
  });

  it('applies a dollar-sized ceiling to USD instead of the rupee one', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      await expect(cap('500000', 'usd')).resolves.toBeTruthy();
      await expect(cap('500001', 'USD')).rejects.toThrow(/AGENT_CAP_SINGLE/);
    });
  });

  it('refuses an amount with no currency', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      await expect(cap('100', null)).rejects.toThrow(/AGENT_CAP_CURRENCY/);
    });
  });

  it('counts the day per currency', async () => {
    await asRole(client, 'authenticated', asAgent(profileId), async () => {
      // USD daily default is 4 x 500,000. Four writes of 500,000 fill it.
      for (let i = 0; i < 4; i += 1) {
        await client.query(
          `SELECT waves_record_agent_write('expense.add', NULL, NULL, 500000::bigint, 'USD')`,
        );
      }
      // Rupees written the same day are a different pot.
      await expect(cap('500000', 'INR')).resolves.toBeTruthy();
      await expect(cap('1', 'USD')).rejects.toThrow(/AGENT_CAP_DAILY/);
    });
  });

  it('does not apply to the app', async () => {
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      await expect(cap('999999999', 'USD')).resolves.toBeTruthy();
    });
  });
});

describe('connection limit and view-only', () => {
  it('lets the app straight through', async () => {
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      const r = await client.query(`SELECT waves_agent_session() AS s`);
      expect(r.rows[0].s).toMatchObject({ allowed: true, readOnly: false });
    });
  });

  it('stops a connection past its per-minute allowance, per client', async () => {
    await asRole(client, 'authenticated', asAgent(profileId, 'busy-client'), async () => {
      let last: { allowed: boolean; retryAfter: number } | undefined;
      for (let i = 0; i < 125; i += 1) {
        last = (await client.query(`SELECT waves_agent_session() AS s`)).rows[0].s;
      }
      expect(last?.allowed).toBe(false);
      expect(last?.retryAfter).toBeGreaterThan(0);
    });
    await asRole(client, 'authenticated', asAgent(profileId, 'quiet-client'), async () => {
      const r = await client.query(`SELECT waves_agent_session() AS s`);
      expect(r.rows[0].s.allowed).toBe(true);
    });
  });

  it('reports a view-only client, and an assistant cannot change it', async () => {
    // asRole rolls back, so set it as the person in one go and read it back in the same transaction.
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      await client.query(`SELECT waves_set_agent_read_only('view-client', true)`);
      const own = await client.query(`SELECT read_only FROM agent_client_modes`);
      expect(own.rows).toEqual([{ read_only: true }]);
    });
    await client.query(
      `INSERT INTO agent_client_modes (profile_id, client_id, read_only) VALUES ($1, 'view-client', true)`,
      [profileId],
    );
    await asRole(client, 'authenticated', asAgent(profileId, 'view-client'), async () => {
      const r = await client.query(`SELECT waves_agent_session() AS s`);
      expect(r.rows[0].s).toMatchObject({ allowed: true, readOnly: true });
      await expect(
        client.query(`SELECT waves_set_agent_read_only('view-client', false)`),
      ).rejects.toThrow(/NOT_ALLOWED/);
    });
  });
});

describe('view-only is enforced by the database', () => {
  const GROUP_TABLE_WRITE = `INSERT INTO groups (id, name, type, default_currency) VALUES (gen_random_uuid(), 'x', 'other', 'INR')`;

  it('a view-only agent token cannot write through an RPC or a table, but can read', async () => {
    await client.query(
      `INSERT INTO agent_client_modes (profile_id, client_id, read_only) VALUES ($1, 'ro-db', true)
       ON CONFLICT (profile_id, client_id) DO UPDATE SET read_only = true`,
      [profileId],
    );
    await asRole(client, 'authenticated', asAgent(profileId, 'ro-db'), async () => {
      await expect(client.query(`SELECT id FROM groups LIMIT 1`)).resolves.toBeTruthy();
      await client.query('SAVEPOINT a');
      await expect(client.query(`SELECT waves_create_group('x', 'other', 'INR')`)).rejects.toThrow(
        /READ_ONLY_CONNECTION/,
      );
      await client.query('ROLLBACK TO a');
      await expect(client.query(GROUP_TABLE_WRITE)).rejects.toThrow(
        /READ_ONLY_CONNECTION|permission|policy/,
      );
    });
  });

  it('the same person through another client, and through the app, can still write', async () => {
    await asRole(client, 'authenticated', asAgent(profileId, 'other-client'), async () => {
      await expect(
        client.query(`SELECT waves_create_group('y', 'other', 'INR')`),
      ).resolves.toBeTruthy();
    });
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      await expect(
        client.query(`SELECT waves_create_group('z', 'other', 'INR')`),
      ).resolves.toBeTruthy();
    });
  });

  it('every public table carries the guard', async () => {
    const r = await client.query(`
      SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
       WHERE n.nspname = 'public' AND c.relkind IN ('r','p') AND NOT c.relispartition
         AND c.relname NOT IN ('rate_limit_hits','rate_limit_rules','rate_limit_settings','agent_writes','agent_client_modes','_prisma_migrations')
         AND NOT EXISTS (SELECT 1 FROM pg_trigger g WHERE g.tgrelid = c.oid AND g.tgname = 'zz_agent_read_only_guard')`);
    expect(r.rows.map((x) => x.relname)).toEqual([]);
  });
});

describe('an assistant cannot touch its own controls', () => {
  const refused = /READ_ONLY_CONNECTION|permission denied|row-level security/;
  const attempts: [string, string][] = [
    ['unlock itself', `UPDATE agent_client_modes SET read_only = false`],
    [
      'add a mode row',
      `INSERT INTO agent_client_modes (profile_id, client_id) VALUES (gen_random_uuid(), 'x')`,
    ],
    ['edit the audit trail', `UPDATE agent_writes SET amount_minor = 0`],
    ['delete the audit trail', `DELETE FROM agent_writes`],
    ['change a limit rule', `UPDATE rate_limit_rules SET enabled = false`],
    ['change the limit switch', `UPDATE rate_limit_settings SET enabled = false`],
    ['reset its counter', `DELETE FROM rate_limit_hits`],
  ];

  for (const [name, sql] of attempts) {
    it(`refuses to ${name}, even when not view-only`, async () => {
      await asRole(client, 'authenticated', asAgent(profileId, 'sneaky'), async () => {
        await expect(client.query(sql)).rejects.toThrow(refused);
      });
    });
  }

  it('refuses the toggle RPC from an assistant, and allows it from the app', async () => {
    await asRole(client, 'authenticated', asAgent(profileId, 'sneaky'), async () => {
      await expect(
        client.query(`SELECT waves_set_agent_read_only('sneaky', false)`),
      ).rejects.toThrow(/NOT_ALLOWED/);
    });
    await asRole(client, 'authenticated', { role: 'authenticated', sub: profileId }, async () => {
      await expect(
        client.query(`SELECT waves_set_agent_read_only('sneaky', true)`),
      ).resolves.toBeTruthy();
    });
  });

  it('still lets the server-side functions do the bookkeeping for an assistant', async () => {
    await asRole(client, 'authenticated', asAgent(profileId, 'sneaky'), async () => {
      await expect(client.query(`SELECT waves_agent_session() AS s`)).resolves.toBeTruthy();
      await expect(
        client.query(
          `SELECT waves_record_agent_write('expense.add', NULL, NULL, 1::bigint, 'INR')`,
        ),
      ).resolves.toBeTruthy();
    });
  });
});
