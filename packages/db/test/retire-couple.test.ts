import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, seedVerifiedGroup } from './helpers';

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

it('maps a couple insert to home', async () => {
  const id = randomUUID();
  const { rows } = await client.query(
    `INSERT INTO groups (id, name, type, default_currency) VALUES ($1, 'Family', 'couple', 'INR') RETURNING type::text`,
    [id],
  );
  expect(rows[0].type).toBe('home');
});

it('maps a couple type update to home', async () => {
  const group = await seedVerifiedGroup(client, { memberCount: 1 });
  const { rows } = await client.query(
    `UPDATE groups SET type = 'couple' WHERE id = $1 RETURNING type::text`,
    [group.groupId],
  );
  expect(rows[0].type).toBe('home');
});

it('converts a former couple without deleting its members or related rows', async () => {
  const group = await seedVerifiedGroup(client, { memberCount: 2 });
  await client.query(`ALTER TABLE groups DISABLE TRIGGER aa_groups_couple_to_family`);
  await client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [group.groupId]);
  await client.query(`ALTER TABLE groups ENABLE TRIGGER aa_groups_couple_to_family`);
  const beforeMembers = await client.query(
    `SELECT id FROM group_members WHERE group_id = $1 ORDER BY id`,
    [group.groupId],
  );
  const beforeGroup = await client.query(`SELECT id, name FROM groups WHERE id = $1`, [
    group.groupId,
  ]);

  await client.query(`UPDATE groups SET type = 'home' WHERE type::text = 'couple' AND id = $1`, [
    group.groupId,
  ]);

  expect(
    (await client.query(`SELECT type::text FROM groups WHERE id = $1`, [group.groupId])).rows[0]
      .type,
  ).toBe('home');
  expect(
    (
      await client.query(`SELECT id FROM group_members WHERE group_id = $1 ORDER BY id`, [
        group.groupId,
      ])
    ).rows,
  ).toEqual(beforeMembers.rows);
  expect(
    (await client.query(`SELECT id, name FROM groups WHERE id = $1`, [group.groupId])).rows,
  ).toEqual(beforeGroup.rows);
});

it('allows a home group to have three or more live account members', async () => {
  const group = await seedVerifiedGroup(client, { memberCount: 3 });
  await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [group.groupId]);
  const { rows } = await client.query(
    `SELECT count(*)::int AS count FROM group_members WHERE group_id = $1 AND profile_id IS NOT NULL AND left_at IS NULL AND removed_at IS NULL`,
    [group.groupId],
  );
  expect(rows[0].count).toBe(3);
});
