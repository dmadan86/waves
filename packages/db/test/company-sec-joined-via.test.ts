import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 2 });
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('joined_via', () => {
  it('a member cannot rewrite how they joined', async () => {
    const m = await expectDenied(
      asRole(db, 'authenticated', { sub: g.profileIds[1], role: 'authenticated' }, () =>
        db.query("UPDATE group_members SET joined_via='invite_link' WHERE id=$1", [g.memberIds[1]]),
      ),
    );
    expect(m).toMatch(/joined_via/);
  });

  it('a placeholder a member inserts records no provenance', async () => {
    const r = await asRole(
      db,
      'authenticated',
      { sub: g.profileIds[1], role: 'authenticated' },
      async () => {
        await db.query(
          "INSERT INTO group_members(group_id,ghost_name,joined_via) VALUES($1,'G','invite_link')",
          [g.groupId],
        );
        return db.query(
          "SELECT joined_via FROM group_members WHERE group_id=$1 AND ghost_name='G'",
          [g.groupId],
        );
      },
    );
    expect(r.rows[0].joined_via).toBeNull();
  });

  it('runs after the invite-needs-an-account check, which reads the value it would clear', async () => {
    const r = await db.query(
      "SELECT tgname FROM pg_trigger WHERE tgrelid='group_members'::regclass AND tgname IN ('group_members_join_needs_account','zz_group_members_guard_joined_via') ORDER BY tgname",
    );
    expect(r.rows.map((x) => x.tgname)).toEqual([
      'group_members_join_needs_account',
      'zz_group_members_guard_joined_via',
    ]);
  });
});
