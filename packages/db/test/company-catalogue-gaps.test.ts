/**
 * Three rows of docs/qa/company-usecases-2026-12.md that had no test, run for companies in personal Waves (`public`)
 * and for Waves Business (`business`): the same functions exist in both, and the search path picks which one runs.
 */
import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { connect } from './helpers';

let db: Client;
beforeAll(async () => {
  db = await connect();
});
afterAll(async () => {
  await db.end();
});

describe.each(['public', 'business'])('%s', (schema) => {
  beforeEach(async () => {
    await db.query('BEGIN');
    await db.query(`SET LOCAL search_path TO ${schema}, public`);
  });
  afterEach(async () => {
    await db.query('ROLLBACK');
  });

  const one = async (sql: string, args: unknown[] = []) => (await db.query(sql, args)).rows[0];
  /** Runs one statement as a signed-in person: its first value, or the refusal as text. */
  async function as(who: string, sql: string, args: unknown[] = []): Promise<unknown> {
    await db.query('SAVEPOINT s');
    try {
      await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: who, role: 'authenticated' }),
      ]);
      await db.query('SET LOCAL ROLE authenticated');
      const { rows } = await db.query(sql, args);
      await db.query('RESET ROLE');
      return rows[0] ? (Object.values(rows[0])[0] ?? '') : '';
    } catch (error) {
      await db.query('ROLLBACK TO SAVEPOINT s');
      return `refused: ${(error as Error).message}`;
    }
  }
  async function join(group: string, name: string, role: string) {
    const [profile, id] = [randomUUID(), randomUUID()];
    await db.query(
      "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,$2,'INR')",
      [profile, name],
    );
    if (role === 'admin')
      await db.query(
        `INSERT INTO groups(id,name,type,default_currency,country_code,created_by)
         VALUES($1,'Ganesh','company','INR','IN',$2) ON CONFLICT DO NOTHING`,
        [group, profile],
      );
    await db.query('INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,$4)', [
      id,
      group,
      profile,
      role,
    ]);
    return { profile, id };
  }
  async function company() {
    const group = randomUUID();
    const owner = await join(group, 'Olive', 'admin');
    return { group, owner, raju: await join(group, 'Raju', 'member') };
  }
  const today = () => new Date().toISOString().slice(0, 10);

  describe('C0472 the owner reverses a reimbursement paid by mistake', () => {
    async function paid() {
      const { group, owner, raju } = await company();
      const [claim, advance, payment] = [randomUUID(), randomUUID(), randomUUID()];
      const add = (id: string, kind: string, amount: string) =>
        as(owner.profile, 'SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
          group,
          id,
          raju.id,
          kind,
          JSON.stringify({ amount, occurredOn: today() }),
        ]);
      expect(await add(claim, 'expense', '30000')).not.toContain('refused');
      expect(await add(advance, 'advance', '10000')).not.toContain('refused');
      const pay = async (id: string) =>
        as(owner.profile, 'SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$6,$7,NULL)', [
          group,
          id,
          raju.id,
          JSON.stringify([
            {
              entryId: claim,
              expectedVersion: (
                await one('SELECT version FROM company_entries WHERE id=$1', [claim])
              ).version,
            },
          ]),
          '[]',
          today(),
          '20000',
        ]);
      expect(await pay(payment)).toBe(payment);
      const undo = (who: string, reason: string) =>
        as(who, 'SELECT waves_company_reimburse_undo($1,$2)', [payment, reason]);
      return { group, owner, raju, claim, advance, payment, pay, undo };
    }
    const entry = (id: string) =>
      one(
        `SELECT status::text, reimbursement_id AS paid_by, deleted_at IS NOT NULL AS void, void_reason AS why
           FROM company_entries WHERE id=$1`,
        [id],
      );

    it('the claim and the advance are open again, the payment stays as undone, and it can be paid anew', async () => {
      const { owner, raju, claim, advance, payment, pay, undo } = await paid();
      expect(await entry(claim)).toMatchObject({ status: 'reimbursed', paid_by: payment });
      expect(await entry(advance)).toMatchObject({ paid_by: payment });

      expect(await undo(owner.profile, 'Wrong person')).toBe('');
      const open = { status: 'approved', paid_by: null, void: false, why: null };
      expect(await entry(claim)).toEqual(open);
      expect(await entry(advance)).toEqual(open);
      expect(await entry(payment)).toMatchObject({ void: true, why: 'Wrong person' });
      expect(
        await one('SELECT kind, body FROM notifications WHERE profile_id=$1 AND kind=$2', [
          raju.profile,
          'company_payment_undone',
        ]),
      ).toEqual({ kind: 'company_payment_undone', body: 'Wrong person' });

      // A second tap changes nothing, and the same claims can be paid once more, less the advance.
      expect(await undo(owner.profile, 'Again')).toBe('');
      expect(await entry(payment)).toMatchObject({ why: 'Wrong person' });
      const again = randomUUID();
      expect(await pay(again)).toBe(again);
      expect(
        (await one('SELECT amount::text FROM company_entries WHERE id=$1', [again])).amount,
      ).toBe('20000');
    });

    it('needs a reason, and is not for the person who was paid', async () => {
      const { owner, raju, claim, payment, undo } = await paid();
      expect(await undo(owner.profile, ' ')).toContain('REASON_REQUIRED');
      expect(await undo(raju.profile, 'Mine')).toContain('refused');
      expect(await entry(claim)).toMatchObject({ status: 'reimbursed', paid_by: payment });
    });
  });

  it('C0086 the only owner cannot delete the account before handing the company on', async () => {
    const { group, owner, raju } = await company();
    const erase = 'SELECT public.waves_delete_my_account(NULL)';
    const isOwner = async (id: string) =>
      (
        await one("SELECT role='admin' AND left_at IS NULL AS yes FROM group_members WHERE id=$1", [
          id,
        ])
      ).yes;

    expect(await as(owner.profile, erase)).toContain(`LAST_OWNER_COMPANY: ${group}`);
    expect(await isOwner(owner.id)).toBe(true);
    // Nobody is made owner behind anyone's back.
    expect(await isOwner(raju.id)).toBe(false);

    expect(await as(owner.profile, "SELECT waves_set_member_role($1,'admin')", [raju.id])).toBe('');
    expect(await as(owner.profile, erase)).not.toContain('refused');
    expect(await isOwner(raju.id)).toBe(true);
    // The new owner is the last one now: the row of the deleted account does not count as an owner.
    await join(group, 'Sita', 'member');
    expect(await as(raju.profile, erase)).toContain(`LAST_OWNER_COMPANY: ${group}`);
    expect(
      await as(raju.profile, 'UPDATE group_members SET left_at=now() WHERE id=$1', [raju.id]),
    ).toContain('LAST_OWNER');
    // The company goes on under the new owner.
    expect(
      await as(raju.profile, 'SELECT waves_company_vendor_set($1,$2,$3)', [
        group,
        randomUUID(),
        JSON.stringify({ name: 'Cement Depot' }),
      ]),
    ).not.toContain('refused');
  });

  describe('C0593 a vendor bill for a site', () => {
    async function site(group: string, name: string, archived = false) {
      const id = randomUUID();
      await db.query(
        'INSERT INTO company_projects(id,group_id,name,archived_at) VALUES($1,$2,$3,CASE WHEN $4 THEN now() END)',
        [id, group, name, archived],
      );
      return id;
    }
    it('keeps its site, and takes no site it should not', async () => {
      const { group, owner } = await company();
      const other = await company();
      const [a, b, closed, foreign] = [
        await site(group, 'A'),
        await site(group, 'B'),
        await site(group, 'Old', true),
        await site(other.group, 'Theirs'),
      ];
      const vendor = randomUUID();
      await as(owner.profile, 'SELECT waves_company_vendor_set($1,$2,$3)', [
        group,
        vendor,
        JSON.stringify({ name: 'Cement Depot' }),
      ]);
      const line = (id: string, kind: string, projectId: string) =>
        as(owner.profile, 'SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          group,
          id,
          vendor,
          kind,
          JSON.stringify({ amount: '50000', occurredOn: today(), projectId }),
        ]);
      const bill = randomUUID();
      expect(await line(bill, 'bill', a)).toBe(bill);
      const saved = async () =>
        (await one('SELECT project_id FROM company_vendor_entries WHERE id=$1', [bill])).project_id;
      expect(await saved()).toBe(a);

      // The owner's own bill counts at once, so it is corrected by voiding it, not by moving it.
      expect(
        await as(owner.profile, 'SELECT waves_company_vendor_entry_update($1,$2,1)', [
          bill,
          JSON.stringify({ amount: '50000', occurredOn: today(), projectId: b }),
        ]),
      ).toContain('ENTRY_FROZEN');
      expect(await saved()).toBe(a);

      for (const wrong of [closed, foreign])
        expect(await line(randomUUID(), 'bill', wrong)).toContain('INVALID_PROJECT');
      // Money paid settles the vendor's balance, not one site's.
      expect(await line(randomUUID(), 'payment', a)).toContain('INVALID_DATA');
    });
    it.todo(
      'C0593 the bill counts in what the site has spent: it does not today, in the app or in the report',
    );
  });
});
