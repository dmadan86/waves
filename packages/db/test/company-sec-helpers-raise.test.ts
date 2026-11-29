import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 employee A (task owner), 2 employee B, 3 vendor login.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const task = randomUUID();
const as = <T>(i: number, run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[i], role: 'authenticated' }, run);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 4 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  const roles = ['admin', 'member', 'member', 'vendor'];
  for (let i = 0; i < 4; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      roles[i],
    ]);
  await db.query(
    "INSERT INTO company_work_tasks(id,group_id,member_id,day,title,created_by) VALUES($1,$2,$3,current_date,'t',$4)",
    [task, g.groupId, g.memberIds[1], g.memberIds[0]],
  );
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('task helpers', () => {
  it.each([1, 2, 3])('member %i cannot set helpers and is told so', async (u) => {
    const m = await expectDenied(
      as(u, () =>
        db.query('SELECT waves_company_work_helpers_set($1,$2,ARRAY[$3::uuid])', [
          g.groupId,
          task,
          g.memberIds[2],
        ]),
      ),
    );
    expect(m).toMatch(/NOT_ALLOWED/);
  });
  it('the owner can', async () => {
    await as(0, () =>
      db.query('SELECT waves_company_work_helpers_set($1,$2,ARRAY[$3::uuid])', [
        g.groupId,
        task,
        g.memberIds[2],
      ]),
    );
  });
});
