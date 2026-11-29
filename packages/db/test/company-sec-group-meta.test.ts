import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner, 1 manager, 2 employee, 3 vendor login.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
let trip: Awaited<ReturnType<typeof seedGroup>>;
const roles = ['admin', 'manager', 'member', 'vendor'];

const as = <T>(i: number, run: () => Promise<T>, grp = g) =>
  asRole(db, 'authenticated', { sub: grp.profileIds[i], role: 'authenticated' }, run);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 4 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 4; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      roles[i],
    ]);
  trip = await seedGroup(db, { memberCount: 2 });
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=ANY($1)', [[g.groupId, trip.groupId]]);
  await db.end();
});

describe('company group details are the owner’s to change', () => {
  const edits = [
    ['name', "name='Hijacked'"],
    ['description', "description='x'"],
    ['cover emoji', "cover_emoji='X'"],
    ['archived', 'archived_at=now()'],
    ['time zone', "time_zone='Asia/Dubai'"],
    ['country', "country_code='US'"],
  ] as const;

  it.each(edits.flatMap(([label, set]) => [1, 2, 3].map((u) => [label, set, u] as const)))(
    '%s | %s | member %i',
    async (_label, set, u) => {
      const msg = await expectDenied(
        as(u, () => db.query(`UPDATE groups SET ${set} WHERE id=$1`, [g.groupId])),
      );
      expect(msg).toMatch(/NOT_AN_ADMIN/);
    },
  );

  it('changing type or currency is refused, and so is a name change afterwards', async () => {
    for (const set of ["type='trip'", "default_currency='USD'"]) {
      const m = await expectDenied(
        as(2, () => db.query(`UPDATE groups SET ${set} WHERE id=$1`, [g.groupId])),
      );
      expect(m).toMatch(/NOT_AN_ADMIN|company|FORBIDDEN/i);
    }
    await expectDenied(
      as(2, () => db.query("UPDATE groups SET name='x' WHERE id=$1", [g.groupId])),
    );
  });

  it('the owner can still rename the company', async () => {
    const r = await as(0, async () => {
      await db.query("UPDATE groups SET name='Renamed' WHERE id=$1", [g.groupId]);
      return db.query('SELECT name FROM groups WHERE id=$1', [g.groupId]);
    });
    expect(r.rows[0].name).toBe('Renamed');
  });

  it('an ordinary group is untouched: any member can still rename it', async () => {
    const r = await as(
      1,
      async () => {
        await db.query("UPDATE groups SET name='Goa' WHERE id=$1", [trip.groupId]);
        return db.query('SELECT name FROM groups WHERE id=$1', [trip.groupId]);
      },
      trip,
    );
    expect(r.rows[0].name).toBe('Goa');
  });
});
