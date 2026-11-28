import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 employee, 2 vendor login.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const roles = ['admin', 'member', 'vendor'];
const as = <T>(i: number, run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[i], role: 'authenticated' }, run);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 3 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 3; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      roles[i],
    ]);
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('the company join link', () => {
  it('is minted by the owner, never readable from the groups row, and short-lived', async () => {
    const { token, inv, again, seen } = await as(0, async () => {
      const t = (await db.query('SELECT waves_ensure_group_join_token($1) AS t', [g.groupId]))
        .rows[0].t as string;
      await db.query('RESET ROLE');
      const i = await db.query(
        "SELECT max_uses, expires_at < now() + interval '91 days' AS short FROM invites WHERE group_id=$1",
        [g.groupId],
      );
      await db.query('SET LOCAL ROLE authenticated');
      const a2 = (await db.query('SELECT waves_ensure_group_join_token($1) AS t', [g.groupId]))
        .rows[0].t;
      const seen = (await db.query('SELECT join_token FROM groups WHERE id=$1', [g.groupId]))
        .rows[0];
      return { token: t, inv: i, again: a2, seen };
    });
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(inv.rows[0]).toEqual({ max_uses: 1000, short: true });
    expect(again).toBe(token);
    expect(seen.join_token).toBeNull();
  });

  it('an employee or vendor cannot get it', async () => {
    for (const u of [1, 2]) {
      const m = await expectDenied(
        as(u, () => db.query('SELECT waves_ensure_group_join_token($1)', [g.groupId])),
      );
      expect(m).toMatch(/NOT_ALLOWED/);
    }
  });

  it('a trip group keeps its readable token', async () => {
    const t = await seedGroup(db, { memberCount: 1 });
    const r = await asRole(
      db,
      'authenticated',
      { sub: t.profileIds[0], role: 'authenticated' },
      async () => {
        await db.query('SELECT waves_ensure_group_join_token($1)', [t.groupId]);
        return db.query('SELECT join_token FROM groups WHERE id=$1', [t.groupId]);
      },
    );
    expect(r.rows[0].join_token).toMatch(/^[0-9a-f]{64}$/);
    await db.query('DELETE FROM groups WHERE id=$1', [t.groupId]);
  });
});
