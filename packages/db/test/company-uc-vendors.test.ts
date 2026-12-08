// Use-case catalogue verification, area B: vendors (docs/qa/company-usecases-2026-12.md C0644..C0787).
// Members: 0 owner, 1 manager, 2 employee on manager 1, 3-4 employees; profile 5 = vendor login, 6 = spare outsider.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario, addMember, invite, backdate, join, addVendor } = ucEnv();
const iso = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
const today = iso(0);
const gid = () => env.g.groupId;
const mem = (i: number) => env.g.memberIds[i]!;

const ve = (
  actor: number,
  vendor: string,
  kind: string,
  data: Record<string, unknown>,
  id = randomUUID(),
) =>
  as(actor, () =>
    q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
      gid(),
      id,
      vendor,
      kind,
      JSON.stringify({ occurredOn: today, ...data }),
    ]),
  ).then(() => id);
const review = (actor: number, id: string, to: string, note: string | null, v: number) =>
  as(actor, () => q('SELECT waves_company_vendor_entry_review($1,$2,$3,$4)', [id, to, note, v]));
const voidE = (actor: number, id: string, reason = 'wrong') =>
  as(actor, () => q('SELECT waves_company_vendor_entry_void($1,$2)', [id, reason]));
const balance = async (v: string) =>
  BigInt(
    (
      await row(
        `SELECT coalesce(sum(CASE WHEN kind='bill' THEN amount ELSE -amount END),0)::text n FROM company_vendor_entries
          WHERE vendor_id=$1 AND status='approved' AND deleted_at IS NULL`,
        [v],
      )
    ).n,
  );
/** A vendor with a linked login (profile 5). */
const linked = async (name = 'Balaji Cements', adder = 0) => {
  const v = await addVendor(name, adder);
  const r = await join(await invite(adder, v), 5);
  expect(r).toMatchObject({ ok: true });
  return { v, m: r.member_id as string };
};
// as() leaves the last actor's JWT claims set; guards then treat a superuser UPDATE as that user.
const sudo = async (sql: string, p: unknown[] = []) => {
  await q("SELECT set_config('request.jwt.claims','',true)");
  return q(sql, p);
};
const notes = async (kind: string) =>
  (
    await q('SELECT profile_id, title FROM notifications WHERE group_id=$1 AND kind=$2', [
      gid(),
      kind,
    ])
  ).rows;
const order = (
  actor: number,
  vendor: string,
  items: object[],
  id = randomUUID(),
  extra: object = {},
) =>
  as(actor, () =>
    q('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
      gid(),
      id,
      vendor,
      JSON.stringify({ items, ...extra }),
    ]),
  ).then(() => id);
const cement = [{ name: 'Cement', qty: '200', unit: 'bags', unitPrice: '41000' }];
const ostatus = (actor: number, id: string, to: string) =>
  as(actor, () => q('SELECT waves_company_vendor_order_status($1,$2)', [id, to]));

describe('vendor setup and visibility', () => {
  it('C0644 owner adds a vendor with phone and category; listed with balance 0', () =>
    scenario(async () => {
      const v = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_vendor_set($1,$2,$3)', [
          gid(),
          v,
          JSON.stringify({
            name: 'Sri Balaji Cements',
            phone: '9840012345',
            category: 'Materials',
          }),
        ]),
      );
      const r = await row(
        'SELECT name,phone,category,categories FROM company_vendors WHERE id=$1',
        [v],
      );
      expect(r).toMatchObject({
        name: 'Sri Balaji Cements',
        phone: '9840012345',
        category: 'Materials',
        categories: ['Materials'],
      });
      expect(await balance(v)).toBe(0n);
    }));
  it('C0645 name-only vendor has no login', () =>
    scenario(async () => {
      const v = await addVendor('Cash Supplier');
      expect(
        await row('SELECT phone,member_id,category FROM company_vendors WHERE id=$1', [v]),
      ).toMatchObject({ phone: null, member_id: null, category: null });
    }));
  it('C0646 three categories saved, first is the main one', () =>
    scenario(async () => {
      const v = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_vendor_set($1,$2,$3)', [
          gid(),
          v,
          JSON.stringify({ name: 'Multi', categories: ['Cement', 'Steel', 'Sand'] }),
        ]),
      );
      expect(
        await row('SELECT category,categories FROM company_vendors WHERE id=$1', [v]),
      ).toMatchObject({ category: 'Cement', categories: ['Cement', 'Steel', 'Sand'] });
    }));
  it('C0651 editing name and phone leaves the ledger unchanged', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '100000' });
      await as(0, () =>
        q('SELECT waves_company_vendor_set($1,$2,$3)', [
          gid(),
          v,
          JSON.stringify({ name: 'Ravi Steels', phone: '9000000000' }),
        ]),
      );
      expect(await row('SELECT name,phone FROM company_vendors WHERE id=$1', [v])).toMatchObject({
        name: 'Ravi Steels',
        phone: '9000000000',
      });
      expect(await balance(v)).toBe(100000n);
    }));
  it('C0652 manager adds a vendor: visible to her and owners only', () =>
    scenario(async () => {
      await addMember(5, 'manager');
      const v = await addVendor('Kumar Hardware', 1);
      const ids = async (i: number) =>
        (await as(i, () => q('SELECT id FROM company_vendors WHERE id=$1', [v]))).rows.length;
      expect([await ids(1), await ids(0), await ids(5), await ids(2)]).toEqual([1, 1, 0, 0]);
    }));
  it('C0653 manager cannot see a vendor added by another manager', () =>
    scenario(async () => {
      await addMember(5, 'manager');
      const v = await addVendor('Other mgr vendor', 5);
      expect(
        (await as(1, () => q('SELECT id FROM company_vendors WHERE id=$1', [v]))).rows,
      ).toHaveLength(0);
      expect(await tryAs(1, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toMatch(
        /NOT_ALLOWED/,
      );
    }));
  it('C0654 employee sees no vendor, ledger or order rows', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '5000' });
      await order(0, v, cement);
      for (const t of [
        'company_vendors',
        'company_vendor_entries',
        'company_vendor_orders',
        'company_vendor_details',
      ])
        expect(
          (await as(2, () => q(`SELECT 1 FROM ${t} WHERE group_id=$1`, [gid()]))).rows,
          t,
        ).toHaveLength(0);
    }));
});

describe('vendor ledger lines', () => {
  it('C0655 owner records a bill with a due date; balance owed at once', () =>
    scenario(async () => {
      const v = await addVendor('Balaji');
      const id = await ve(0, v, 'bill', { amount: '4200000', dueOn: iso(16) });
      expect(
        await row('SELECT status,due_on::text d FROM company_vendor_entries WHERE id=$1', [id]),
      ).toMatchObject({ status: 'approved', d: iso(16) });
      expect(await balance(v)).toBe(4200000n);
    }));
  it('C0657 bill of zero refused', () =>
    scenario(async () => {
      const v = await addVendor();
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '0', occurredOn: today }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  // A bill cannot fall due before its own date (20270320100000); the same day is fine.
  it('C0658 bill with due date before bill date is refused', () =>
    scenario(async () => {
      const v = await addVendor();
      await q('SAVEPOINT due');
      expect(
        await ve(0, v, 'bill', { amount: '1000', occurredOn: today, dueOn: iso(-30) }).then(
          () => 'ok',
          (e: Error) => e.message,
        ),
      ).toMatch(/^DUE_BEFORE_BILL_DATE/);
      await q('ROLLBACK TO SAVEPOINT due');
      const id = await ve(0, v, 'bill', { amount: '1000', occurredOn: today, dueOn: today });
      expect((await row('SELECT 1 x FROM company_vendor_entries WHERE id=$1', [id])).x).toBe(1);
    }));
  it('C0659 payment by UPI with reference: balance 22,000 left and receipt #1 issued', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '4200000' });
      const p = await ve(0, v, 'payment', {
        amount: '2000000',
        method: 'upi',
        reference: 'UTR 4321',
      });
      expect(await balance(v)).toBe(2200000n);
      expect(
        await row('SELECT receipt_no,method,reference FROM company_vendor_entries WHERE id=$1', [
          p,
        ]),
      ).toMatchObject({ receipt_no: 1, method: 'upi', reference: 'UTR 4321' });
    }));
  it('C0660 paying the rest by cash settles the balance to 0', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '4200000' });
      await ve(0, v, 'payment', { amount: '2000000', method: 'upi' });
      await ve(0, v, 'payment', { amount: '2200000', method: 'cash' });
      expect(await balance(v)).toBe(0n);
    }));
  it('C0661 payment above what is owed refused (OVERPAYMENT)', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '2200000' });
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'payment',
            JSON.stringify({ amount: '3000000', occurredOn: today }),
          ]),
        ),
      ).toMatch(/OVERPAYMENT/);
    }));
  it('C0662 advance before any bill leaves the vendor holding an advance', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'advance', { amount: '1000000' });
      expect(await balance(v)).toBe(-1000000n);
    }));
  it('C0664 voiding a bill after full payment leaves a vendor advance, nothing rewritten', () =>
    scenario(async () => {
      const v = await addVendor();
      const b = await ve(0, v, 'bill', { amount: '500000' });
      await ve(0, v, 'payment', { amount: '500000' });
      await voidE(0, b);
      expect(await balance(v)).toBe(-500000n);
      expect(
        await row(
          'SELECT deleted_at IS NOT NULL gone, void_reason FROM company_vendor_entries WHERE id=$1',
          [b],
        ),
      ).toMatchObject({ gone: true, void_reason: 'wrong' });
    }));
  it('C0665 voided payment keeps its receipt number; the next one is not reused', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '900000' });
      const p1 = await ve(0, v, 'payment', { amount: '100000' });
      await voidE(0, p1, 'wrong vendor');
      const p2 = await ve(0, v, 'payment', { amount: '100000' });
      const r = async (id: string) =>
        (await row('SELECT receipt_no FROM company_vendor_entries WHERE id=$1', [id])).receipt_no;
      expect([await r(p1), await r(p2)]).toEqual([1, 2]);
      expect(
        await row('SELECT void_reason FROM company_vendor_entries WHERE id=$1', [p1]),
      ).toMatchObject({ void_reason: 'wrong vendor' });
    }));
  it('C0666 a ledger line is edited only through the author-only update RPC (pending bills); direct UPDATE refused; void and re-add works', () =>
    scenario(async () => {
      const v = await addVendor();
      const b = await ve(0, v, 'bill', { amount: '4200000' });
      expect(
        (
          await q(
            "SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'waves_company_vendor_entry%'",
          )
        ).rows.length,
      ).toBeGreaterThan(0);
      const names = (
        await q(
          "SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'waves_company_vendor_entry%'",
        )
      ).rows.map((r) => r.proname);
      expect(names).toContain('waves_company_vendor_entry_update');
      expect(
        await tryAs(0, () =>
          q('UPDATE company_vendor_entries SET amount=2400000 WHERE id=$1', [b]),
        ),
      ).toMatch(/permission denied|row-level/);
      expect(
        (await row('SELECT amount::text a FROM company_vendor_entries WHERE id=$1', [b])).a,
      ).toBe('4200000');
      await voidE(0, b);
      await ve(0, v, 'bill', { amount: '2400000' });
      expect(await balance(v)).toBe(2400000n);
    }));
  it('C0758 payment split across bank and cash is two lines', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '5000000' });
      await ve(0, v, 'payment', { amount: '3000000', method: 'bank' });
      await ve(0, v, 'payment', { amount: '2000000', method: 'cash' });
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_vendor_entries WHERE vendor_id=$1 AND kind='payment'",
            [v],
          )
        ).n,
      ).toBe(2);
      expect(await balance(v)).toBe(0n);
    }));
  it('C0761 bill note of 501 characters refused', () =>
    scenario(async () => {
      const v = await addVendor();
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today, note: 'x'.repeat(501) }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
      await ve(0, v, 'bill', { amount: '100', note: 'x'.repeat(500) });
    }));
  it('C0762 bill above 1,000,000,000,000.00 refused', () =>
    scenario(async () => {
      const v = await addVendor();
      // 1,000,000,000,000.00 = 100000000000000 minor; one more must be refused.
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100000000000001', occurredOn: today }),
          ]),
        ),
      ).not.toBe('ok');
    }));
  it('C0769 a retried line replays by id; a changed payload under the same id is refused', () =>
    scenario(async () => {
      const v = await addVendor();
      const id = randomUUID();
      await ve(0, v, 'bill', { amount: '1000' }, id);
      await ve(0, v, 'bill', { amount: '1000' }, id);
      expect(
        (await row('SELECT count(*)::int n FROM company_vendor_entries WHERE id=$1', [id])).n,
      ).toBe(1);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            id,
            v,
            'bill',
            JSON.stringify({ amount: '2000', occurredOn: today }),
          ]),
        ),
      ).toMatch(/IDEMPOTENCY_CONFLICT/);
    }));
  // Observed: accepted. company_entry_back_days (92) is enforced for company_entries only, not vendor lines.
  it('C0781 [FAIL] manager back-dates a vendor payment 100 days (entry bound is 92 days for non-owners)', async () => {
    await scenario(async () => {
      await addMember(5, 'manager');
      const v = await addVendor('Mgr vendor', 1);
      await ve(0, v, 'bill', { amount: '100000' });
      const out = await tryAs(1, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          gid(),
          randomUUID(),
          v,
          'payment',
          JSON.stringify({ amount: '1000', occurredOn: iso(-100) }),
        ]),
      );
      expect(out).not.toBe('ok');
    });
  });
});

describe('vendor login, invite and review', () => {
  it('C0674 invite is single-use and valid 30 days', () =>
    scenario(async () => {
      const v = await addVendor();
      const t = (await as(0, () => q('SELECT waves_company_vendor_invite($1) t', [v]))).rows[0]
        .t as string;
      expect(t.length).toBeGreaterThan(20);
      const i = await row(
        'SELECT max_uses, extract(day from expires_at-now())::int d FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL',
        [v],
      );
      expect(i.max_uses).toBe(1);
      expect(i.d).toBeGreaterThanOrEqual(29);
    }));
  it('C0675 vendor opens the link: becomes that vendor login, sees own ledger only', () =>
    scenario(async () => {
      const { v } = await linked();
      const other = await addVendor('Other');
      await ve(0, v, 'bill', { amount: '1000' });
      await ve(0, other, 'bill', { amount: '2000' });
      expect(
        (
          await as(5, () => q('SELECT id FROM company_vendors WHERE group_id=$1', [gid()]))
        ).rows.map((r) => r.id),
      ).toEqual([v]);
      expect(
        (
          await as(5, () =>
            q('SELECT amount::text a FROM company_vendor_entries WHERE group_id=$1', [gid()]),
          )
        ).rows.map((r) => r.a),
      ).toEqual(['1000']);
      expect(
        (
          await row('SELECT role::text r FROM group_members WHERE group_id=$1 AND profile_id=$2', [
            gid(),
            env.g.profileIds[5],
          ])
        ).r,
      ).toBe('vendor');
    }));
  it('C0676 a second person using the same single-use link is refused', () =>
    scenario(async () => {
      const v = await addVendor();
      const inv = await invite(0, v);
      expect(await join(inv, 5)).toMatchObject({ ok: true });
      const second = await join(inv, 6);
      expect(second.ok).toBe(false);
    }));
  it('C0677 link older than 30 days is refused', () =>
    scenario(async () => {
      const v = await addVendor();
      const inv = await invite(0, v);
      await q("UPDATE invites SET expires_at=now()-interval '1 day' WHERE id=$1", [inv]);
      expect((await join(inv, 5)).ok).toBe(false);
    }));
  it('C0678 inviting an already linked vendor refused (VENDOR_ALREADY_LINKED)', () =>
    scenario(async () => {
      const { v } = await linked();
      expect(await tryAs(0, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toMatch(
        /VENDOR_ALREADY_LINKED/,
      );
    }));
  it('C0679 manager may invite a vendor she added', () =>
    scenario(async () => {
      const v = await addVendor('Mine', 1);
      expect(await tryAs(1, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toBe('ok');
    }));
  it('C0680 manager may not invite a vendor she did not add', () =>
    scenario(async () => {
      const v = await addVendor('Owners');
      expect(await tryAs(1, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toMatch(
        /NOT_ALLOWED/,
      );
    }));
  it('C0681 vendor adds a pending bill; balance unchanged until confirmed', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1550000' });
      expect((await row('SELECT status FROM company_vendor_entries WHERE id=$1', [b])).status).toBe(
        'pending',
      );
      expect(await balance(v)).toBe(0n);
    }));
  it('C0684 owner confirms the pending bill: balance rises', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1550000' });
      await review(0, b, 'approved', null, 1);
      expect(await balance(v)).toBe(1550000n);
    }));
  it('C0686 owner rejects with a note; vendor sees the note', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1550000' });
      await review(0, b, 'rejected', 'rate is 380 not 410', 1);
      const seen = await as(5, () =>
        q('SELECT status,review_note FROM company_vendor_entries WHERE id=$1', [b]),
      );
      expect(seen.rows[0]).toMatchObject({
        status: 'rejected',
        review_note: 'rate is 380 not 410',
      });
      expect(await balance(v)).toBe(0n);
    }));
  it('C0688 confirming after the vendor voided the bill is refused', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1000' });
      await voidE(5, b);
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [b]),
        ),
      ).not.toBe('ok');
      expect(await balance(v)).toBe(0n);
    }));
  it('C0689 owner and manager review the same bill: one decision stands, a conflicting one is stale', () =>
    scenario(async () => {
      const { v } = await linked('Mgr vendor', 1);
      const b = await ve(5, v, 'bill', { amount: '1000' });
      await review(0, b, 'approved', null, 1);
      // same decision again is an idempotent no-op; the opposite decision is refused as stale
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [b]),
        ),
      ).toBe('ok');
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_vendor_entry_review($1,'rejected','no',1)", [b]),
        ),
      ).toMatch(/STALE_VERSION/);
      expect(
        await row('SELECT status,version FROM company_vendor_entries WHERE id=$1', [b]),
      ).toMatchObject({ status: 'approved', version: 2 });
    }));
  it('C0690 vendor voids his own pending bill', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1000' });
      expect(
        await tryAs(5, () => q('SELECT waves_company_vendor_entry_void($1,$2)', [b, 'oops'])),
      ).toBe('ok');
    }));
  it('C0691 vendor cannot void his bill after it was confirmed', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1000' });
      await review(0, b, 'approved', null, 1);
      expect(
        await tryAs(5, () => q('SELECT waves_company_vendor_entry_void($1,$2)', [b, 'oops'])),
      ).toMatch(/^BILL_ALREADY_REVIEWED/); // refused, and now says why (was NOT_ALLOWED)
    }));
  it('C0693 vendor cannot record a payment himself', () =>
    scenario(async () => {
      const { v } = await linked();
      for (const k of ['payment', 'advance'])
        expect(
          await tryAs(5, () =>
            q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
              gid(),
              randomUUID(),
              v,
              k,
              JSON.stringify({ amount: '100', occurredOn: today }),
            ]),
          ),
        ).toMatch(/NOT_ALLOWED/);
    }));
  it('C0694 vendor cannot add a bill for another vendor', () =>
    scenario(async () => {
      await linked();
      const other = await addVendor('Other');
      expect(
        await tryAs(5, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            other,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        ),
      ).toMatch(/NOT_ALLOWED/);
    }));
  it('C0696 vendor marks a payment Received; time stored, balance unchanged', () =>
    scenario(async () => {
      const { v } = await linked();
      await ve(0, v, 'bill', { amount: '2000000' });
      const p = await ve(0, v, 'payment', { amount: '1000000' });
      const before = await balance(v);
      await as(5, () => q('SELECT waves_company_vendor_entry_received($1,true)', [p]));
      expect(
        (await row('SELECT received_at IS NOT NULL r FROM company_vendor_entries WHERE id=$1', [p]))
          .r,
      ).toBe(true);
      expect(await balance(v)).toBe(before);
    }));
  it('C0699 vendor un-marks Received', () =>
    scenario(async () => {
      const { v } = await linked();
      await ve(0, v, 'bill', { amount: '2000000' });
      const p = await ve(0, v, 'payment', { amount: '1000000' });
      await as(5, () => q('SELECT waves_company_vendor_entry_received($1,true)', [p]));
      await as(5, () => q('SELECT waves_company_vendor_entry_received($1,false)', [p]));
      expect(
        (await row('SELECT received_at FROM company_vendor_entries WHERE id=$1', [p])).received_at,
      ).toBeNull();
    }));
  it('C0700 vendor cannot mark a bill as received', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(0, v, 'bill', { amount: '1000' });
      expect(
        await tryAs(5, () => q('SELECT waves_company_vendor_entry_received($1,true)', [b])),
      ).toMatch(/NOT_ALLOWED/);
    }));
});

describe('vendor orders', () => {
  it('C0710 order saved with number 1; vendor gets "You have a new order"', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement, randomUUID(), { expectedOn: iso(8) });
      expect(
        await row('SELECT order_no,status FROM company_vendor_orders WHERE id=$1', [o]),
      ).toMatchObject({ order_no: 1, status: 'sent' });
      const n = await notes('company_vendor_order');
      expect(n.map((r) => r.profile_id)).toEqual([env.g.profileIds[5]]);
      expect(n[0].title).toBe('You have a new order');
    }));
  it('C0711 all six units accepted', () =>
    scenario(async () => {
      const v = await addVendor();
      const units = ['bags', 'pieces', 'kg', 'litres', 'metres', 'other'];
      await order(
        0,
        v,
        units.map((unit) => ({ name: unit, qty: '1', unit, unitPrice: '100' })),
      );
      expect(
        (
          await row('SELECT count(*)::int n FROM company_vendor_order_items WHERE group_id=$1', [
            gid(),
          ])
        ).n,
      ).toBe(6);
    }));
  it('C0712 1.5 tonnes: "tonnes" refused, "other" works', () =>
    scenario(async () => {
      const v = await addVendor();
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
            gid(),
            randomUUID(),
            v,
            JSON.stringify({
              items: [{ name: 'Sand', qty: '1.5', unit: 'tonnes', unitPrice: '100' }],
            }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
      await order(0, v, [{ name: 'Sand (tonnes)', qty: '1.5', unit: 'other', unitPrice: '100' }]);
    }));
  it('C0713 cubic yards / sq ft are not units; Other is used', () =>
    scenario(async () => {
      const v = await addVendor();
      for (const unit of ['cubic yards', 'sq ft'])
        expect(
          await tryAs(0, () =>
            q('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
              gid(),
              randomUUID(),
              v,
              JSON.stringify({ items: [{ name: 'Gravel', qty: '2', unit, unitPrice: '100' }] }),
            ]),
          ),
        ).toMatch(/INVALID_DATA/);
    }));
  it('C0714 vendor accepts the order', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      await ostatus(5, o, 'accepted');
      expect((await row('SELECT status FROM company_vendor_orders WHERE id=$1', [o])).status).toBe(
        'accepted',
      );
    }));
  it('C0716 vendor rejects the order', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      await ostatus(5, o, 'rejected');
      expect((await row('SELECT status FROM company_vendor_orders WHERE id=$1', [o])).status).toBe(
        'rejected',
      );
    }));
  it('C0717 vendor marks an accepted order delivered', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      await ostatus(5, o, 'accepted');
      await ostatus(5, o, 'delivered');
      expect((await row('SELECT status FROM company_vendor_orders WHERE id=$1', [o])).status).toBe(
        'delivered',
      );
    }));
  it('C0718 delivering a not-yet-accepted order refused (INVALID_TRANSITION)', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      expect(
        await tryAs(5, () =>
          q('SELECT waves_company_vendor_order_status($1,$2)', [o, 'delivered']),
        ),
      ).toMatch(/INVALID_TRANSITION/);
    }));
  it('C0719 owner editing an order after the vendor accepted refused (ORDER_LOCKED)', () =>
    scenario(async () => {
      const { v } = await linked();
      const id = randomUUID();
      await order(0, v, cement, id);
      await ostatus(5, id, 'accepted');
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
            gid(),
            id,
            v,
            JSON.stringify({
              items: [{ name: 'Cement', qty: '300', unit: 'bags', unitPrice: '41000' }],
            }),
          ]),
        ),
      ).toMatch(/ORDER_LOCKED/);
    }));
  it('C0720 owner cancels a sent and an accepted order', () =>
    scenario(async () => {
      const { v } = await linked();
      const a = await order(0, v, cement);
      const b = await order(0, v, cement);
      await ostatus(5, b, 'accepted');
      await ostatus(0, a, 'cancelled');
      await ostatus(0, b, 'cancelled');
      expect(
        (await q('SELECT status FROM company_vendor_orders WHERE id=ANY($1)', [[a, b]])).rows.map(
          (r) => r.status,
        ),
      ).toEqual(['cancelled', 'cancelled']);
    }));
  it('C0721 owner cannot cancel a delivered order', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      await ostatus(5, o, 'accepted');
      await ostatus(5, o, 'delivered');
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_order_status($1,$2)', [o, 'cancelled']),
        ),
      ).toMatch(/INVALID_TRANSITION/);
    }));
  it('C0722 delivered order does not change the balance', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, [
        { name: 'Steel', qty: '1', unit: 'other', unitPrice: '8200000' },
      ]);
      await ostatus(5, o, 'accepted');
      await ostatus(5, o, 'delivered');
      expect(await balance(v)).toBe(0n);
    }));
  it('C0725 order history lists sent, accepted, delivered with times', () =>
    scenario(async () => {
      const { v } = await linked();
      const o = await order(0, v, cement);
      await ostatus(5, o, 'accepted');
      await ostatus(5, o, 'delivered');
      const ev = (
        await as(0, () =>
          q(
            'SELECT status,at FROM company_vendor_order_events WHERE order_id=$1 ORDER BY at,created_at',
            [o],
          ),
        )
      ).rows;
      expect(ev.map((e) => e.status).sort()).toEqual(['accepted', 'delivered', 'sent']);
      expect(ev.every((e) => e.at)).toBe(true);
    }));
});

describe('vendor privacy, removal and rejoin', () => {
  it('C0730 employee reads vendor bank details: no rows; owner sees them', () =>
    scenario(async () => {
      const v = await addVendor();
      await as(0, () =>
        q('SELECT waves_company_vendor_details_set($1,$2,$3)', [
          gid(),
          v,
          JSON.stringify({ bankName: 'SBI', bankAccount: '123456789', upi: 'balaji@upi' }),
        ]),
      );
      expect(
        (await as(2, () => q('SELECT * FROM company_vendor_details WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(0);
      expect(
        (
          await as(0, () =>
            q('SELECT bank_account FROM company_vendor_details WHERE vendor_id=$1', [v]),
          )
        ).rows,
      ).toHaveLength(1);
    }));
  it('C0731 vendor reading the company bank/UPI/PAN card (observed: allowed by policy)', () =>
    scenario(async () => {
      await linked();
      await as(0, () =>
        q('SELECT waves_company_details_set($1,$2)', [
          gid(),
          JSON.stringify({
            address: 'Chennai',
            bankName: 'HDFC',
            upi: 'acme@upi',
            pan: 'ABCDE1234F',
          }),
        ]),
      );
      const seen = await as(5, () =>
        q('SELECT upi,pan FROM company_details_secure WHERE group_id=$1', [gid()]),
      );
      expect(seen.rows).toHaveLength(1); // by design: policy lists 'vendor' (so a vendor can pay-in details)
      expect(
        (await as(2, () => q('SELECT 1 FROM company_details_secure WHERE group_id=$1', [gid()])))
          .rows,
      ).toHaveLength(0);
    }));
  it('C0736 owner removes a vendor that has a balance (observed: allowed, row soft-deleted, ledger kept)', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '1200000' });
      await as(0, () => q('SELECT waves_company_vendor_remove($1)', [v]));
      expect(
        (await row('SELECT deleted_at IS NOT NULL d FROM company_vendors WHERE id=$1', [v])).d,
      ).toBe(true);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        ),
      ).toMatch(/NOT_ALLOWED/);
    }));
  it('C0737 removing a vendor stops the vendor login seeing the ledger at once', () =>
    scenario(async () => {
      const { v } = await linked();
      await ve(0, v, 'bill', { amount: '1000' });
      expect(
        (await as(5, () => q('SELECT 1 FROM company_vendor_entries WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(1);
      await as(0, () => q('SELECT waves_company_vendor_remove($1)', [v]));
      expect(
        (await as(5, () => q('SELECT 1 FROM company_vendor_entries WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(0);
    }));
  it('C0738 removing the vendor login from people unlinks it; vendor can be invited again', () =>
    scenario(async () => {
      const { v, m } = await linked();
      await as(0, () => q('SELECT waves_remove_member($1)', [m]));
      expect(
        (await row('SELECT member_id FROM company_vendors WHERE id=$1', [v])).member_id,
      ).toBeNull();
      expect(await tryAs(0, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toBe('ok');
    }));
  it('C0739 a vendor who leaves by himself is unlinked and can be invited again', () =>
    scenario(async () => {
      const { v, m } = await linked();
      await as(5, () => q('UPDATE group_members SET left_at=now() WHERE id=$1', [m]));
      expect(
        (await row('SELECT member_id FROM company_vendors WHERE id=$1', [v])).member_id,
      ).toBeNull();
      expect(await tryAs(0, () => q('SELECT waves_company_vendor_invite($1)', [v]))).toBe('ok');
    }));
  it('C0740 re-invited vendor who left comes back with the ledger history intact', () =>
    scenario(async () => {
      const { v, m } = await linked();
      await ve(0, v, 'bill', { amount: '1000' });
      await as(5, () => q('UPDATE group_members SET left_at=now() WHERE id=$1', [m]));
      await backdate(m);
      const inv = await invite(0, v);
      expect(await join(inv, 5)).toMatchObject({ ok: true });
      expect(
        (await as(5, () => q('SELECT 1 FROM company_vendor_entries WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(1);
    }));
  it('C0744 a live vendor login cannot also be made an employee (VENDOR_ROLE)', () =>
    scenario(async () => {
      const { m } = await linked();
      expect(await tryAs(0, () => q("SELECT waves_set_member_role($1,'member')", [m]))).not.toBe(
        'ok',
      );
      expect((await row('SELECT role::text r FROM group_members WHERE id=$1', [m])).r).toBe(
        'vendor',
      );
    }));
  it('C0745 manager pays her vendor 10,000: comes out of her float', () =>
    scenario(async () => {
      const v = await addVendor('Mine', 1);
      await ve(0, v, 'bill', { amount: '5000000' }).catch(() => undefined);
      await as(0, () =>
        q("SELECT waves_company_pool_post($1,$2,$3,'allocation',5000000,NULL,$4,NULL)", [
          gid(),
          randomUUID(),
          mem(1),
          today,
        ]),
      );
      await ve(1, v, 'bill', { amount: '2000000' });
      const p = await ve(1, v, 'payment', { amount: '1000000' });
      expect(
        (await row('SELECT funding_manager_id FROM company_vendor_entries WHERE id=$1', [p]))
          .funding_manager_id,
      ).toBe(mem(1));
      const bal = (
        await as(1, () => q('SELECT waves_company_pool_balance($1,$2) b', [gid(), mem(1)]))
      ).rows[0].b;
      expect(bal).toMatchObject({
        allocated: '5000000',
        vendorPaid: '1000000',
        balance: '4000000',
      });
    }));
  it('C0746 manager confirms a bill for a vendor she added', () =>
    scenario(async () => {
      const { v } = await linked('Mine', 1);
      const b = await ve(5, v, 'bill', { amount: '1000' });
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [b]),
        ),
      ).toBe('ok');
    }));
  it("C0747 manager cannot confirm a bill for the owner's vendor", () =>
    scenario(async () => {
      const { v } = await linked('Owners');
      const b = await ve(5, v, 'bill', { amount: '1000' });
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [b]),
        ),
      ).toMatch(/NOT_ALLOWED/);
    }));
  it('C0750 a vendor line can be tagged to a site (project column)', () =>
    scenario(async () => {
      const cols = (
        await q(
          "SELECT column_name FROM information_schema.columns WHERE table_name='company_vendor_entries'",
        )
      ).rows.map((r) => r.column_name);
      expect(cols.some((c) => /project|site/.test(c))).toBe(true);
    }));
  it('C0777 vendor reports the company: lands in complaints, which only the admin console reads', () =>
    scenario(async () => {
      await linked();
      const r = (
        await as(5, () =>
          q("SELECT waves_company_report($1,'fraud','They are cheating') r", [gid()]),
        )
      ).rows[0].r;
      expect(r.ok).toBe(true);
      expect(
        await row('SELECT reporter_role FROM company_complaints WHERE id=$1', [r.id]),
      ).toMatchObject({ reporter_role: 'vendor' });
      for (const i of [0, 5])
        expect(await tryAs(i, () => q('SELECT * FROM company_complaints'))).toMatch(
          /permission denied/,
        );
    }));
  it('C0778 suspended company: vendor can read; no new bills', () =>
    scenario(async () => {
      const { v } = await linked();
      await ve(0, v, 'bill', { amount: '1000' });
      await sudo('UPDATE groups SET suspended_at=now() WHERE id=$1', [gid()]);
      expect(
        (await as(5, () => q('SELECT 1 FROM company_vendor_entries WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(1);
      expect(
        await tryAs(5, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        ),
      ).toMatch(/COMPANY_BLOCKED/);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        ),
      ).toMatch(/COMPANY_BLOCKED/);
    }));
  it('C0779 two-step on: vendor sees nothing until two-step is passed', () =>
    scenario(async () => {
      const { v } = await linked();
      await ve(0, v, 'bill', { amount: '1000' });
      await sudo('UPDATE groups SET require_two_step=true WHERE id=$1', [gid()]);
      expect(
        (await as(5, () => q('SELECT 1 FROM company_vendor_entries WHERE vendor_id=$1', [v]))).rows,
      ).toHaveLength(0);
      expect(
        await tryAs(5, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            gid(),
            randomUUID(),
            v,
            'bill',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        ),
      ).not.toBe('ok');
    }));
  it('C0787 an assistant cannot record a vendor payment', () =>
    scenario(async () => {
      const v = await addVendor();
      await ve(0, v, 'bill', { amount: '100000' });
      await as(0, () => q('SELECT waves_company_agent_settings_set($1,true,false)', [gid()]));
      await as(0, () => q("SELECT waves_company_agent_link($1,'assist-1')", [gid()]));
      // as the linked assistant (token carries client_id)
      await q('SAVEPOINT ag');
      let out = 'ok';
      try {
        await q("SELECT set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({
            sub: env.g.profileIds[0],
            role: 'authenticated',
            client_id: 'assist-1',
          }),
        ]);
        await q('SET LOCAL ROLE authenticated');
        await q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          gid(),
          randomUUID(),
          v,
          'payment',
          JSON.stringify({ amount: '1000', occurredOn: today }),
        ]);
      } catch (e) {
        out = (e as Error).message;
        await q('ROLLBACK TO SAVEPOINT ag');
      }
      await q('RESET ROLE');
      expect(out).not.toBe('ok');
    }));
});

describe('vendor line photos', () => {
  const photo = async (entry: string, actor: number) => {
    const id = randomUUID();
    const path = `${entry}/${id}/${randomUUID()}.jpg`;
    await sudo(
      "INSERT INTO storage_objects(logical_bucket,path,owner_profile_id,bytes,counted,pending,company_group_id,group_id) VALUES('company-entry-images',$1,$2,1000,false,false,$3,$3)",
      [path, env.g.profileIds[actor], gid()],
    );
    await as(actor, () =>
      q('SELECT waves_attach_company_vendor_entry_image($1,$2,$3)', [entry, path, id]),
    );
    return id;
  };
  it('C0656 owner attaches a photo of the paper invoice to a bill; employees cannot see it', () =>
    scenario(async () => {
      const v = await addVendor();
      const b = await ve(0, v, 'bill', { amount: '1000' });
      const a = await photo(b, 0);
      expect(
        (await as(0, () => q('SELECT id FROM company_vendor_entry_attachments WHERE id=$1', [a])))
          .rows,
      ).toHaveLength(1);
      expect(
        (await as(2, () => q('SELECT id FROM company_vendor_entry_attachments WHERE id=$1', [a])))
          .rows,
      ).toHaveLength(0);
    }));
  it('C0783 vendor cannot remove a photo the owner added', () =>
    scenario(async () => {
      const { v } = await linked();
      const b = await ve(5, v, 'bill', { amount: '1000' });
      const a = await photo(b, 0);
      expect(
        await tryAs(5, () => q('SELECT waves_remove_company_vendor_entry_image($1)', [a])),
      ).toMatch(/NOT_ALLOWED/);
      expect(
        (await row('SELECT deleted_at FROM company_vendor_entry_attachments WHERE id=$1', [a]))
          .deleted_at,
      ).toBeNull();
    }));
});
