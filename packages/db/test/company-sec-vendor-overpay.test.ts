import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, connect, expectDenied, seedGroup } from './helpers';

// 0 owner.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
let vendor: string;
const today = () => new Date().toISOString().slice(0, 10);
const as = <T>(run: () => Promise<T>) =>
  asRole(db, 'authenticated', { sub: g.profileIds[0], role: 'authenticated' }, run);
const line = (kind: string, amount: string) =>
  db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5::jsonb)', [
    g.groupId,
    randomUUID(),
    vendor,
    kind,
    JSON.stringify({ amount, occurredOn: today() }),
  ]);

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 1 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  await db.query(
    "INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')",
    [g.memberIds[0], g.groupId, g.profileIds[0]],
  );
});
afterAll(async () => {
  if (!db) return;
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  await db.end();
});

const denied = async (p: () => Promise<unknown>) => {
  await db.query('SAVEPOINT d');
  try {
    return await expectDenied(p());
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT d');
  }
};

describe('vendor payments', () => {
  it('a payment above what is owed is refused; an advance is the way to pay ahead', () =>
    as(async () => {
      const r = await db.query('SELECT waves_company_vendor_set($1,$2,\'{"name":"Ravi"}\') AS id', [
        g.groupId,
        randomUUID(),
      ]);
      vendor = r.rows[0].id;
      expect(await denied(() => line('payment', '100'))).toMatch(/OVERPAYMENT/);
      await line('bill', '500');
      await line('payment', '500');
      expect(await denied(() => line('payment', '1'))).toMatch(/OVERPAYMENT/);
      await line('advance', '300');
    }));
});
