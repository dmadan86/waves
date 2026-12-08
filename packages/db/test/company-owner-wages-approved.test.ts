/**
 * Wages an owner records are approved at once, like the advances and reimbursements they give out
 * (20270307000100). Only an owner can record wages, so with approvals on the record sat as
 * "Awaiting approval" for the same owner to approve, and the statement's wages total left it out.
 * An employee's own claim is still held for review.
 *
 * Members: 0 owner, 1 employee.
 */
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, seedGroup, setCompanyEntryBackDays } from './helpers';

const today = new Date().toISOString().slice(0, 10);
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const m = (i: number) => g.memberIds[i]!;

async function isolated(run: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await run();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function as<T>(i: number, run: () => Promise<T>): Promise<T> {
  await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ sub: g.profileIds[i]!, role: 'authenticated' }),
  ]);
  try {
    return await run();
  } finally {
    await db.query("SELECT set_config('request.jwt.claims','',true)").catch(() => undefined);
  }
}
const create = (who: number, member: number, kind: string, data: Record<string, unknown>) => {
  const id = randomUUID();
  return as(who, () =>
    db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      m(member),
      kind,
      JSON.stringify({ occurredOn: today, ...data }),
    ]),
  ).then(() => id);
};
const status = async (id: string) =>
  (await db.query('SELECT status FROM company_entries WHERE id=$1', [id])).rows[0].status;

beforeAll(async () => {
  const c = await connect();
  await setCompanyEntryBackDays(c, 92);
  await c.end();
  db = await connect();
  g = await seedGroup(db, { memberCount: 2 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by,company_approvals_enabled) VALUES($1,'Acme','company','INR','IN',$2,true)",
    [g.groupId, g.profileIds[0]!],
  );
  const roles = ['admin', 'member'];
  for (let i = 0; i < 2; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      m(i),
      g.groupId,
      g.profileIds[i]!,
      roles[i],
    ]);
});
afterAll(async () => {
  if (db) {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  }
});

describe('owner-recorded wages with approvals on', () => {
  it('are approved at once', () =>
    isolated(async () => {
      const id = await create(0, 1, 'wages', { amount: '800000', calcMode: 'typed' });
      expect(await status(id)).toBe('approved');
    }));

  it('stay approved when the owner edits them', () =>
    isolated(async () => {
      const id = await create(0, 1, 'wages', { amount: '800000', calcMode: 'typed' });
      await as(0, () =>
        db.query('SELECT waves_company_entry_update($1,$2)', [
          id,
          JSON.stringify({ amount: '810000' }),
        ]),
      );
      expect(await status(id)).toBe('approved');
    }));

  it("an employee's own claim is still held for review", () =>
    isolated(async () => {
      const id = await create(1, 1, 'expense', { amount: '1200', category: 'food' });
      expect(await status(id)).toBe('submitted');
    }));
});
