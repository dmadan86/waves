/**
 * The ledger importers are not a way into a company's people list.
 *
 * `waves_import_ledger` and `waves_import_into_group` mint a placeholder member for every
 * name in the file that matches nobody. In a company only an admin or manager may add a
 * person (`waves_add_ghost_member` refuses anyone else), but the importers only checked
 * that the caller was in the group. An expense row in a company is refused further down
 * (COMPANY_GROUP), so a call with no expenses still went through: any employee, or a
 * vendor's login, could add people to the company. A company has its own importer, which
 * goes through the add-person path, so both ledger importers now refuse a company outright.
 *
 * Members: 0 owner (admin), 1 employee, 2 vendor login.
 */
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, seedGroup } from './helpers';

let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const m = (i: number) => g.memberIds[i]!;

async function as<T>(i: number, run: () => Promise<T>): Promise<T> {
  await db.query("SELECT set_config('request.jwt.claims',$1,false)", [
    JSON.stringify({ sub: g.profileIds[i]!, role: 'authenticated' }),
  ]);
  await db.query('SET ROLE authenticated');
  try {
    return await run();
  } finally {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims','',false)");
  }
}

const ghosts = async (name: string) =>
  (
    await db.query(
      'SELECT count(*)::int AS n FROM group_members WHERE group_id=$1 AND ghost_name=$2',
      [g.groupId, name],
    )
  ).rows[0].n as number;

const importLedger = (who: number, name: string) =>
  as(who, () =>
    db.query("SELECT waves_import_ledger($1,$2::jsonb,'[]'::jsonb,'[]'::jsonb,'splitwise')", [
      g.groupId,
      JSON.stringify([{ name, memberId: null }]),
    ]),
  );

const importIntoGroup = (who: number, name: string) =>
  as(who, () =>
    db.query("SELECT waves_import_into_group($1,$2,'csv',$3::jsonb,'[]'::jsonb,'[]'::jsonb,true)", [
      g.groupId,
      randomUUID(),
      JSON.stringify([{ name, memberId: null }]),
    ]),
  );

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 3 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]!],
  );
  const roles = ['admin', 'member', 'vendor'];
  for (let i = 0; i < 3; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      m(i),
      g.groupId,
      g.profileIds[i]!,
      roles[i],
    ]);
});

afterAll(async () => {
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]).catch(() => undefined);
  await db.end();
});

describe('ledger import into a company', () => {
  it('an employee cannot add people through waves_import_ledger', async () => {
    await expect(importLedger(1, 'Added By Employee')).rejects.toThrow(/COMPANY_GROUP/);
    expect(await ghosts('Added By Employee')).toBe(0);
  });

  it('a vendor login cannot add people through waves_import_ledger', async () => {
    await expect(importLedger(2, 'Added By Vendor')).rejects.toThrow(/COMPANY_GROUP/);
    expect(await ghosts('Added By Vendor')).toBe(0);
  });

  it('an employee cannot add people through waves_import_into_group', async () => {
    await expect(importIntoGroup(1, 'Batch By Employee')).rejects.toThrow(/COMPANY_GROUP/);
    expect(await ghosts('Batch By Employee')).toBe(0);
  });

  it('the owner is pointed at the company importer too', async () => {
    await expect(importIntoGroup(0, 'Batch By Owner')).rejects.toThrow(/COMPANY_GROUP/);
    await expect(importLedger(0, 'Ledger By Owner')).rejects.toThrow(/COMPANY_GROUP/);
    expect(await ghosts('Batch By Owner')).toBe(0);
  });
});
