/**
 * A vendor withdrawing their own bill (voiding it while pending), including the race where the
 * owner reviews it first. Members: 0 owner, 1 vendor login.
 */
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup } from './helpers';

let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const vendorId = randomUUID();
const today = new Date().toISOString().slice(0, 10);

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
async function isolated(run: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await run();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function denied(i: number, run: () => Promise<unknown>): Promise<string> {
  await db.query('SAVEPOINT expected');
  try {
    return await expectDenied(as(i, run));
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected');
  }
}
const bill = () =>
  as(1, async () => {
    const id = randomUUID();
    await db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      vendorId,
      'bill',
      JSON.stringify({ amount: '50000', occurredOn: today }),
    ]);
    return id;
  });
const withdraw = (id: string) =>
  db.query("SELECT waves_company_vendor_entry_void($1,'sent twice')", [id]);
const review = (id: string, to: string, note: string | null) =>
  as(0, () => db.query('SELECT waves_company_vendor_entry_review($1,$2,$3,1)', [id, to, note]));

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 2 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]!],
  );
  const roles = ['admin', 'vendor'];
  for (let i = 0; i < 2; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      g.memberIds[i],
      g.groupId,
      g.profileIds[i]!,
      roles[i],
    ]);
  await db.query(
    'INSERT INTO company_vendors(id,group_id,name,added_by,member_id) VALUES($1,$2,$3,$4,$5)',
    [vendorId, g.groupId, 'Sri Steels', g.memberIds[0], g.memberIds[1]],
  );
});
afterAll(async () => {
  if (db) {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  }
});

describe('vendor withdraws their own bill', () => {
  it('a pending bill: withdrawn, and a replay is a no-op', () =>
    isolated(async () => {
      const id = await bill();
      await as(1, () => withdraw(id));
      await as(1, () => withdraw(id));
      const row = (
        await db.query('SELECT deleted_at FROM company_vendor_entries WHERE id=$1', [id])
      ).rows[0];
      expect(row.deleted_at).not.toBeNull();
    }));

  it('after the owner confirmed or declined it: BILL_ALREADY_REVIEWED, not NOT_ALLOWED', () =>
    isolated(async () => {
      const confirmed = await bill();
      await review(confirmed, 'approved', null);
      expect(await denied(1, () => withdraw(confirmed))).toMatch(/^BILL_ALREADY_REVIEWED/);
      const declined = await bill();
      await review(declined, 'rejected', 'wrong rate');
      expect(await denied(1, () => withdraw(declined))).toMatch(/^BILL_ALREADY_REVIEWED/);
      // Still in the ledger.
      const live = await db.query(
        'SELECT count(*)::int n FROM company_vendor_entries WHERE id = ANY($1) AND deleted_at IS NULL',
        [[confirmed, declined]],
      );
      expect(live.rows[0].n).toBe(2);
    }));

  it("another person's line stays NOT_ALLOWED", () =>
    isolated(async () => {
      const own = await bill();
      await review(own, 'approved', null);
      const pay = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          pay,
          vendorId,
          'payment',
          JSON.stringify({ amount: '100', occurredOn: today }),
        ]),
      );
      expect(await denied(1, () => withdraw(pay))).toMatch(/^NOT_ALLOWED/);
    }));
});
