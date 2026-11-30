/**
 * PF-1: someone who left on their own cannot clear their own `left_at` (an
 * unfiltered UPDATE reaches their hidden row) and be back with no invite.
 * Fails before 20270120090000_group_members_no_self_rejoin.
 */

import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied, seedGroup } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

async function selfEdit(profileId: string, set: string) {
  await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  await client.query('SET LOCAL ROLE authenticated');
  await client.query(`SAVEPOINT attempt`);
  try {
    await client.query(`UPDATE group_members SET ${set}`);
  } catch (caught) {
    await client.query(`ROLLBACK TO SAVEPOINT attempt`);
    throw caught;
  } finally {
    await client.query('RESET ROLE');
  }
}

const leftAt = async (groupId: string, profileId: string) =>
  (
    await client.query(`SELECT left_at FROM group_members WHERE group_id=$1 AND profile_id=$2`, [
      groupId,
      profileId,
    ])
  ).rows[0].left_at as Date | null;

it('refuses clearing left_at after leaving, and keeps them out', async () => {
  const g = await seedGroup(client, { memberCount: 2, name: 'Goa' });
  const leaver = g.profileIds[1] as string;
  await client.query(
    `UPDATE group_members SET left_at = now() - interval '1 hour' WHERE group_id=$1 AND profile_id=$2`,
    [g.groupId, leaver],
  );
  expect(await expectDenied(selfEdit(leaver, 'left_at = NULL'))).toMatch(/FORBIDDEN_COLUMN/);
  expect(await leftAt(g.groupId, leaver)).not.toBeNull();
});

it('still lets a live member leave (set left_at) and edit other columns', async () => {
  const g = await seedGroup(client, { memberCount: 2, name: 'Goa' });
  const me = g.profileIds[1] as string;
  await selfEdit(me, `left_at = now()`);
  expect(await leftAt(g.groupId, me)).not.toBeNull();
});

it('leaves a never-left member untouched when they write left_at = NULL', async () => {
  const g = await seedGroup(client, { memberCount: 2, name: 'Goa' });
  const me = g.profileIds[1] as string;
  await selfEdit(me, `left_at = NULL`);
  expect(await leftAt(g.groupId, me)).toBeNull();
});
