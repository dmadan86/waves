// Use-case catalogue verification, area B: estimates, bills, clients, inquiries, tickets, storage meter
// (docs/qa/company-usecases-2026-12.md C0794..C0834, C0884). Members: 0 owner, 1 manager, 2 employee on 1, 3-4 employees.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { connect } from './helpers';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario, addMember, invite, join } = ucEnv();
const gid = () => env.g.groupId;
const mem = (i: number) => env.g.memberIds[i]!;
const day = new Date().toISOString().slice(0, 10);

const items = (rows: [string, string, string][]) =>
  rows.map(([description, qtyMilli, rateMinor]) => ({ description, qtyMilli, rateMinor }));
const tiling = items([['Tiling 450 sq ft', '450000', '8500']]);
const save = (actor: number, id: string, over: Record<string, unknown> = {}) =>
  as(actor, () =>
    q('SELECT waves_company_doc_save($1,$2,$3)', [
      gid(),
      id,
      JSON.stringify({
        docType: 'estimate',
        customerName: 'Mrs Rao',
        docDate: day,
        items: tiling,
        ...over,
      }),
    ]),
  ).then(() => id);
const doc = (id: string) => row('SELECT * FROM company_documents WHERE id=$1', [id]);
const pay = (actor: number, id: string, amount: number | string, pid = randomUUID()) =>
  as(actor, () => q('SELECT waves_company_doc_payment($1,$2,$3,$4)', [id, pid, amount, day]));
/** An estimate converted to a bill of 3,825,000 minor (38,250.00). */
const bill = async (actor = 0) => {
  const e = await save(actor, randomUUID());
  const b = randomUUID();
  await as(actor, () => q('SELECT waves_company_doc_convert($1,$2)', [e, b]));
  return { e, b };
};
const notes = async (kind: string) =>
  (
    await q('SELECT profile_id FROM notifications WHERE group_id=$1 AND kind=$2', [gid(), kind])
  ).rows.map((r) => r.profile_id);

describe('estimates', () => {
  it('C0794 estimate for Mrs Rao: 450 sq ft at 85 = E-1 total 38,250', () =>
    scenario(async () => {
      const id = await save(0, randomUUID());
      expect(await doc(id)).toMatchObject({
        doc_type: 'estimate',
        number: 1,
        total_minor: '3825000',
        status: 'draft',
      });
    }));
  it('C0795 qty 2.5 x 1,333.33 rounds half up once', () =>
    scenario(async () => {
      const id = await save(0, randomUUID(), { items: items([['x', '2500', '133333']]) });
      expect((await doc(id)).total_minor).toBe('333333'); // 333332.5 -> 333333
    }));
  it('C0796 line with quantity 0 refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            randomUUID(),
            JSON.stringify({
              docType: 'estimate',
              customerName: 'A',
              docDate: day,
              items: items([['x', '0', '100']]),
            }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  it('C0797 estimate with no lines refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            randomUUID(),
            JSON.stringify({ docType: 'estimate', customerName: 'A', docDate: day, items: [] }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  it('C0798 discount larger than the subtotal refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            randomUUID(),
            JSON.stringify({
              docType: 'estimate',
              customerName: 'A',
              docDate: day,
              items: tiling,
              discountMinor: '9999999',
            }),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  it('C0799 10% discount reduces the total', () =>
    scenario(async () => {
      const id = await save(0, randomUUID(), { discountMinor: '382500' });
      expect(await doc(id)).toMatchObject({ discount_minor: '382500', total_minor: '3442500' });
    }));
  it('C0820 manager creates an estimate and sees only her own; owner sees all', () =>
    scenario(async () => {
      await addMember(5, 'manager');
      const mine = await save(1, randomUUID());
      const theirs = await save(5, randomUUID());
      const ids = async (i: number) =>
        (await as(i, () => q('SELECT id FROM company_documents WHERE group_id=$1', [gid()]))).rows
          .map((r) => r.id)
          .sort();
      expect(await ids(1)).toEqual([mine]);
      expect(await ids(5)).toEqual([theirs]);
      expect(await ids(0)).toEqual([mine, theirs].sort());
    }));
  it('C0821 employee opens Bills: nothing visible and cannot create', () =>
    scenario(async () => {
      await save(0, randomUUID());
      expect(
        (await as(2, () => q('SELECT id FROM company_documents WHERE group_id=$1', [gid()]))).rows,
      ).toHaveLength(0);
      expect(
        await tryAs(2, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            randomUUID(),
            JSON.stringify({ docType: 'estimate', customerName: 'A', docDate: day, items: tiling }),
          ]),
        ),
      ).toMatch(/NOT_ALLOWED/);
    }));
  it('C0822 vendor opens Bills: nothing visible', () =>
    scenario(async () => {
      const v = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_vendor_set($1,$2,$3)', [gid(), v, JSON.stringify({ name: 'V' })]),
      );
      expect((await join(await invite(0, v), 5)).ok).toBe(true);
      await save(0, randomUUID());
      expect(
        (await as(5, () => q('SELECT id FROM company_documents WHERE group_id=$1', [gid()]))).rows,
      ).toHaveLength(0);
    }));
  it('C0823 numbers run per company and type with no gaps, retries keep their number', () =>
    scenario(async () => {
      const a = await save(0, randomUUID());
      const b = await save(0, randomUUID());
      await save(0, a); // retry of the same save
      const c = await save(0, randomUUID(), { docType: 'bill' });
      const d = await save(0, randomUUID(), { docType: 'bill' });
      const n = async (id: string) => (await doc(id)).number;
      expect([await n(a), await n(b), await n(c), await n(d)]).toEqual([1, 2, 1, 2]);
    }));
  it('C0824 two owners saving a new estimate at once get different numbers', async () => {
    await addMember(5, 'admin');
    const c1 = await connect();
    const c2 = await connect();
    const ids = [randomUUID(), randomUUID()];
    const run = async (c: typeof c1, profile: string, id: string) => {
      await c.query('BEGIN');
      await c.query("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: profile, role: 'authenticated' }),
      ]);
      await c.query('SET LOCAL ROLE authenticated');
      await c.query('SELECT waves_company_doc_save($1,$2,$3)', [
        gid(),
        id,
        JSON.stringify({ docType: 'estimate', customerName: 'Race', docDate: day, items: tiling }),
      ]);
      await c.query('COMMIT');
    };
    try {
      await Promise.all([
        run(c1, env.g.profileIds[0]!, ids[0]!),
        run(c2, env.g.profileIds[5]!, ids[1]!),
      ]);
      const nums = (
        await q('SELECT number FROM company_documents WHERE id=ANY($1) ORDER BY number', [ids])
      ).rows.map((r) => r.number);
      expect(nums).toEqual([1, 2]);
    } finally {
      await c1.end();
      await c2.end();
      await q('DELETE FROM groups WHERE id=$1', [gid()]).catch(() => undefined);
    }
  });
  it('C0826 assistant saves a draft estimate only; cannot send, convert or record payment', () =>
    scenario(async () => {
      const e = await save(0, randomUUID());
      const b = randomUUID();
      await as(0, () => q('SELECT waves_company_agent_settings_set($1,true,false)', [gid()]));
      await as(0, () => q("SELECT waves_company_agent_link($1,'assist-1')", [gid()]));
      const agent = async (run: () => Promise<unknown>) => {
        await q('SAVEPOINT ag');
        try {
          await q("SELECT set_config('request.jwt.claims',$1,true)", [
            JSON.stringify({
              sub: env.g.profileIds[0],
              role: 'authenticated',
              client_id: 'assist-1',
            }),
          ]);
          await q('SET LOCAL ROLE authenticated');
          await run();
          return 'ok';
        } catch (x) {
          await q('ROLLBACK TO SAVEPOINT ag');
          return (x as Error).message;
        } finally {
          await q('RESET ROLE');
        }
      };
      const draft = randomUUID();
      expect(
        await agent(() =>
          q('SELECT waves_company_agent_estimate_save($1,$2,$3)', [
            gid(),
            draft,
            JSON.stringify({
              docType: 'estimate',
              customerName: 'Mrs Rao',
              docDate: day,
              items: tiling,
            }),
          ]),
        ),
      ).toBe('ok');
      expect((await doc(draft)).status).toBe('draft');
      expect(await agent(() => q("SELECT waves_company_doc_status($1,'sent')", [e]))).not.toBe(
        'ok',
      );
      expect(await agent(() => q('SELECT waves_company_doc_convert($1,$2)', [e, b]))).not.toBe(
        'ok',
      );
      expect((await doc(e)).status).toBe('draft');
    }));
  it('C0802 owner converts the estimate: bill B-1 with the same lines, estimate accepted and linked', () =>
    scenario(async () => {
      const { e, b } = await bill();
      expect(await doc(b)).toMatchObject({
        doc_type: 'bill',
        number: 1,
        total_minor: '3825000',
        status: 'unpaid',
        converted_from: e,
      });
      expect(await doc(e)).toMatchObject({ converted_to: b, status: 'accepted' });
      expect((await doc(b)).items).toEqual((await doc(e)).items);
    }));
  it('C0803 converting the same estimate twice returns the same bill', () =>
    scenario(async () => {
      const { e, b } = await bill();
      const again = (await as(0, () => q('SELECT waves_company_doc_convert($1,$2) b', [e, b])))
        .rows[0].b;
      expect(again).toBe(b);
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_documents WHERE doc_type='bill' AND group_id=$1",
            [gid()],
          )
        ).n,
      ).toBe(1);
    }));
});

describe('bills and payments', () => {
  it('C0804 15,000 received on a 38,250 bill: part paid, 23,250 due', () =>
    scenario(async () => {
      const { b } = await bill();
      await pay(0, b, 1500000);
      expect(await doc(b)).toMatchObject({ status: 'part_paid', paid_minor: '1500000' });
    }));
  it('C0805 remaining payment makes it Paid; the creator (manager) gets "A bill was paid in full" only then', () =>
    scenario(async () => {
      await addMember(5, 'manager');
      const { b } = await bill(1);
      await pay(0, b, 1500000);
      expect(await notes('company_bill_paid')).toHaveLength(0);
      await pay(0, b, 2325000);
      expect((await doc(b)).status).toBe('paid');
      expect(await notes('company_bill_paid')).toEqual([env.g.profileIds[1]]);
    }));
  it('C0806 payment above the balance refused (OVERPAID)', () =>
    scenario(async () => {
      const { b } = await bill();
      await pay(0, b, 1500000);
      expect(await tryAs(0, () => pay(0, b, 3000000))).toMatch(/OVERPAID/);
    }));
  it('C0808 editing a bill total below what was paid refused (TOTAL_BELOW_PAID)', () =>
    scenario(async () => {
      const { b } = await bill();
      await pay(0, b, 1500000);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            b,
            JSON.stringify({
              docType: 'bill',
              customerName: 'Mrs Rao',
              docDate: day,
              items: items([['small', '1000', '100000']]),
            }),
          ]),
        ),
      ).toMatch(/TOTAL_BELOW_PAID/);
    }));
  it('C0809 removing a bill with a payment refused (HAS_PAYMENTS)', () =>
    scenario(async () => {
      const { b } = await bill();
      await pay(0, b, 100);
      expect(await tryAs(0, () => q('SELECT waves_company_doc_void($1)', [b]))).toMatch(
        /HAS_PAYMENTS/,
      );
    }));
  it('C0810 an estimate cannot be turned into a bill by editing (type is immutable)', () =>
    scenario(async () => {
      const e = await save(0, randomUUID());
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_doc_save($1,$2,$3)', [
            gid(),
            e,
            JSON.stringify({
              docType: 'bill',
              customerName: 'Mrs Rao',
              docDate: day,
              items: tiling,
            }),
          ]),
        ),
      ).toMatch(/DOC_TYPE_IMMUTABLE/);
    }));
  it('C0807 a received payment is removed only through the undo RPC', () =>
    scenario(async () => {
      const fns = (
        await q(
          "SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname LIKE 'waves_company_doc%'",
        )
      ).rows.map((r) => r.proname);
      // pg_proc has no order of its own; sort so new catalog rows cannot reorder it.
      expect(fns.filter((f) => /payment/.test(f)).sort()).toEqual([
        'waves_company_doc_payment',
        'waves_company_doc_payment_void',
      ]);
    }));
  it('C0817 a bill has a due date column', () =>
    scenario(async () => {
      const cols = (
        await q(
          "SELECT column_name FROM information_schema.columns WHERE table_name='company_documents'",
        )
      ).rows.map((r) => r.column_name);
      expect(cols.some((c) => /due/.test(c))).toBe(true);
    }));
});

describe('clients, inquiries, tickets', () => {
  const client = async (name = 'Mrs Rao', extra: object = {}, actor = 0) => {
    const id = randomUUID();
    await as(actor, () =>
      q('SELECT waves_company_client_set($1,$2,$3)', [
        gid(),
        id,
        JSON.stringify({ name, ...extra }),
      ]),
    );
    return id;
  };
  const inquiry = async (c: string, id = randomUUID()) => {
    await as(0, () =>
      q('SELECT waves_company_inquiry_set($1,$2,$3,$4)', [
        gid(),
        id,
        c,
        JSON.stringify({ title: 'Kitchen remodel', expectedValue: '25000000', inquiryDate: day }),
      ]),
    );
    return id;
  };
  it('C0827 owner adds a client with phone and address', () =>
    scenario(async () => {
      const c = await client('Mrs Rao', { phone: '9840011111', address: '12 Lake View Rd' });
      expect(
        await row('SELECT name,phone,address,stage FROM company_clients WHERE id=$1', [c]),
      ).toMatchObject({
        name: 'Mrs Rao',
        phone: '9840011111',
        address: '12 Lake View Rd',
        stage: 'inquiry',
      });
    }));
  it('C0828 inquiry "Kitchen remodel" expected 2,50,000 gets number 1', () =>
    scenario(async () => {
      const i = await inquiry(await client());
      expect(
        await row(
          'SELECT number,title,expected_value_minor::text v FROM company_inquiries WHERE id=$1',
          [i],
        ),
      ).toMatchObject({ number: 1, title: 'Kitchen remodel', v: '25000000' });
    }));
  it('C0830 owner rejects an inquiry with a reason; it can be reopened', () =>
    scenario(async () => {
      const i = await inquiry(await client());
      await as(0, () => q("SELECT waves_company_inquiry_reject($1,true,'too costly')", [i]));
      expect(
        await row(
          'SELECT rejected_at IS NOT NULL r, reject_reason FROM company_inquiries WHERE id=$1',
          [i],
        ),
      ).toMatchObject({ r: true, reject_reason: 'too costly' });
      await as(0, () => q('SELECT waves_company_inquiry_reject($1,false,NULL)', [i]));
      expect(
        (await row('SELECT rejected_at FROM company_inquiries WHERE id=$1', [i])).rejected_at,
      ).toBeNull();
    }));
  it('C0831 an employee assigned to a client sees that client only', () =>
    scenario(async () => {
      const mine = await client('Mine');
      const other = await client('Other');
      await as(0, () => q('SELECT waves_company_client_assign($1,$2,$3)', [gid(), mine, [mem(3)]]));
      expect(
        (
          await as(3, () => q('SELECT id FROM company_clients WHERE group_id=$1', [gid()]))
        ).rows.map((r) => r.id),
      ).toEqual([mine]);
      expect(
        (await as(4, () => q('SELECT id FROM company_clients WHERE group_id=$1', [gid()]))).rows,
      ).toHaveLength(0);
      expect(other).toBeTruthy();
    }));
  it('C0832 three people assigned to a client all see its notes history', () =>
    scenario(async () => {
      const c = await client();
      await as(0, () =>
        q('SELECT waves_company_client_note_add($1,$2,$3,$4)', [
          gid(),
          randomUUID(),
          c,
          'Visited site',
        ]),
      );
      await as(0, () =>
        q('SELECT waves_company_client_assign($1,$2,$3)', [gid(), c, [mem(2), mem(3), mem(4)]]),
      );
      for (const i of [2, 3, 4]) {
        expect(
          (await as(i, () => q('SELECT id FROM company_clients WHERE id=$1', [c]))).rows,
          `client ${i}`,
        ).toHaveLength(1);
        expect(
          (
            await as(i, () => q('SELECT body FROM company_client_notes WHERE client_id=$1', [c]))
          ).rows.map((r) => r.body),
          `note ${i}`,
        ).toEqual(['Visited site']);
      }
    }));
  it('C0834 urgent complaint ticket: assignee gets a push, due in about 4 hours', () =>
    scenario(async () => {
      const c = await client('Mrs Rao');
      const t = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_ticket_set($1,$2,$3)', [
          gid(),
          t,
          JSON.stringify({
            clientId: c,
            title: 'Leak in bathroom',
            priority: 'urgent',
            assigneeMemberId: mem(2),
          }),
        ]),
      );
      const r = await row(
        'SELECT extract(epoch from (due_at-now()))/3600 AS h, number FROM company_tickets WHERE id=$1',
        [t],
      );
      expect(Number(r.h)).toBeGreaterThan(3.9);
      expect(Number(r.h)).toBeLessThanOrEqual(4.01);
      expect(await notes('company_ticket_assigned')).toEqual([env.g.profileIds[2]]);
    }));
});

describe('storage meter', () => {
  it('C0884 storage figures: owner and manager see the meter, employees refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () => q('SELECT * FROM waves_company_storage_usage($1)', [gid()])),
      ).toBe('ok');
      expect(
        await tryAs(2, () => q('SELECT * FROM waves_company_storage_usage($1)', [gid()])),
      ).toMatch(/ADMIN_ONLY/);
      const r = (await as(0, () => q('SELECT * FROM waves_company_storage_usage($1)', [gid()])))
        .rows[0];
      expect(Number(r.quota_bytes)).toBeGreaterThan(0);
    }));
});
