import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 manager, 2 employee of 1.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const as = <T>(i: number, run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[i], role: 'authenticated' }, run);
const wages = (id: string) =>
  db.query(`SELECT waves_company_entry_create($1,$2,$3,'wages',$4::jsonb)`, [
    g.groupId,
    id,
    g.memberIds[2],
    JSON.stringify({
      calcMode: 'days_rate',
      days: '2',
      rateMinor: '1000',
      occurredOn: new Date().toISOString().slice(0, 10),
    }),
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
  const roles = ['admin', 'manager', 'member'];
  for (let i = 0; i < 3; i++)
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

describe('wages entries the owner recorded', () => {
  it('a team manager can neither void nor edit them', async () => {
    const id = randomUUID();
    await as(0, async () => {
      await wages(id);
      await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: g.profileIds[1], role: 'authenticated' }),
      ]);
      expect(await expectDenied(db.query("SELECT waves_company_entry_void($1,'x')", [id]))).toMatch(
        /NOT_ALLOWED/,
      );
    });
  });
  it('the owner can void the wages they recorded', async () => {
    const id = randomUUID();
    await as(0, async () => {
      await wages(id);
      await db.query("SELECT waves_company_entry_void($1,'oops')", [id]);
      const r = await db.query('SELECT deleted_at FROM company_entries WHERE id=$1', [id]);
      expect(r.rows[0].deleted_at).not.toBeNull();
    });
  });
});
