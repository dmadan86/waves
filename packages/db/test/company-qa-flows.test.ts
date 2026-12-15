// QA 2026-11-29: real-life Company flows (people lifecycle, vendors, approvals) end to end
// as each role. The scenario matrix was in docs/qa/company-flows-2026-11-29.md (deleted; last at e5633ae3e).
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connect, seedGroup } from './helpers';

let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
// 0 owner, 1 manager, 2 employee on manager 1's team, 3 employee, 4 vendor login, 5 second owner (off by default)
const ROLES = ['admin', 'manager', 'member', 'member', 'member', 'member'];

async function as<T>(i: number, run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT actor');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: g.profileIds[i], role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
    const out = await run();
    await db.query('RESET ROLE');
    await db.query('RELEASE SAVEPOINT actor');
    return out;
  } catch (e) {
    await db.query('ROLLBACK TO SAVEPOINT actor');
    await db.query('RESET ROLE');
    throw e;
  }
}
async function scenario(fn: () => Promise<void>) {
  await db.query('BEGIN');
  try {
    await fn();
  } finally {
    await db.query('ROLLBACK');
  }
}
async function setup() {
  g = await seedGroup(db, { memberCount: 6 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme Works','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 5; i++)
    await db.query(
      'INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)',
      [g.memberIds[i], g.groupId, g.profileIds[i], ROLES[i], i === 2 ? g.memberIds[1]! : null],
    );
}
const invite = async (actor = 0, vendorId: string | null = null) => {
  if (vendorId) {
    await as(actor, () => db.query('SELECT waves_company_vendor_invite($1)', [vendorId]));
    return (
      await db.query('SELECT id FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL', [
        vendorId,
      ])
    ).rows[0].id as string;
  }
  const id = randomUUID();
  await as(actor, () =>
    db.query(
      "INSERT INTO invites(id,group_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",
      [id, g.groupId, randomUUID()],
    ),
  );
  return id;
};
// The whole scenario runs in one transaction (one now()); push a removal into the past so an
// invite minted "later" is later, as it is in real life.
const backdate = (member: string) =>
  db.query(
    "UPDATE group_members SET left_at=left_at-interval '1 hour', removed_at=removed_at-interval '1 hour' WHERE id=$1",
    [member],
  );
const join = async (inviteId: string, i: number) =>
  (await db.query('SELECT waves_join_via_invite($1,$2) AS r', [inviteId, g.profileIds[i]])).rows[0]
    .r;
const entry = (actor: number, member: string, kind: string, data: object, id = randomUUID()) =>
  as(actor, () =>
    db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      member,
      kind,
      JSON.stringify(data),
    ]),
  ).then(() => id);
const row = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];

beforeAll(async () => {
  db = await connect();
});
beforeEach(setup);
afterAll(async () => {
  if (db) await db.end();
});

describe('S1 people lifecycle', () => {
  it('removed employee re-joins through a fresh invite onto the same row with history intact', () =>
    scenario(async () => {
      const e = await entry(3, g.memberIds[3]!, 'expense', {
        amount: '450',
        occurredOn: '2026-11-01',
      });
      await as(0, () => db.query('SELECT waves_remove_member($1)', [g.memberIds[3]!]));
      // Gone at once: no other member rows, no company entry writes.
      const seen = await as(3, () =>
        db.query('SELECT id FROM group_members WHERE group_id=$1', [g.groupId]),
      );
      expect(seen.rows.map((r) => r.id)).not.toContain(g.memberIds[0]!);
      await expect(
        entry(3, g.memberIds[3]!, 'expense', { amount: '10', occurredOn: '2026-11-02' }),
      ).rejects.toThrow();
      await backdate(g.memberIds[3]!);
      const r = await join(await invite(0), 3);
      expect(r).toMatchObject({ ok: true, member_id: g.memberIds[3]! });
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND profile_id=$2',
            [g.groupId, g.profileIds[3]],
          )
        ).n,
      ).toBe(1);
      const mine = await as(3, () => db.query('SELECT id FROM company_entries WHERE id=$1', [e]));
      expect(mine.rows).toHaveLength(1);
    }));

  it('the last owner cannot simply leave the company', () =>
    scenario(async () => {
      const left = await as(0, () =>
        db.query('UPDATE group_members SET left_at=now() WHERE id=$1', [g.memberIds[0]!]),
      )
        .then((r) => r.rowCount)
        .catch((e: Error) => e.message);
      const live = await row(
        "SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND role='admin' AND left_at IS NULL AND removed_at IS NULL",
        [g.groupId],
      );
      expect({ left, live: live.n }).toMatchObject({ live: 1 });
    }));

  it('a co-owner may leave while another owner stays', () =>
    scenario(async () => {
      await db.query(
        "INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')",
        [g.memberIds[5]!, g.groupId, g.profileIds[5]],
      );
      await as(5, () =>
        db.query('UPDATE group_members SET left_at=now() WHERE id=$1', [g.memberIds[5]!]),
      );
      expect(
        (
          await row('SELECT left_at IS NOT NULL AS gone FROM group_members WHERE id=$1', [
            g.memberIds[5]!,
          ])
        ).gone,
      ).toBe(true);
    }));

  it('a removed manager cannot approve a claim from their old team', () =>
    scenario(async () => {
      await as(0, () => db.query('SELECT waves_company_settings_set($1,NULL,true)', [g.groupId]));
      const e = await entry(2, g.memberIds[2]!, 'expense', {
        amount: '300',
        occurredOn: '2026-11-03',
      });
      await as(0, () =>
        db.query('SELECT waves_company_member_assign($1,NULL,NULL)', [g.memberIds[2]!]),
      );
      await as(0, () => db.query('SELECT waves_remove_member($1)', [g.memberIds[1]!]));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      await expect(
        as(1, () =>
          db.query("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [e, v]),
        ),
      ).rejects.toThrow();
    }));
});

describe('S4 approvals', () => {
  it('double approve with the same version: the second is refused, status stays approved once', () =>
    scenario(async () => {
      await as(0, () => db.query('SELECT waves_company_settings_set($1,NULL,true)', [g.groupId]));
      const e = await entry(2, g.memberIds[2]!, 'expense', {
        amount: '300',
        occurredOn: '2026-11-03',
      });
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      await as(1, () =>
        db.query("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [e, v]),
      );
      await expect(
        as(0, () =>
          db.query("SELECT waves_company_entry_transition($1,'rejected','no',$2)", [e, v]),
        ),
      ).rejects.toThrow();
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [e])).status).toBe(
        'approved',
      );
    }));

  it('reject with a note, employee edits and it goes back for review', () =>
    scenario(async () => {
      await as(0, () => db.query('SELECT waves_company_settings_set($1,NULL,true)', [g.groupId]));
      const e = await entry(3, g.memberIds[3]!, 'expense', {
        amount: '300',
        occurredOn: '2026-11-03',
      });
      let v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      await as(0, () =>
        db.query("SELECT waves_company_entry_transition($1,'rejected','Need bill',$2)", [e, v]),
      );
      await as(3, () =>
        db.query('SELECT waves_company_entry_update($1,$2)', [
          e,
          JSON.stringify({ amount: '280' }),
        ]),
      );
      const after = await row('SELECT status,amount,version FROM company_entries WHERE id=$1', [e]);
      expect(after).toMatchObject({ status: 'submitted', amount: '280' });
      v = after.version;
      await as(0, () =>
        db.query("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [e, v]),
      );
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [e])).status).toBe(
        'approved',
      );
    }));

  it('an employee cannot approve their own claim nor a colleague’s', () =>
    scenario(async () => {
      await as(0, () => db.query('SELECT waves_company_settings_set($1,NULL,true)', [g.groupId]));
      const e = await entry(2, g.memberIds[2]!, 'expense', {
        amount: '300',
        occurredOn: '2026-11-03',
      });
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      for (const who of [2, 3])
        await expect(
          as(who, () =>
            db.query("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [e, v]),
          ),
        ).rejects.toThrow();
    }));
});

describe('S2 vendors', () => {
  const addVendor = async (name = 'Ravi Steel') => {
    const vendor = randomUUID();
    await as(0, () =>
      db.query('SELECT waves_company_vendor_set($1,$2,$3)', [
        g.groupId,
        vendor,
        JSON.stringify({ name }),
      ]),
    );
    return vendor;
  };
  const vendorJoins = async (vendor: string) => {
    // profile 4 is not a member yet in this flow: drop the seeded employee row first
    await db.query('DELETE FROM group_members WHERE id=$1', [g.memberIds[4]!]);
    const r = await join(await invite(0, vendor), 4);
    expect(r).toMatchObject({ ok: true });
    return r.member_id as string;
  };

  it('vendor joins, raises a bill, owner approves, partial then full payment; vendor sees only own', () =>
    scenario(async () => {
      const v = await addVendor();
      const other = await addVendor('Other Supplier');
      await vendorJoins(v);
      const bill = randomUUID();
      await as(4, () =>
        db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          bill,
          v,
          'bill',
          JSON.stringify({ amount: '10000', occurredOn: '2026-11-01' }),
        ]),
      );
      await as(0, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [bill]),
      );
      for (const [amt, day] of [
        ['4000', '2026-11-05'],
        ['6000', '2026-11-10'],
      ])
        await as(0, () =>
          db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            g.groupId,
            randomUUID(),
            v,
            'payment',
            JSON.stringify({ amount: amt, occurredOn: day }),
          ]),
        );
      const seen = await as(4, () =>
        db.query('SELECT id FROM company_vendors WHERE group_id=$1', [g.groupId]),
      );
      expect(seen.rows.map((r) => r.id)).toEqual([v]);
      expect(seen.rows.map((r) => r.id)).not.toContain(other);
      const protectedEntry = await entry(3, g.memberIds[3]!, 'expense', {
        amount: '450',
        occurredOn: '2026-11-01',
      });
      expect(
        (await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [protectedEntry])).n,
      ).toBe(1);
      const people = await as(4, () =>
        db.query('SELECT id FROM company_entries WHERE group_id=$1', [g.groupId]),
      );
      expect(people.rows).toHaveLength(0);
      const bal = await row(
        "SELECT sum(CASE WHEN kind='bill' AND status='approved' THEN amount WHEN kind IN ('payment','advance') AND status='approved' THEN -amount ELSE 0 END)::text n FROM company_vendor_entries WHERE vendor_id=$1 AND deleted_at IS NULL",
        [v],
      );
      expect(bal.n).toBe('0');
    }));

  it('a vendor login removed from the people list can be invited back', () =>
    scenario(async () => {
      const v = await addVendor();
      const m = await vendorJoins(v);
      await as(0, () =>
        db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          randomUUID(),
          v,
          'advance',
          JSON.stringify({ amount: '100', occurredOn: '2026-11-03' }),
        ]),
      );
      expect(
        (await row('SELECT count(*)::int n FROM company_vendor_entries WHERE vendor_id=$1', [v])).n,
      ).toBeGreaterThan(0);
      await as(0, () => db.query('SELECT waves_remove_member($1)', [m]));
      const seen = await as(4, () =>
        db.query('SELECT id FROM company_vendor_entries WHERE vendor_id=$1', [v]),
      );
      expect(seen.rows).toHaveLength(0);
      // Owner re-invites the same vendor: must not be stuck on VENDOR_ALREADY_LINKED.
      await as(0, () => db.query('SELECT waves_company_vendor_invite($1)', [v]));
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL',
            [v],
          )
        ).n,
      ).toBeGreaterThan(0);
    }));

  it('a vendor who leaves by themselves can be invited back', () =>
    scenario(async () => {
      const v = await addVendor();
      const m = await vendorJoins(v);
      await as(4, () => db.query('UPDATE group_members SET left_at=now() WHERE id=$1', [m]));
      await as(0, () => db.query('SELECT waves_company_vendor_invite($1)', [v]));
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL',
            [v],
          )
        ).n,
      ).toBeGreaterThan(0);
    }));

  it('a removed vendor (deleted) who is re-added and re-invited links to the new vendor row', () =>
    scenario(async () => {
      const v = await addVendor();
      const m = await vendorJoins(v);
      await as(0, () => db.query('SELECT waves_company_vendor_remove($1)', [v]));
      await backdate(m);
      const v2 = await addVendor('Ravi Steel');
      const r = await join(await invite(0, v2), 4);
      expect(r).toMatchObject({ ok: true });
      expect((await row('SELECT member_id FROM company_vendors WHERE id=$1', [v2])).member_id).toBe(
        r.member_id,
      );
      expect(
        (await row('SELECT role::text FROM group_members WHERE id=$1', [r.member_id])).role,
      ).toBe('vendor');
    }));

  it('an owner cannot turn a linked vendor login into staff by a role change', () =>
    scenario(async () => {
      const v = await addVendor();
      const m = await vendorJoins(v);
      const out = await as(0, () => db.query("SELECT waves_set_member_role($1,'admin')", [m]))
        .then(() => 'changed')
        .catch((e: Error) => e.message);
      expect(out).not.toBe('changed');
    }));
});

describe('S3 clients and sales', () => {
  it('client -> estimate -> invoice -> part and full payment; overpay refused; staff cannot see it', () =>
    scenario(async () => {
      const client = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_client_set($1,$2,$3)', [
          g.groupId,
          client,
          JSON.stringify({ name: 'Lakshmi Traders' }),
        ]),
      );
      const est = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_doc_save($1,$2,$3)', [
          g.groupId,
          est,
          JSON.stringify({
            docType: 'estimate',
            customerName: 'Lakshmi Traders',
            docDate: '2026-11-10',
            clientId: client,
            items: [{ description: 'Wiring', qtyMilli: '1000', rateMinor: '1000000' }],
          }),
        ]),
      );
      await as(0, () => db.query("SELECT waves_company_doc_status($1,'sent')", [est]));
      const bill = randomUUID();
      await as(0, () => db.query('SELECT waves_company_doc_convert($1,$2)', [est, bill]));
      const pay = (amount: string) =>
        as(0, () =>
          db.query("SELECT waves_company_doc_payment($1,$2,$3,'2026-11-20')", [
            bill,
            randomUUID(),
            amount,
          ]),
        );
      await pay('400000');
      expect(
        await row('SELECT status,paid_minor FROM company_documents WHERE id=$1', [bill]),
      ).toMatchObject({
        status: 'part_paid',
        paid_minor: '400000',
      });
      await expect(pay('700000')).rejects.toThrow(/OVERPAID/);
      await pay('600000');
      expect((await row('SELECT status FROM company_documents WHERE id=$1', [bill])).status).toBe(
        'paid',
      );
      expect((await row('SELECT status FROM company_documents WHERE id=$1', [est])).status).toBe(
        'accepted',
      );
      for (const who of [2, 3, 4]) {
        const seen = await as(who, () =>
          db.query('SELECT id FROM company_documents WHERE group_id=$1', [g.groupId]),
        );
        expect(seen.rows).toHaveLength(0);
      }
    }));
});
