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
const ask = (member: number, kind: string, type: string | null = null) =>
  db.query("SELECT waves_company_leave_set($1,$2,$3,current_date,current_date,false,$4,'x',$5)", [
    g.groupId,
    randomUUID(),
    g.memberIds[member],
    kind,
    type,
  ]);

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

describe('leave requests', () => {
  it('a request with no type is attached to the active type of its kind', async () => {
    const r = await as(1, async () => {
      await ask(1, 'casual');
      return db.query(
        'SELECT l.leave_type_id, t.kind FROM company_leave l JOIN company_leave_types t ON t.id=l.leave_type_id',
      );
    });
    expect(r.rows[0].kind).toBe('casual');
  });
  it('a request with no type and no matching kind is refused when the company has types', async () => {
    expect(await expectDenied(as(1, () => ask(1, 'other')))).toMatch(/leave type/);
  });
  it('a vendor login cannot file leave', async () => {
    expect(await expectDenied(as(2, () => ask(2, 'casual')))).toMatch(/NOT_ALLOWED/);
  });
});
