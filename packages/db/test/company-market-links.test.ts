import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { asRole, connect, expectDenied, seedGroup, type SeededGroup } from './helpers';

// Members: 0 owner, 1 manager, 2 employee, 3 vendor login.
const ROLES = ['admin', 'manager', 'member', 'vendor'];
let db: Client;
let g: SeededGroup;

/** Run one statement as a member of the company; `claims` adds to their session. */
const as = (member: number, sql: string, params: unknown[] = [], claims = {}) =>
  asRole(db, 'authenticated', { sub: g.profileIds[member], role: 'authenticated', ...claims }, () =>
    db.query(sql, params),
  );
const mayBuy = (member: number, write = false, claims = {}) =>
  as(member, 'SELECT waves_company_market_owner($1,$2) AS id', [g.groupId, write], claims);

describe('company marketplace link', () => {
  beforeAll(async () => {
    db = await connect();
    g = await seedGroup(db, { memberCount: ROLES.length });
    const seeded = g.groupId;
    const made = await db.query(
      `INSERT INTO groups(type,default_currency,country_code,created_by) VALUES('company','INR','IN',$1) RETURNING id`,
      [g.profileIds[0]],
    );
    g.groupId = made.rows[0].id;
    await db.query('DELETE FROM groups WHERE id=$1', [seeded]);
    for (const [i, role] of ROLES.entries())
      await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
        g.memberIds[i],
        g.groupId,
        g.profileIds[i],
        role,
      ]);
  }, 60_000);
  afterAll(async () => {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  });

  it('only the owner may buy, and never through an assistant', async () => {
    expect((await mayBuy(0)).rows[0].id).toBe(g.memberIds[0]);
    for (const i of [1, 2, 3]) await expectDenied(mayBuy(i));
    await expectDenied(mayBuy(0, false, { client_id: 'assistant-a' }));
  });

  it('a suspended company can look but not buy', async () => {
    const suspend = (at: string) =>
      db.query(`UPDATE groups SET suspended_at=${at} WHERE id=$1`, [g.groupId]);
    await suspend('now()');
    try {
      expect((await mayBuy(0, false)).rows[0].id).toBe(g.memberIds[0]);
      await expectDenied(mayBuy(0, true));
    } finally {
      await suspend('NULL');
    }
  });

  it('no client can read or write the stored key, and it goes with the company', async () => {
    await db.query(
      `INSERT INTO company_market_links(group_id,key_enc,buyer_name,linked_by) VALUES($1,'x','B',$2)`,
      [g.groupId, g.memberIds[0]],
    );
    await expectDenied(as(0, 'SELECT * FROM company_market_links'));
    await expectDenied(as(0, `UPDATE company_market_links SET buyer_name='y'`));
    await expectDenied(as(0, 'DELETE FROM company_market_links'));
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    const left = await db.query('SELECT 1 FROM company_market_links WHERE group_id=$1', [
      g.groupId,
    ]);
    expect(left.rowCount).toBe(0);
  });
});
