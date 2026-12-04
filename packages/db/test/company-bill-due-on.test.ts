import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, seedGroup } from './helpers';

// Members: 0 owner, 1 manager.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const items = [{ description: 'Paint', qtyMilli: '1000', rateMinor: '5000' }];

async function asOwner<T>(run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT actor_scope');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: g.profileIds[0], role: 'authenticated' }),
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
const save = (id: string, docType: string, extra: Record<string, unknown> = {}) =>
  asOwner(() =>
    db.query('SELECT waves_company_doc_save($1,$2,$3)', [
      g.groupId,
      id,
      JSON.stringify({ docType, customerName: 'Ravi', docDate: '2027-03-01', items, ...extra }),
    ]),
  );
const dueOf = async (id: string): Promise<string | null> => {
  const r = (
    await db.query("SELECT to_char(due_on,'YYYY-MM-DD') AS d FROM company_documents WHERE id=$1", [
      id,
    ])
  ).rows[0];
  return r.d;
};

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 2 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  const roles = ['admin', 'manager'];
  for (let i = 0; i < 2; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i],
      roles[i],
    ]);
  await db.query('BEGIN');
});
afterAll(async () => {
  if (db) {
    await db.query('ROLLBACK');
    await db.end();
  }
});

describe('client bill due date (G-22)', () => {
  it('saves a due date on a bill, keeps it when an old app edits, clears it with null', async () => {
    const id = randomUUID();
    await save(id, 'bill', { dueOn: '2027-03-15' });
    expect(await dueOf(id)).toBe('2027-03-15');
    // An old app never sends dueOn: the saved date stays.
    await save(id, 'bill', { customerName: 'Ravi K' });
    expect(await dueOf(id)).toBe('2027-03-15');
    await save(id, 'bill', { dueOn: '2027-03-20' });
    expect(await dueOf(id)).toBe('2027-03-20');
    await save(id, 'bill', { dueOn: null });
    expect(await dueOf(id)).toBeNull();
  });

  it('a bill without a due date has none', async () => {
    const id = randomUUID();
    await save(id, 'bill');
    expect(await dueOf(id)).toBeNull();
  });

  it('refuses a due date before the bill date, a bad date, and one on an estimate', async () => {
    await expect(save(randomUUID(), 'bill', { dueOn: '2027-02-28' })).rejects.toThrow(
      /INVALID_DATA/,
    );
    await expect(save(randomUUID(), 'bill', { dueOn: 'soon' })).rejects.toThrow(/INVALID_DATA/);
    await expect(save(randomUUID(), 'estimate', { dueOn: '2027-03-15' })).rejects.toThrow(
      /INVALID_DATA/,
    );
  });

  it('an old app moving the bill date past the saved due date clears it instead of failing', async () => {
    const id = randomUUID();
    await save(id, 'bill', { dueOn: '2027-03-05' });
    await save(id, 'bill', { docDate: '2027-03-10' });
    expect(await dueOf(id)).toBeNull();
    await save(id, 'bill', { dueOn: '2027-03-12', docDate: '2027-03-10' });
    await expect(save(id, 'bill', { dueOn: '2027-03-12', docDate: '2027-03-13' })).rejects.toThrow(
      /INVALID_DATA/,
    );
  });
});
