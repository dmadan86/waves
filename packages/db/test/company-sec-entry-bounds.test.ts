import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 employee.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const as = <T>(i: number, run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[i], role: 'authenticated' }, run);
const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const file = (member: number, amount: string, on: string) =>
  db.query("SELECT waves_company_entry_create($1,$2,$3,'expense',$4::jsonb)", [
    g.groupId,
    randomUUID(),
    g.memberIds[member],
    JSON.stringify({ amount, occurredOn: on }),
  ]);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 2 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 2; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      i ? 'member' : 'admin',
    ]);
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

describe('entry amount and date bounds', () => {
  it('an employee can file today and 90 days back, not further back or in the future', async () => {
    await as(1, async () => {
      await file(1, '100', day(0));
      await file(1, '100', day(-90));
      await file(1, '100', day(1));
    });
    expect(await expectDenied(as(1, () => file(1, '100', day(-93))))).toMatch(/older than 92/);
    expect(await expectDenied(as(1, () => file(1, '100', '2015-01-01')))).toMatch(/older than 92/);
    expect(await expectDenied(as(1, () => file(1, '100', day(3))))).toMatch(/future/);
  });
  it('an absurd amount is refused for everyone', async () => {
    for (const u of [0, 1])
      expect(await expectDenied(as(u, () => file(u, '99999999999999', day(0))))).toMatch(
        /too large/,
      );
  });
  it('the owner may still record an older entry', async () => {
    await as(0, () => file(0, '100', day(-200)));
  });
  it('an entry can be edited without its date moving, but not moved far back', async () => {
    await as(1, async () => {
      const id = randomUUID();
      await db.query("SELECT waves_company_entry_create($1,$2,$3,'expense',$4::jsonb)", [
        g.groupId,
        id,
        g.memberIds[1],
        JSON.stringify({ amount: '100', occurredOn: day(-10) }),
      ]);
      await db.query('SELECT waves_company_entry_update($1,\'{"note":"ok"}\')', [id]);
      const m = await expectDenied(
        db.query('SELECT waves_company_entry_update($1,$2::jsonb)', [
          id,
          JSON.stringify({ occurredOn: '2015-01-01' }),
        ]),
      );
      expect(m).toMatch(/older than 92/);
    });
  });
});
