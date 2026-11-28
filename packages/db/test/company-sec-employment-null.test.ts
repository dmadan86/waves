import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 manager of 2, 2 their employee, 3 unassigned employee, 4 other manager.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const roles = ['admin', 'manager', 'member', 'member', 'manager'];
const as = <T>(i: number, run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[i], role: 'authenticated' }, run);
const end = (target: number) =>
  db.query('SELECT waves_company_employment_set($1,$2,false,current_date,null,false,null)', [
    g.groupId,
    g.memberIds[target],
  ]);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 5 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 5; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      roles[i],
    ]);
  await db.query('UPDATE group_members SET manager_id=$1 WHERE id=$2', [
    g.memberIds[1],
    g.memberIds[2],
  ]);
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('ending employment', () => {
  it('a manager cannot end an unassigned employee or another manager’s employee', async () => {
    expect(await expectDenied(as(4, () => end(3)))).toMatch(/NOT_ALLOWED/);
    expect(await expectDenied(as(4, () => end(2)))).toMatch(/NOT_ALLOWED/);
    expect(await expectDenied(as(1, () => end(3)))).toMatch(/NOT_ALLOWED/);
  });
  it('a manager can end their own employee; the owner can end anyone', async () => {
    await as(1, async () => {
      await end(2);
      const r = await db.query('SELECT left_at FROM group_members WHERE id=$1', [g.memberIds[2]]);
      expect(r.rows[0].left_at).not.toBeNull();
    });
    await as(0, async () => {
      await end(3);
      const r = await db.query('SELECT left_at FROM group_members WHERE id=$1', [g.memberIds[3]]);
      expect(r.rows[0].left_at).not.toBeNull();
    });
  });
});
