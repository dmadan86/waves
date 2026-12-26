import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup } from './helpers';

// Members: 0 owner, 1 manager, 2 employee, 3 vendor login.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;

async function userIn<T>(grp: typeof g, i: number, run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT actor_scope');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: grp.profileIds[i], role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
    return await run();
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT actor_scope');
    throw error;
  } finally {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims','',true)");
    await db.query('RELEASE SAVEPOINT actor_scope');
  }
}
async function isolated(run: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await run();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function denied(run: () => Promise<unknown>) {
  await db.query('SAVEPOINT expected_failure');
  try {
    await expectDenied(run());
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected_failure');
  }
}

async function makeCompany(roles: string[]) {
  const grp = await seedGroup(db, { memberCount: roles.length });
  await db.query('DELETE FROM groups WHERE id=$1', [grp.groupId]);
  grp.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [grp.groupId, grp.profileIds[0]],
  );
  for (let i = 0; i < roles.length; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      grp.memberIds[i],
      grp.groupId,
      grp.profileIds[i],
      roles[i],
    ]);
  return grp;
}
const owner = (i: number, write = false) =>
  userIn(g, i, () => db.query('SELECT waves_company_market_owner($1,$2)', [g.groupId, write]));

describe('company marketplace link', () => {
  beforeAll(async () => {
    db = await connect();
    g = await makeCompany(['admin', 'manager', 'member', 'vendor']);
  }, 60_000);
  afterAll(async () => {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  });

  it('only the owner may buy', () =>
    isolated(async () => {
      expect((await owner(0)).rows[0].waves_company_market_owner).toBe(g.memberIds[0]);
      for (const i of [1, 2, 3]) await denied(() => owner(i));
    }));

  it('a suspended company can look but not buy', () =>
    isolated(async () => {
      await db.query('UPDATE groups SET suspended_at=now() WHERE id=$1', [g.groupId]);
      await owner(0, false);
      await denied(() => owner(0, true));
    }));

  it('no client can read or write the stored key, and it goes with the company', () =>
    isolated(async () => {
      await db.query(
        `INSERT INTO company_market_links(group_id,key_enc,buyer_name,linked_by) VALUES($1,'x','B',$2)`,
        [g.groupId, g.memberIds[0]],
      );
      for (const sql of [
        'SELECT * FROM company_market_links',
        "UPDATE company_market_links SET buyer_name='y'",
        'DELETE FROM company_market_links',
      ])
        await denied(() => userIn(g, 0, () => db.query(sql)));
      await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
      expect((await db.query('SELECT 1 FROM company_market_links')).rowCount).toBe(0);
    }));
});
