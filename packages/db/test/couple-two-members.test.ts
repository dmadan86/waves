/**
 * PF-2: a couple group holds at most 2 live account members (ghosts do not count),
 * and a bigger group cannot be converted into a couple. Fails before
 * 20270120100000_couple_two_members.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied, seedGroup, seedVerifiedGroup, verifyPhones } from './helpers';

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

async function person(): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'P', 'INR')`,
    [id],
  );
  await verifyPhones(client, [id]);
  return id;
}

const join = async (groupId: string, profileId: string) => {
  await client.query(`SAVEPOINT j`);
  try {
    await client.query(
      `INSERT INTO group_members (group_id, profile_id, role) VALUES ($1, $2, 'member')`,
      [groupId, profileId],
    );
  } catch (caught) {
    await client.query(`ROLLBACK TO SAVEPOINT j`);
    throw caught;
  }
};

async function couple(members = 2, ghosts = 0) {
  const g = await seedVerifiedGroup(client, {
    memberCount: members,
    ghostCount: ghosts,
    name: 'Us',
  });
  // Placeholders in a couple are old data now (20270408090000 refuses new
  // ones), so the conversion that would bring them in runs with that guard off.
  await client.query(`ALTER TABLE groups DISABLE TRIGGER groups_family_verified`);
  await client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [g.groupId]);
  await client.query(`ALTER TABLE groups ENABLE TRIGGER groups_family_verified`);
  return g;
}

it('lets the normal two-person couple form', async () => {
  const g = await couple(2);
  expect(g.profileIds).toHaveLength(2);
});

it('refuses a third live account member, and ghosts do not count', async () => {
  const g = await couple(2, 1);
  expect(await expectDenied(join(g.groupId, await person()))).toMatch(/COUPLE_FULL/);
});

it('lets a third join once one partner has left, and refuses their return', async () => {
  const g = await couple(2);
  await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [g.memberIds[1]]);
  await join(g.groupId, await person());
  expect(
    await expectDenied(
      client.query(`UPDATE group_members SET left_at = NULL WHERE id = $1`, [g.memberIds[1]]),
    ),
  ).toMatch(/COUPLE_FULL/);
});

it('refuses claiming a ghost into a full couple', async () => {
  const g = await couple(2, 1);
  expect(
    await expectDenied(
      client.query(`UPDATE group_members SET profile_id = $1 WHERE id = $2`, [
        await person(),
        g.memberIds[2],
      ]),
    ),
  ).toMatch(/COUPLE_FULL/);
});

it('does not limit other group types', async () => {
  const g = await seedGroup(client, { memberCount: 2 });
  await join(g.groupId, await person());
});

it('refuses converting a group with more than 2 live accounts into a couple', async () => {
  const g = await seedVerifiedGroup(client, { memberCount: 3 });
  await client.query(`SAVEPOINT c`);
  expect(
    await expectDenied(
      client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [g.groupId]),
    ),
  ).toMatch(/COUPLE_FULL/);
  await client.query(`ROLLBACK TO SAVEPOINT c`);
  await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [g.memberIds[2]]);
  await client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [g.groupId]);
});
