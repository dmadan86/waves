/**
 * A share never lands on someone who has left (production: a phone behind a
 * removal wrote a new bill split four ways, one of them the removed member).
 * `waves_apply_expense` refuses a NEW share for a removed member; an edit of a
 * bill they already hold a share on keeps its history.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, seedGroup } from './helpers.js';
import type { SeededGroup } from './helpers.js';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

async function write(
  g: SeededGroup,
  memberIds: string[],
  expenseId: string | null = null,
  createdAt: string | null = null,
) {
  const each = (3000 / memberIds.length).toString();
  await client.query('SAVEPOINT w');
  try {
    const { rows } = await client.query(
      `SELECT waves_apply_expense(
        p_group_id => $1, p_expense_id => $2, p_author_member_id => $3,
        p_description => 'Stay', p_category => NULL, p_expense_date => '2026-10-01',
        p_currency => 'INR', p_amount => 3000, p_split_type => 'equal',
        p_split_params => '{"kind":"equal"}', p_payers => $4::jsonb,
        p_shares => $5::jsonb, p_client_mutation_id => $6,
        p_created_at => $7::timestamptz
      ) AS result`,
      [
        g.groupId,
        expenseId,
        g.memberIds[0],
        JSON.stringify([{ memberId: g.memberIds[0], amount: '3000' }]),
        JSON.stringify(memberIds.map((memberId) => ({ memberId, amount: each }))),
        randomUUID(),
        createdAt,
      ],
    );
    await client.query('RELEASE SAVEPOINT w');
    return rows[0].result as { expenseId: string };
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT w');
    throw error;
  }
}

async function removeMember(g: SeededGroup, index: number) {
  await client.query(`UPDATE group_members SET left_at = now(), removed_at = now() WHERE id = $1`, [
    g.memberIds[index],
  ]);
}

describe('waves_apply_expense and removed members', () => {
  it('does not store a new share for a removed member', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await removeMember(g, 2);

    await expect(write(g, g.memberIds)).rejects.toThrow(/MEMBER_REMOVED/);
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM expense_shares WHERE member_id = $1`,
      [g.memberIds[2]],
    );
    expect(rows[0].n).toBe(0);
  });

  it('accepts the same bill split among the members who remain', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await removeMember(g, 2);
    await expect(write(g, g.memberIds.slice(0, 2))).resolves.toHaveProperty('expenseId');
  });

  it('lets an edit of an old bill keep the share the departed member already held', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    const first = await write(g, g.memberIds);
    await removeMember(g, 2);
    await expect(write(g, g.memberIds, first.expenseId)).resolves.toHaveProperty('expenseId');
  });

  it('keeps a share for someone who left AFTER the bill was made (an old queued bill)', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await removeMember(g, 2);
    const before = new Date(Date.now() - 3_600_000).toISOString();
    await expect(write(g, g.memberIds, null, before)).resolves.toHaveProperty('expenseId');
  });

  it('refuses it when the bill was made after they left, and a claimed future time does not help', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await removeMember(g, 2);
    const future = new Date(Date.now() + 3_600_000).toISOString();
    await expect(write(g, g.memberIds, null, future)).rejects.toThrow(/MEMBER_REMOVED/);
  });

  it('is one function with the new argument, granted to the service role only', async () => {
    const { rows } = await client.query(
      `SELECT pronargs, has_function_privilege('anon', oid, 'EXECUTE') AS anon,
              has_function_privilege('authenticated', oid, 'EXECUTE') AS authed,
              has_function_privilege('service_role', oid, 'EXECUTE') AS service
         FROM pg_proc WHERE proname = 'waves_apply_expense'`,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ pronargs: 31, anon: false, authed: false, service: true });
  });
});
