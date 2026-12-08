/**
 * Vendor flow: who is told about each vendor event, the due / overdue reminder job,
 * bill details and edits, "Not received", "Reply" and "Remind".
 *
 * Members: 0 owner, 1 manager (added the vendor), 2 second owner, 3 other manager,
 * 4 vendor login (Sri Steels), 5 employee. Every case runs in a rolled-back transaction as the
 * acting profile and asserts the exact set of recipients.
 */
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup } from './helpers';

const today = new Date().toISOString().slice(0, 10);
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
let vendorId: string;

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

/** Run a statement that must fail without aborting the surrounding transaction. */
async function denied(i: number, run: () => Promise<unknown>): Promise<string> {
  await db.query('SAVEPOINT expected');
  try {
    return await expectDenied(as(i, run));
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected');
  }
}

async function heard(kindLike = 'company\\_%'): Promise<Record<string, number[]>> {
  const { rows } = await db.query(
    `SELECT n.kind, n.profile_id FROM notifications n
      WHERE n.group_id=$1 AND n.kind LIKE $2 ORDER BY n.kind, n.created_at`,
    [g.groupId, kindLike],
  );
  const out: Record<string, number[]> = {};
  for (const r of rows) (out[r.kind as string] ??= []).push(g.profileIds.indexOf(r.profile_id));
  for (const k of Object.keys(out)) out[k]!.sort();
  return out;
}
const clear = () => db.query('DELETE FROM notifications WHERE group_id=$1', [g.groupId]);
const m = (i: number) => g.memberIds[i]!;

const create = (i: number, kind: string, data: Record<string, unknown>, id = randomUUID()) =>
  as(i, () =>
    db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
      g.groupId,
      id,
      vendorId,
      kind,
      JSON.stringify({ amount: '100000', occurredOn: today, ...data }),
    ]),
  ).then(() => id);

const call = (i: number, fn: string, ...args: unknown[]) =>
  as(i, () =>
    db.query(`SELECT ${fn}(${args.map((_, n) => `$${n + 1}`).join(',')})`, args as unknown[]),
  );

/** A confirmed bill (owner records it: counts at once). */
const confirmedBill = (data: Record<string, unknown> = {}) => create(0, 'bill', data);
const entry = async (id: string) =>
  (await db.query('SELECT * FROM company_vendor_entries WHERE id=$1', [id])).rows[0];

beforeAll(async () => {
  db = await connect();
  g = await seedGroup(db, { memberCount: 6 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]!],
  );
  const roles = ['admin', 'manager', 'admin', 'manager', 'vendor', 'member'];
  for (let i = 0; i < 6; i++)
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      m(i),
      g.groupId,
      g.profileIds[i]!,
      roles[i],
    ]);
  vendorId = randomUUID();
  await db.query(
    'INSERT INTO company_vendors(id,group_id,name,added_by,member_id) VALUES($1,$2,$3,$4,$5)',
    [vendorId, g.groupId, 'Sri Steels', m(1), m(4)],
  );
});

afterAll(async () => {
  if (db) {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  }
});

describe('vendor events: who hears', () => {
  it('a new pending bill: owners and the adding manager, not the vendor, other manager or employee', () =>
    isolated(async () => {
      await create(4, 'bill', {});
      expect(await heard()).toEqual({ company_vendor_bill_submitted: [0, 1, 2] });
    }));

  it('a bill the company records itself is not announced', () =>
    isolated(async () => {
      await confirmedBill();
      expect(await heard()).toEqual({});
    }));

  it('confirmed and rejected go to the vendor only; the note rides along', () =>
    isolated(async () => {
      const a = await create(4, 'bill', {});
      const b = await create(4, 'bill', {});
      await clear();
      await call(0, 'waves_company_vendor_entry_review', a, 'approved', null, 1);
      await call(1, 'waves_company_vendor_entry_review', b, 'rejected', 'rate is 380', 1);
      expect(await heard()).toEqual({
        company_vendor_bill_confirmed: [4],
        company_vendor_bill_rejected: [4],
      });
      const { rows } = await db.query(
        "SELECT payload, deep_link FROM notifications WHERE kind='company_vendor_bill_rejected' AND group_id=$1",
        [g.groupId],
      );
      expect(rows[0].payload.note).toBe('rate is 380');
      expect(rows[0].deep_link).toBe(`waves://group/${g.groupId}/company-vendor-line?entryId=${b}`);
    }));

  it('payment received: the payer hears (an owner, or the manager whose pool paid)', () =>
    isolated(async () => {
      const bill = await confirmedBill();
      const byOwner = await create(0, 'payment', { amount: '1000' });
      const byManager = await create(1, 'payment', { amount: '1000' });
      expect(bill).toBeTruthy();
      await clear();
      await call(4, 'waves_company_vendor_entry_received', byOwner, true);
      await call(4, 'waves_company_vendor_entry_received', byManager, true);
      expect(await heard('company\\_vendor\\_payment\\_received')).toEqual({
        company_vendor_payment_received: [0, 1],
      });
    }));

  it('a voided payment tells the vendor, once', () =>
    isolated(async () => {
      await confirmedBill();
      const pay = await create(0, 'payment', { amount: '1000' });
      await clear();
      await call(0, 'waves_company_vendor_entry_void', pay, 'wrong amount');
      expect(await heard()).toEqual({ company_vendor_payment_voided: [4] });
    }));

  it('a vendor withdrawing their own pending bill tells nobody', () =>
    isolated(async () => {
      const a = await create(4, 'bill', {});
      await clear();
      await call(4, 'waves_company_vendor_entry_void', a, null);
      expect(await heard()).toEqual({});
    }));

  it('"Not received": owners, the adding manager and the payer; the vendor is the actor', () =>
    isolated(async () => {
      await confirmedBill();
      await denied(3, () => create(3, 'payment', { amount: '1000' })); // manager 3 does not own this vendor
      const mine = await create(1, 'payment', { amount: '1000' });
      await clear();
      await call(4, 'waves_company_vendor_entry_dispute', mine, 'cash never came');
      expect(await heard()).toEqual({ company_vendor_payment_disputed: [0, 1, 2] });
      const e = await entry(mine);
      expect(e.disputed_at).not.toBeNull();
      expect(e.dispute_note).toBe('cash never came');
      expect(e.received_at).toBeNull();
    }));

  it('"Not received" is once; "received" afterwards clears it', () =>
    isolated(async () => {
      await confirmedBill();
      const pay = await create(0, 'payment', { amount: '1000' });
      await call(4, 'waves_company_vendor_entry_dispute', pay, 'no');
      await clear();
      await call(4, 'waves_company_vendor_entry_dispute', pay, 'still no');
      expect(await heard()).toEqual({});
      expect((await entry(pay)).dispute_note).toBe('no');
      await call(4, 'waves_company_vendor_entry_received', pay, true);
      expect((await entry(pay)).disputed_at).toBeNull();
      expect(await heard()).toEqual({ company_vendor_payment_received: [0] });
    }));

  it('"Not received" needs a note, a vendor, and a recorded payment', () =>
    isolated(async () => {
      const bill = await confirmedBill();
      const pay = await create(0, 'payment', { amount: '1000' });
      await denied(4, () => db.query("SELECT waves_company_vendor_entry_dispute($1,'  ')", [pay]));
      await denied(0, () => db.query("SELECT waves_company_vendor_entry_dispute($1,'x')", [pay]));
      await denied(4, () => db.query("SELECT waves_company_vendor_entry_dispute($1,'x')", [bill]));
    }));

  it('"Reply" on a rejected bill: owners, the adding manager and the reviewer; once', () =>
    isolated(async () => {
      const b = await create(4, 'bill', {});
      await call(2, 'waves_company_vendor_entry_review', b, 'rejected', 'no po', 1);
      await clear();
      await call(4, 'waves_company_vendor_entry_reply', b, 'po attached, please recheck');
      expect(await heard()).toEqual({ company_vendor_bill_reply: [0, 1, 2] });
      await clear();
      await call(4, 'waves_company_vendor_entry_reply', b, 'second try');
      expect(await heard()).toEqual({});
      expect((await entry(b)).reply_note).toBe('po attached, please recheck');
    }));

  it('rejecting a bill needs a reason; confirming does not', () =>
    isolated(async () => {
      const b = await create(4, 'bill', {});
      for (const note of [null, '', '   '])
        expect(
          await denied(0, () =>
            db.query('SELECT waves_company_vendor_entry_review($1,$2,$3,$4)', [
              b,
              'rejected',
              note,
              1,
            ]),
          ),
        ).toMatch(/^REJECT_REASON_REQUIRED/);
      expect((await entry(b)).status).toBe('pending');
      await call(0, 'waves_company_vendor_entry_review', b, 'approved', null, 1);
      expect((await entry(b)).status).toBe('approved');
    }));

  it('after the vendor replies, the company can confirm a rejected bill (and the vendor hears)', () =>
    isolated(async () => {
      const b = await create(4, 'bill', {});
      await call(0, 'waves_company_vendor_entry_review', b, 'rejected', 'no po', 1);
      // Not before a reply: a plain rejected bill stays rejected.
      await denied(0, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'approved',NULL,2)", [b]),
      );
      await call(4, 'waves_company_vendor_entry_reply', b, 'po attached');
      const v = (await entry(b)).version as number;
      await clear();
      // The vendor never reviews; a manager who did not add the vendor cannot either.
      await denied(4, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'approved',NULL,$2)", [b, v]),
      );
      await denied(3, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'approved',NULL,$2)", [b, v]),
      );
      await call(0, 'waves_company_vendor_entry_review', b, 'approved', null, v);
      const row = await entry(b);
      expect(row.status).toBe('approved');
      expect(row.reply_note).toBe('po attached');
      expect(await heard()).toEqual({ company_vendor_bill_confirmed: [4] });
      // A replay is a no-op, and it cannot go back to rejected.
      await call(0, 'waves_company_vendor_entry_review', b, 'approved', null, v);
      await denied(0, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'rejected','again',$2)", [b, v + 1]),
      );
    }));

  it('"Reply" only on your own rejected bill', () =>
    isolated(async () => {
      const pending = await create(4, 'bill', {});
      await denied(4, () =>
        db.query("SELECT waves_company_vendor_entry_reply($1,'hi')", [pending]),
      );
      await call(0, 'waves_company_vendor_entry_review', pending, 'rejected', 'wrong rate', 1);
      await denied(0, () =>
        db.query("SELECT waves_company_vendor_entry_reply($1,'hi')", [pending]),
      );
    }));

  it('orders: accepted, rejected and delivered reach the order creator, never the vendor', () =>
    isolated(async () => {
      const mk = async (no: number) => {
        const id = randomUUID();
        await db.query(
          `INSERT INTO company_vendor_orders(id,group_id,vendor_id,order_no,created_by) VALUES($1,$2,$3,$4,$5)`,
          [id, g.groupId, vendorId, no, m(1)],
        );
        return id;
      };
      const a = await mk(1);
      const b = await mk(2);
      await clear();
      await call(4, 'waves_company_vendor_order_status', a, 'accepted');
      await call(4, 'waves_company_vendor_order_status', a, 'delivered');
      await call(4, 'waves_company_vendor_order_status', b, 'rejected');
      expect(await heard()).toEqual({
        company_vendor_order_accepted: [1],
        company_vendor_order_delivered: [1],
        company_vendor_order_rejected: [1],
      });
      // The company cancelling is not announced to anyone.
      await clear();
      const c = await mk(3);
      await clear();
      await call(1, 'waves_company_vendor_order_status', c, 'cancelled');
      expect(await heard()).toEqual({});
    }));

  it('a removed vendor login is never notified; a departed manager is skipped', () =>
    isolated(async () => {
      await as(0, () =>
        db.query('UPDATE group_members SET left_at=now(),removed_at=now() WHERE id=$1', [m(1)]),
      );
      await create(4, 'bill', {});
      expect(await heard()).toEqual({ company_vendor_bill_submitted: [0, 2] });
      await clear();
      await as(0, () =>
        db.query('UPDATE group_members SET left_at=now(),removed_at=now() WHERE id=$1', [m(4)]),
      );
      await confirmedBill();
      await create(0, 'advance', { amount: '500' });
      expect(await heard()).toEqual({});
    }));

  it('a manager demoted to crew no longer hears about the vendor', () =>
    isolated(async () => {
      await as(0, () => db.query("UPDATE group_members SET role='member' WHERE id=$1", [m(1)]));
      await create(4, 'bill', {});
      expect(await heard()).toEqual({ company_vendor_bill_submitted: [0, 2] });
    }));

  it('dispute and receipt ping-pong notifies once each, not every time', () =>
    isolated(async () => {
      await confirmedBill();
      const pay = await create(0, 'payment', { amount: '1000' });
      await clear();
      for (let i = 0; i < 3; i++) {
        await call(4, 'waves_company_vendor_entry_dispute', pay, 'no');
        await call(4, 'waves_company_vendor_entry_received', pay, true);
        await call(4, 'waves_company_vendor_entry_received', pay, false);
      }
      const h = await heard();
      expect(h.company_vendor_payment_disputed).toEqual([0, 1, 2]);
      expect(h.company_vendor_payment_received).toEqual([0]);
    }));

  it('companyUpdates=false suppresses the new kinds too', () =>
    isolated(async () => {
      await db.query('DELETE FROM push_tokens WHERE profile_id=$1', [g.profileIds[0]]);
      await db.query(
        "INSERT INTO push_tokens(profile_id,expo_push_token,platform) VALUES($1,$2,'android')",
        [g.profileIds[0], `ExponentPushToken[${randomUUID()}]`],
      );
      await db.query('UPDATE profiles SET notification_prefs=$2::jsonb WHERE id=$1', [
        g.profileIds[0],
        JSON.stringify({ companyUpdates: false }),
      ]);
      await create(4, 'bill', {});
      await db.query('SELECT id FROM waves_claim_push_notifications(500)');
      const { rows } = await db.query(
        `SELECT push_status::text s FROM notifications WHERE profile_id=$1 AND kind='company_vendor_bill_submitted'`,
        [g.profileIds[0]],
      );
      expect(rows[0].s).toBe('suppressed');
    }));

  it('every new kind maps to the companyUpdates switch', async () => {
    const kinds = [
      'company_vendor_bill_submitted',
      'company_vendor_bill_confirmed',
      'company_vendor_bill_rejected',
      'company_vendor_bill_reply',
      'company_vendor_bill_remind',
      'company_vendor_payment_received',
      'company_vendor_payment_voided',
      'company_vendor_payment_disputed',
      'company_vendor_order_accepted',
      'company_vendor_order_rejected',
      'company_vendor_order_delivered',
      'company_vendor_bill_due',
      'company_vendor_bill_overdue',
      'company_vendor_bills_summary',
    ];
    const { rows } = await db.query(
      'SELECT k, waves_pref_key_for_kind(k) p FROM unnest($1::text[]) k',
      [kinds],
    );
    for (const r of rows) expect(r.p).toBe('companyUpdates');
  });

  it('privileges: signed-in users may use the vendor RPCs, nobody but the service may run the job', async () => {
    const can = async (role: string, sig: string) =>
      (await db.query('SELECT has_function_privilege($1,$2,$3) ok', [role, sig, 'EXECUTE'])).rows[0]
        .ok;
    for (const sig of [
      'waves_company_vendor_entry_update(uuid,jsonb,integer)',
      'waves_company_vendor_entry_dispute(uuid,text)',
      'waves_company_vendor_entry_reply(uuid,text)',
      'waves_company_vendor_entry_remind(uuid)',
    ]) {
      expect(await can('authenticated', sig)).toBe(true);
      expect(await can('anon', sig)).toBe(false);
    }
    for (const sig of [
      'waves_company_daily_reminders(timestamptz)',
      'waves_company_vendor_open_bills(uuid)',
    ])
      for (const role of ['authenticated', 'anon']) expect(await can(role, sig)).toBe(false);
  });
});

describe('Remind', () => {
  it('notifies owners and the adding manager, not the vendor', () =>
    isolated(async () => {
      const bill = await confirmedBill();
      await clear();
      await call(4, 'waves_company_vendor_entry_remind', bill);
      expect(await heard()).toEqual({ company_vendor_bill_remind: [0, 1, 2] });
      expect((await entry(bill)).last_reminded_at).not.toBeNull();
    }));

  it('once per bill per 24 hours (a second tap is a quiet no-op), again after a day', () =>
    isolated(async () => {
      const bill = await confirmedBill();
      await call(4, 'waves_company_vendor_entry_remind', bill);
      await clear();
      await call(4, 'waves_company_vendor_entry_remind', bill);
      expect(await heard()).toEqual({});
      await db.query(
        "UPDATE company_vendor_entries SET last_reminded_at=now()-interval '25 hours' WHERE id=$1",
        [bill],
      );
      await clear();
      await call(4, 'waves_company_vendor_entry_remind', bill);
      expect(await heard()).toEqual({ company_vendor_bill_remind: [0, 1, 2] });
    }));

  it('at most 3 different bills per vendor per day', () =>
    isolated(async () => {
      const ids: string[] = [];
      for (let i = 0; i < 5; i++) ids.push(await confirmedBill({ occurredOn: today }));
      await clear();
      for (const id of ids) await call(4, 'waves_company_vendor_entry_remind', id);
      expect((await heard()).company_vendor_bill_remind).toHaveLength(9); // 3 bills x 3 people
    }));

  it('a bill that payments already cover cannot be reminded about', () =>
    isolated(async () => {
      const bill = await confirmedBill({ amount: '1000' });
      await create(0, 'payment', { amount: '1000' });
      await clear();
      await call(4, 'waves_company_vendor_entry_remind', bill);
      expect(await heard()).toEqual({});
    }));

  it('only the vendor, only a confirmed bill', () =>
    isolated(async () => {
      const bill = await confirmedBill();
      const pending = await create(4, 'bill', {});
      await denied(0, () => db.query('SELECT waves_company_vendor_entry_remind($1)', [bill]));
      await denied(4, () => db.query('SELECT waves_company_vendor_entry_remind($1)', [pending]));
    }));

  it("a vendor cannot remind about another vendor's bill", () =>
    isolated(async () => {
      const other = randomUUID();
      await db.query('INSERT INTO company_vendors(id,group_id,name,added_by) VALUES($1,$2,$3,$4)', [
        other,
        g.groupId,
        'Other Co',
        m(0),
      ]);
      const id = randomUUID();
      await as(0, () =>
        db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          id,
          other,
          'bill',
          JSON.stringify({ amount: '100', occurredOn: today }),
        ]),
      );
      await denied(4, () => db.query('SELECT waves_company_vendor_entry_remind($1)', [id]));
    }));
});

describe('bill details and edits', () => {
  it('stores invoice number and trims it; refuses over 40 characters and details on a payment', () =>
    isolated(async () => {
      const id = await create(4, 'bill', { invoiceNo: '  INV-77  ' });
      expect((await entry(id)).invoice_no).toBe('INV-77');
      await denied(4, () => create(4, 'bill', { invoiceNo: 'x'.repeat(41) }));
      await confirmedBill();
      await denied(0, () => create(0, 'payment', { amount: '10', invoiceNo: 'A' }));
    }));

  it('a site: the owner may tag one, a vendor (who cannot see sites) may not', () =>
    isolated(async () => {
      const project = randomUUID();
      await db.query('INSERT INTO company_projects(id,group_id,name) VALUES($1,$2,$3)', [
        project,
        g.groupId,
        'Tower A',
      ]);
      const ok = await create(0, 'bill', { projectId: project });
      expect((await entry(ok)).project_id).toBe(project);
      await denied(4, () => create(4, 'bill', { projectId: project }));
      await denied(0, () => create(0, 'bill', { projectId: randomUUID() }));
    }));

  it('a bill cannot fall due before its own date, on create or edit; the same day is fine', () =>
    isolated(async () => {
      const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86400000)
        .toISOString()
        .slice(0, 10);
      expect(await denied(0, () => create(0, 'bill', { dueOn: yesterday }))).toMatch(
        /^DUE_BEFORE_BILL_DATE/,
      );
      const id = await create(4, 'bill', { dueOn: today });
      const edit = (dueOn: string) =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,$3)', [
          id,
          JSON.stringify({ amount: '100000', occurredOn: today, dueOn }),
          1,
        ]);
      expect(await denied(4, () => edit(yesterday))).toMatch(/^DUE_BEFORE_BILL_DATE/);
      expect((await entry(id)).due_on).toBeTruthy();
    }));

  it('the author edits a pending bill; the version must match; the reviewer sees the new version', () =>
    isolated(async () => {
      const id = await create(4, 'bill', { invoiceNo: 'A1' });
      await call(
        4,
        'waves_company_vendor_entry_update',
        id,
        JSON.stringify({
          amount: '250000',
          occurredOn: today,
          note: 'fixed',
          invoiceNo: 'A2',
          dueOn: today,
        }),
        1,
      );
      const e = await entry(id);
      expect([e.amount, e.invoice_no, e.note, e.version]).toEqual(['250000', 'A2', 'fixed', 2]);
      expect(String(e.due_on).length).toBeGreaterThan(0);
      // A stale edit and a stale review both fail.
      await denied(4, () =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,1)', [
          id,
          JSON.stringify({ amount: '1', occurredOn: today }),
        ]),
      );
      await denied(0, () =>
        db.query("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [id]),
      );
      await call(0, 'waves_company_vendor_entry_review', id, 'approved', null, 2);
    }));

  it('editing is for the author, pending only', () =>
    isolated(async () => {
      const id = await create(4, 'bill', {});
      const data = JSON.stringify({ amount: '5', occurredOn: today });
      await denied(0, () =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,1)', [id, data]),
      );
      await call(0, 'waves_company_vendor_entry_review', id, 'approved', null, 1);
      await denied(4, () =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,2)', [id, data]),
      );
      const owners = await confirmedBill();
      await denied(0, () =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,1)', [owners, data]),
      );
    }));

  it('an edit announces nothing (no spam)', () =>
    isolated(async () => {
      const id = await create(4, 'bill', {});
      await clear();
      await call(
        4,
        'waves_company_vendor_entry_update',
        id,
        JSON.stringify({ amount: '5', occurredOn: today }),
        1,
      );
      expect(await heard()).toEqual({});
    }));

  it('rejects unknown keys', () =>
    isolated(async () => {
      const id = await create(4, 'bill', {});
      await denied(4, () =>
        db.query('SELECT waves_company_vendor_entry_update($1,$2,1)', [
          id,
          JSON.stringify({ amount: '5', occurredOn: today, status: 'approved' }),
        ]),
      );
    }));
});

describe('daily reminders', () => {
  // Raw inserts dated after the real clock: #2291's insert-date bound would refuse them (the reminders are what is under test).
  beforeAll(() =>
    db.query('ALTER TABLE company_vendor_entries DISABLE TRIGGER company_vendor_entry_bounds'),
  );
  afterAll(() =>
    db.query('ALTER TABLE company_vendor_entries ENABLE TRIGGER company_vendor_entry_bounds'),
  );
  // 03:30 UTC is 09:00 in Asia/Kolkata (the default company time zone).
  const day = '2027-03-10';
  const at9 = `${day}T03:30:00Z`;
  const shift = (d: string, n: number) =>
    new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  // Bills are dated well before `day`: a bill cannot fall due before its own date.
  const billDay = shift(day, -60);
  const run = async (now = at9) =>
    (await db.query('SELECT waves_company_daily_reminders($1) n', [now])).rows[0].n as number;

  it('due tomorrow and overdue 1 / 7 / 30 days: owners and the adding manager only', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, -1) });
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, -7) });
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, -30) });
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, -2) }); // not a reminder day
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 2) });
      expect(await run()).toBe(12);
      const h = await heard();
      expect(h.company_vendor_bill_due).toEqual([0, 1, 2]);
      expect(h.company_vendor_bill_overdue).toEqual([0, 0, 0, 1, 1, 1, 2, 2, 2]);
      expect(Object.keys(h).sort()).toEqual([
        'company_vendor_bill_due',
        'company_vendor_bill_overdue',
      ]);
    }));

  it('the same day again adds nothing', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await run();
      expect(await run()).toBe(3);
      expect((await heard()).company_vendor_bill_due).toEqual([0, 1, 2]);
    }));

  it("runs only in the company's 9 o'clock hour", () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      expect(await run(`${day}T08:30:00Z`)).toBe(0);
      expect(await run(`${day}T04:00:00Z`)).toBe(3); // 09:30 IST
    }));

  it('a paid bill, a bill without a due date, a pending bill and a removed vendor stay quiet', () =>
    isolated(async () => {
      const paid = await confirmedBill({
        amount: '1000',
        occurredOn: '2026-01-01', // older than the bill below, so the payment settles this one
        dueOn: shift(day, 1),
      });
      expect(paid).toBeTruthy();
      await create(0, 'payment', { amount: '1000' });
      await confirmedBill({});
      await create(4, 'bill', { occurredOn: billDay, dueOn: shift(day, 1) });
      await clear();
      expect(await run()).toBe(0);
      const other = randomUUID();
      await db.query(
        'INSERT INTO company_vendors(id,group_id,name,added_by,deleted_at) VALUES($1,$2,$3,$4,now())',
        [other, g.groupId, 'Gone', m(0)],
      );
      await db.query(
        `INSERT INTO company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,due_on,status,created_by)
         VALUES($1,$2,$3,'bill',100,$4,$5,'approved',$6)`,
        [randomUUID(), g.groupId, other, day, shift(day, 1), m(0)],
      );
      expect(await run()).toBe(0);
    }));

  it('payments cover the oldest bills first', () =>
    isolated(async () => {
      await confirmedBill({ amount: '1000', occurredOn: shift(day, -20), dueOn: shift(day, 1) }); // covered
      await confirmedBill({ amount: '1000', occurredOn: shift(day, -10), dueOn: shift(day, -1) }); // still open
      await create(0, 'advance', { amount: '1000' });
      await clear();
      await run();
      expect(Object.keys(await heard())).toEqual(['company_vendor_bill_overdue']);
    }));

  it('a partly paid bill is announced at what is still owed', () =>
    isolated(async () => {
      await confirmedBill({ amount: '10000', occurredOn: billDay, dueOn: shift(day, -1) });
      await create(0, 'advance', { amount: '9000' });
      await clear();
      await run();
      const { rows } = await db.query(
        "SELECT payload FROM notifications WHERE kind='company_vendor_bill_overdue' AND profile_id=$1",
        [g.profileIds[0]],
      );
      expect(rows[0].payload.amount).toBe('1000');
    }));

  it('one company with a broken time zone does not stop the others', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      const bad = randomUUID();
      await db.query(
        "INSERT INTO groups(id,name,type,default_currency,country_code,created_by,time_zone) VALUES($1,'Bad','company','INR','IN',$2,'Mars/Base')",
        [bad, g.profileIds[0]!],
      );
      expect(await run()).toBe(3);
    }));

  it('a suspended company is skipped', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await db.query('UPDATE groups SET suspended_at=now() WHERE id=$1', [g.groupId]);
      expect(await run()).toBe(0);
    }));

  it('the company time zone decides the hour', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await db.query("UPDATE groups SET time_zone='America/New_York' WHERE id=$1", [g.groupId]);
      expect(await run(at9)).toBe(0);
      expect(await run(`${day}T14:00:00Z`)).toBe(3); // 09:00 in New York (EST)
    }));

  it('a departed manager and a departed owner are skipped; the vendor is never told', () =>
    isolated(async () => {
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await as(0, () =>
        db.query('UPDATE group_members SET left_at=now(),removed_at=now() WHERE id IN ($1,$2)', [
          m(1),
          m(2),
        ]),
      );
      expect(await run()).toBe(1);
      expect(await heard()).toEqual({ company_vendor_bill_due: [0] });
    }));

  it('a manager hears only about the vendors they added', () =>
    isolated(async () => {
      const other = randomUUID();
      await db.query('INSERT INTO company_vendors(id,group_id,name,added_by) VALUES($1,$2,$3,$4)', [
        other,
        g.groupId,
        'Other',
        m(3),
      ]);
      await db.query(
        `INSERT INTO company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,due_on,status,created_by)
         VALUES($1,$2,$3,'bill',100,$4,$5,'approved',$6)`,
        [randomUUID(), g.groupId, other, day, shift(day, 1), m(0)],
      );
      await run();
      expect(await heard()).toEqual({ company_vendor_bill_due: [0, 2, 3] });
    }));

  it('200 overdue bills become one summary per person, not 200 pushes', () =>
    isolated(async () => {
      await db.query(
        `INSERT INTO company_vendor_entries(id,group_id,vendor_id,kind,amount,occurred_on,due_on,status,created_by)
         SELECT gen_random_uuid(),$1,$2,'bill',100,$3::date-40,$3::date-1,'approved',$4 FROM generate_series(1,200)`,
        [g.groupId, vendorId, day, m(0)],
      );
      expect(await run()).toBe(3);
      expect(await heard()).toEqual({ company_vendor_bills_summary: [0, 1, 2] });
      const { rows } = await db.query(
        "SELECT payload FROM notifications WHERE kind='company_vendor_bills_summary' AND profile_id=$1",
        [g.profileIds[0]],
      );
      expect(rows[0].payload.count).toBe('200');
      expect(await run()).toBe(3);
      expect((await heard()).company_vendor_bills_summary).toEqual([0, 1, 2]); // still one each
    }));

  it('five lines are sent one by one, six become a summary', () =>
    isolated(async () => {
      for (let i = 0; i < 5; i++)
        await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await run();
      expect((await heard()).company_vendor_bill_due).toHaveLength(15);
      await clear();
      await confirmedBill({ occurredOn: billDay, dueOn: shift(day, 1) });
      await run(`${shift(day, 0)}T03:40:00Z`);
      // The sixth bill makes six lines: the day's single-line keys are already used, the summary is new.
      expect(Object.keys(await heard())).toContain('company_vendor_bills_summary');
    }));
});
