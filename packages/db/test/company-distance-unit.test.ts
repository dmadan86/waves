import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, seedGroup } from './helpers';

let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;

// Each test runs as the owner inside a transaction that is rolled back.
async function asOwner(run: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: g.profileIds[0], role: 'authenticated' }),
    ]);
    await run();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function refused(run: () => Promise<unknown>, pattern: RegExp) {
  await db.query('SAVEPOINT s');
  await expect(run()).rejects.toThrow(pattern);
  await db.query('ROLLBACK TO SAVEPOINT s');
}
const mileage = (data: Record<string, unknown>) => {
  const id = randomUUID();
  return db
    .query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      g.memberIds[1],
      'expense',
      JSON.stringify({
        category: 'fuel',
        calcMode: 'distance_rate',
        distanceKm: '10',
        rateMinor: '25',
        occurredOn: '2026-11-10',
        ...data,
      }),
    ])
    .then(() => id);
};
const row = async (id: string) =>
  (await db.query('SELECT * FROM company_entries WHERE id=$1', [id])).rows[0];

beforeAll(async () => {
  db = await connect();
  const seed = await seedGroup(db, { memberCount: 2 });
  g = { ...seed, groupId: randomUUID(), memberIds: seed.memberIds.map(() => randomUUID()) };
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','USD','US',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 2; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      i === 0 ? 'admin' : 'member',
    ]);
});
afterAll(async () => {
  if (db) await db.end();
});

describe('company distance unit', () => {
  it('starts US and GB companies in miles, everyone else in km', async () => {
    const mk = async (type: string, country: string) => {
      const id = randomUUID();
      await db.query(
        'INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,$2,$3,$4,$5)',
        [id, type, 'USD', country, g.profileIds[0]],
      );
      return (await db.query('SELECT distance_unit FROM groups WHERE id=$1', [id])).rows[0]
        .distance_unit;
    };
    expect(await mk('company', 'US')).toBe('mi');
    expect(await mk('company', 'GB')).toBe('mi');
    expect(await mk('company', 'IN')).toBe('km');
    expect(await mk('other', 'US')).toBe('km');
  });

  it('stores km when an old app sends no unit, and keeps the unit it is given', () =>
    asOwner(async () => {
      expect((await row(await mileage({}))).distance_unit).toBe('km');
      const mi = await row(await mileage({ distanceUnit: 'mi' }));
      expect(mi.distance_unit).toBe('mi');
      expect(mi.amount).toBe('250');
    }));

  it('refuses an unknown unit and a unit without a distance', () =>
    asOwner(async () => {
      await refused(() => mileage({ distanceUnit: 'yd' }), /INVALID_UNIT/);
      await refused(
        () =>
          db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            g.groupId,
            randomUUID(),
            g.memberIds[1],
            'expense',
            JSON.stringify({ amount: '100', occurredOn: '2026-11-10', distanceUnit: 'mi' }),
          ]),
        /INVALID_DISTANCE/,
      );
    }));

  it('keeps an entry unit through an edit and lets the owner change the company unit', () =>
    asOwner(async () => {
      const id = await mileage({ distanceUnit: 'mi' });
      await db.query('SELECT waves_company_entry_update($1,$2)', [
        id,
        JSON.stringify({ note: 'x' }),
      ]);
      expect((await row(id)).distance_unit).toBe('mi');
      await db.query('SELECT waves_company_distance_unit_set($1,$2)', [g.groupId, 'km']);
      expect(
        (await db.query('SELECT distance_unit FROM groups WHERE id=$1', [g.groupId])).rows[0]
          .distance_unit,
      ).toBe('km');
      expect((await row(id)).distance_unit).toBe('mi');
      await refused(
        () => db.query('SELECT waves_company_distance_unit_set($1,$2)', [g.groupId, 'yd']),
        /INVALID_UNIT/,
      );
    }));
});
