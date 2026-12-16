// Catalogue area D: multi-user concurrency (C1012-C1042). Real parallel connections: each `par` call is its own
// committed transaction as a given profile. Fresh group per test (harness beforeEach); data is left in the test DB.
// Owner 0, manager 1, employee 2 (team of 1), Raju 3, 4; addMember(5,'admin') = second owner.
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { describe, expect, it } from 'vitest';
import { connect } from './helpers';
import { ucEnv } from './company-uc-harness';

const { env, q, row, tryAs, as, entry, approvalsOn, addMember, addVendor } = ucEnv();
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const M = (i: number) => env.g.memberIds[i]!;

/** Run fn in its own committed transaction as profile i; resolves 'ok' or the error message. */
const par = async (
  i: number,
  fn: (c: Client) => Promise<unknown>,
  extraClaims: object = {},
): Promise<string> => {
  const c = await connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: env.g.profileIds[i], role: 'authenticated', ...extraClaims }),
    ]);
    await c.query('SET LOCAL ROLE authenticated');
    await fn(c);
    await c.query('COMMIT');
    return 'ok';
  } catch (e) {
    await c.query('ROLLBACK').catch(() => undefined);
    return (e as Error).message;
  } finally {
    await c.end();
  }
};
/** Committed setup on the shared connection. */
const commit = async <T>(fn: () => Promise<T>): Promise<T> => {
  await q('BEGIN');
  try {
    const out = await fn();
    await q('COMMIT');
    return out;
  } catch (e) {
    await q('ROLLBACK');
    throw e;
  }
};
const noDeadlock = (r: string[]) => expect(r.join('|')).not.toMatch(/deadlock|could not serialize/);
const claimsFor = async (member: string, n: number, actor = 2) =>
  commit(async () => {
    const out: { entryId: string; expectedVersion: number }[] = [];
    for (let i = 0; i < n; i++) {
      const id = await entry(actor, member, 'expense', { amount: '1000', occurredOn: day(-1) });
      out.push({
        entryId: id,
        expectedVersion: (await row('SELECT version FROM company_entries WHERE id=$1', [id]))
          .version,
      });
    }
    return out;
  });
const reimb = (c: Client, member: string, claims: object[], total: string) =>
  c.query('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
    env.g.groupId,
    randomUUID(),
    member,
    JSON.stringify(claims),
    '[]',
    day(0),
    day(0),
    total,
    null,
  ]);

describe('concurrent writes', () => {
  it('C1012 two bulk reimbursements of the same worker: one payment, claims covered once', async () => {
    const claims = await claimsFor(M(2), 2);
    const r = await Promise.all([
      par(0, (c) => reimb(c, M(2), claims, '2000')),
      par(1, (c) => reimb(c, M(2), claims, '2000')),
    ]);
    noDeadlock(r);
    const n = (
      await row(
        "SELECT count(*)::int n FROM company_entries WHERE member_id=$1 AND entry_kind='reimbursement' AND reimbursement_details IS NOT NULL",
        [M(2)],
      )
    ).n;
    expect(n).toBe(1);
    expect(
      (
        await row(
          "SELECT sum(amount)::text s FROM company_entries WHERE member_id=$1 AND entry_kind='reimbursement'",
          [M(2)],
        )
      ).s,
    ).toBe('2000');
  });
  it('C1013 two owners pay wages for the same week: one run, the other refused for overlap', async () => {
    await commit(() => addMember(5, 'admin'));
    const run = (c: Client) =>
      c.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
        env.g.groupId,
        randomUUID(),
        day(-14),
        day(-8),
        day(-7),
        JSON.stringify([
          {
            paymentEntryId: randomUUID(),
            memberId: M(3),
            calcMode: 'typed',
            fixedMinor: '60000',
            claimIds: [],
            expectedGrossMinor: '60000',
            expectedRecoveryMinor: '0',
            expectedNetMinor: '60000',
          },
        ]),
      ]);
    const r = await Promise.all([par(0, run), par(5, run)]);
    noDeadlock(r);
    expect(
      (
        await row(
          "SELECT count(*)::int n FROM company_entries WHERE member_id=$1 AND entry_kind='wage_payment' AND deleted_at IS NULL",
          [M(3)],
        )
      ).n,
    ).toBe(1);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
  });
  it('C1014 two owners pay the same vendor 20,000 on a 22,000 balance: second refused as overpayment', async () => {
    await commit(() => addMember(5, 'admin'));
    const v = await commit(() => addVendor());
    await commit(() =>
      as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'bill',
          JSON.stringify({ amount: '2200000', occurredOn: day(-2) }),
        ]),
      ),
    );
    const pay = (c: Client) =>
      c.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        randomUUID(),
        v,
        'payment',
        JSON.stringify({ amount: '2000000', occurredOn: day(-1) }),
      ]);
    const r = await Promise.all([par(0, pay), par(5, pay)]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(r.join('|')).toMatch(/OVERPAYMENT/);
  });
  it('C1015 two owners take the next receipt number at once: numbers unique', async () => {
    await commit(() => addMember(5, 'admin'));
    const v = await commit(() => addVendor());
    await commit(() =>
      as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'bill',
          JSON.stringify({ amount: '1000000', occurredOn: day(-2) }),
        ]),
      ),
    );
    const pay = (c: Client) =>
      c.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        randomUUID(),
        v,
        'payment',
        JSON.stringify({ amount: '1000', occurredOn: day(-1) }),
      ]);
    const r = await Promise.all([par(0, pay), par(5, pay)]);
    expect(r).toEqual(['ok', 'ok']);
    const nums = (
      await q(
        "SELECT receipt_no FROM company_vendor_entries WHERE vendor_id=$1 AND kind='payment'",
        [v],
      )
    ).rows.map((x) => x.receipt_no);
    expect(new Set(nums).size).toBe(2);
    expect(nums.every((x) => x !== null)).toBe(true);
  });
  it('C1016 two owners take the next estimate number at once: unique numbers', async () => {
    await commit(() => addMember(5, 'admin'));
    const save = (c: Client) =>
      c.query('SELECT waves_company_doc_save($1,$2,$3)', [
        env.g.groupId,
        randomUUID(),
        JSON.stringify({
          docType: 'estimate',
          customerName: 'Lakshmi',
          docDate: day(0),
          items: [{ description: 'Wiring', qtyMilli: '1000', rateMinor: '1000' }],
        }),
      ]);
    const r = await Promise.all([par(0, save), par(5, save)]);
    expect(r).toEqual(['ok', 'ok']);
    const nums = (
      await q('SELECT number FROM company_documents WHERE group_id=$1', [env.g.groupId])
    ).rows.map((x) => x.number);
    expect(new Set(nums).size).toBe(2);
  });
  it('C1017 two owners take the next order number at once: unique numbers', async () => {
    await commit(() => addMember(5, 'admin'));
    const v = await commit(() => addVendor());
    const set = (c: Client) =>
      c.query('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
        env.g.groupId,
        randomUUID(),
        v,
        JSON.stringify({ items: [{ name: 'Cement', qty: '1', unit: 'bags', unitPrice: '100' }] }),
      ]);
    const r = await Promise.all([par(0, set), par(5, set)]);
    expect(r).toEqual(['ok', 'ok']);
    const nums = (
      await q('SELECT order_no FROM company_vendor_orders WHERE group_id=$1', [env.g.groupId])
    ).rows.map((x) => x.order_no);
    expect(new Set(nums).size).toBe(2);
  });
  it('C1018 two owners take the next task number at once: unique numbers', async () => {
    await commit(() => addMember(5, 'admin'));
    const set = (c: Client) =>
      c.query('SELECT waves_company_work_set($1,$2,$3,$4,$5,NULL,$6,NULL,NULL)', [
        env.g.groupId,
        randomUUID(),
        M(3),
        day(0),
        'Task',
        'todo',
      ]);
    const r = await Promise.all([par(0, set), par(5, set)]);
    expect(r).toEqual(['ok', 'ok']);
    const nums = (
      await q('SELECT seq FROM company_work_tasks WHERE group_id=$1', [env.g.groupId])
    ).rows.map((x) => x.seq);
    expect(new Set(nums).size).toBe(2);
  });
  it('C1019 owner removes Raju while Raju saves an expense: expense lands before removal or is refused, no half state', async () => {
    for (let round = 0; round < 3; round++) {
      await commit(async () => {
        await q('DELETE FROM company_entries WHERE group_id=$1', [env.g.groupId]);
        await q('UPDATE group_members SET left_at=NULL,removed_at=NULL WHERE id=$1', [M(3)]);
      });
      const id = randomUUID();
      const r = await Promise.all([
        par(0, (c) => c.query('SELECT waves_remove_member($1)', [M(3)])),
        par(3, (c) =>
          c.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            id,
            M(3),
            'expense',
            JSON.stringify({ amount: '100', occurredOn: day(-1) }),
          ]),
        ),
      ]);
      noDeadlock(r);
      const saved = (await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [id])).n;
      expect(saved === 1).toBe(r[1] === 'ok');
      expect(
        (await row('SELECT removed_at IS NOT NULL g FROM group_members WHERE id=$1', [M(3)])).g,
      ).toBe(true);
    }
  });
  it('C1020 owner ends a manager employment while she pays wages: one refused cleanly or both land consistently', async () => {
    await commit(() => as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [M(2)])));
    const line = {
      paymentEntryId: randomUUID(),
      memberId: M(3),
      calcMode: 'typed',
      fixedMinor: '60000',
      claimIds: [],
      expectedGrossMinor: '60000',
      expectedRecoveryMinor: '0',
      expectedNetMinor: '60000',
    };
    const r = await Promise.all([
      par(0, (c) =>
        c.query('SELECT waves_company_employment_set($1,$2,false,$3,NULL,false,NULL)', [
          env.g.groupId,
          M(1),
          day(0),
        ]),
      ),
      par(1, (c) =>
        c.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(-14),
          day(-8),
          day(-7),
          JSON.stringify([line]),
        ]),
      ),
    ]);
    noDeadlock(r);
    // the manager has no team, so her wage run for Raju is refused either way; employment end must succeed or be refused with a business error
    expect(r[1]).not.toBe('ok');
    expect(r[0] === 'ok' || /^[A-Z_]+/.test(r[0])).toBe(true);
  });
  it('C1021 manager demoted (team moved away first) then approves a claim: refused', async () => {
    await commit(async () => {
      await approvalsOn();
      const id = await entry(2, M(2), 'expense', { amount: '500', occurredOn: day(-1) });
      await as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [M(2)]));
      await as(0, () => q("SELECT waves_set_member_role($1,'member')", [M(1)]));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v]),
        ),
      ).toMatch(/ADMIN_ONLY/);
    });
  });
  it('C1022 Raju moved from Selvi to Kumar, then Selvi approves his claim: refused', async () => {
    await commit(async () => {
      await approvalsOn();
      await addMember(5, 'manager');
      const id = await entry(2, M(2), 'expense', { amount: '500', occurredOn: day(-1) });
      await as(0, () => q('SELECT waves_company_member_assign($1,$2,NULL)', [M(2), M(5)]));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v]),
        ),
      ).toMatch(/ADMIN_ONLY/);
    });
  });
  it('C1025 two phones attach the 10th photo at once: one succeeds, one gets the limit', async () => {
    const e = await commit(() => entry(3, M(3), 'expense', { amount: '100', occurredOn: day(-1) }));
    const mk = async () => {
      const att = randomUUID();
      const path = `${e}/${att}/${randomUUID()}.jpg`;
      await q(`SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
        env.g.profileIds[3],
        env.g.groupId,
        path,
      ]);
      await q(`SELECT waves_storage_record($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
        env.g.profileIds[3],
        env.g.groupId,
        path,
      ]);
      return { att, path };
    };
    for (let i = 0; i < 9; i++) {
      const { att, path } = await mk();
      await commit(() =>
        as(3, () => q('SELECT waves_attach_company_entry_image($1,$2,$3)', [e, path, att])),
      );
    }
    const a = await mk();
    const b = await mk();
    const r = await Promise.all([
      par(3, (c) =>
        c.query('SELECT waves_attach_company_entry_image($1,$2,$3)', [e, a.path, a.att]),
      ),
      par(3, (c) =>
        c.query('SELECT waves_attach_company_entry_image($1,$2,$3)', [e, b.path, b.att]),
      ),
    ]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(r.join('|')).toMatch(/ATTACHMENT_LIMIT/);
    expect(
      (
        await row(
          'SELECT count(*)::int n FROM company_entry_attachments WHERE entry_id=$1 AND deleted_at IS NULL',
          [e],
        )
      ).n,
    ).toBe(10);
  });
  it('C1026 two approvers approve leave for the same days: one decision stands', async () => {
    const id = randomUUID();
    // The worker was added today, and anyone who joins after the 15th earns leave from the next month, so on
    // the 16th-31st they have no casual balance yet and both approvals were refused. Give them a joining date
    // on the 1st of last month: at least two days earned before day(3), whatever today is.
    const now = new Date();
    const joinedOn = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1))
      .toISOString()
      .slice(0, 10);
    await commit(() =>
      as(0, () =>
        q('SELECT waves_company_dates_set($1,$2,NULL,NULL,$3,false)', [
          env.g.groupId,
          M(2),
          joinedOn,
        ]),
      ),
    );
    await commit(() =>
      as(2, () =>
        q('SELECT waves_company_leave_set($1,$2,$3,$4,$4,false,$5,NULL)', [
          env.g.groupId,
          id,
          M(2),
          day(3),
          'casual',
        ]),
      ),
    );
    const ok = (c: Client) =>
      c.query('SELECT waves_company_leave_decide($1,$2,true,NULL)', [env.g.groupId, id]);
    const r = await Promise.all([par(0, ok), par(1, ok)]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok').length).toBeGreaterThanOrEqual(1);
    expect((await row('SELECT status FROM company_leave WHERE id=$1', [id])).status).toBe(
      'approved',
    );
    // a conflicting second decision is refused as "already decided"
    await commit(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_leave_decide($1,$2,false,NULL)', [env.g.groupId, id]),
        ),
      ).toMatch(/already decided/);
    });
  });
  it('C1027 vendor marks received while the owner voids the payment: void wins', async () => {
    await q('BEGIN');
    const v = await addVendor();
    await q('DELETE FROM group_members WHERE id=$1', [M(4)]);
    const inv = await (async () => {
      await as(0, () => q('SELECT waves_company_vendor_invite($1)', [v]));
      return (
        await row('SELECT id FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL', [v])
      ).id as string;
    })();
    await q('SELECT waves_join_via_invite($1,$2)', [inv, env.g.profileIds[4]]);
    const bill = randomUUID();
    const pay = randomUUID();
    await as(0, () =>
      q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        bill,
        v,
        'bill',
        JSON.stringify({ amount: '1000', occurredOn: day(-3) }),
      ]),
    );
    await as(0, () =>
      q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        pay,
        v,
        'payment',
        JSON.stringify({ amount: '500', occurredOn: day(-1) }),
      ]),
    );
    await q('COMMIT');
    const r = await Promise.all([
      par(0, (c) => c.query("SELECT waves_company_vendor_entry_void($1,'wrong')", [pay])),
      par(4, (c) => c.query('SELECT waves_company_vendor_entry_received($1,true)', [pay])),
    ]);
    noDeadlock(r);
    expect(
      (await row('SELECT deleted_at IS NOT NULL d FROM company_vendor_entries WHERE id=$1', [pay]))
        .d,
    ).toBe(true);
    expect(r[0]).toBe('ok');
  });
  it('C1028 estimate converted then edited: bill keeps converted totals', async () => {
    await commit(async () => {
      const est = randomUUID();
      const bill = randomUUID();
      const doc = (rate: string) =>
        JSON.stringify({
          docType: 'estimate',
          customerName: 'L',
          docDate: day(0),
          items: [{ description: 'W', qtyMilli: '1000', rateMinor: rate }],
        });
      await as(0, () =>
        q('SELECT waves_company_doc_save($1,$2,$3)', [env.g.groupId, est, doc('1000')]),
      );
      await as(0, () => q("SELECT waves_company_doc_status($1,'sent')", [est]));
      await as(0, () => q('SELECT waves_company_doc_convert($1,$2)', [est, bill]));
      const edit = await tryAs(0, () =>
        q('SELECT waves_company_doc_save($1,$2,$3)', [env.g.groupId, est, doc('9999')]),
      );
      const b = await row('SELECT total_minor::text t FROM company_documents WHERE id=$1', [bill]);
      expect(b.t).toBe('1000');
      expect(typeof edit).toBe('string'); // refused or applied to the estimate only; the bill is untouched either way
    });
  });
  it('C1029 two phones record payment on the same bill: each its own id, overpay refused', async () => {
    await commit(() => addMember(5, 'admin'));
    const bill = randomUUID();
    await commit(async () => {
      const est = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_doc_save($1,$2,$3)', [
          env.g.groupId,
          est,
          JSON.stringify({
            docType: 'estimate',
            customerName: 'L',
            docDate: day(0),
            items: [{ description: 'W', qtyMilli: '1000', rateMinor: '1000000' }],
          }),
        ]),
      );
      await as(0, () => q("SELECT waves_company_doc_status($1,'sent')", [est]));
      await as(0, () => q('SELECT waves_company_doc_convert($1,$2)', [est, bill]));
    });
    const pay = (c: Client) =>
      c.query('SELECT waves_company_doc_payment($1,$2,$3,$4)', [
        bill,
        randomUUID(),
        '600000',
        day(0),
      ]);
    const r = await Promise.all([par(0, pay), par(5, pay)]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
    expect(r.join('|')).toMatch(/OVERPAID/);
  });
  it('C1035 last owner and co-owner leave at once: one owner always stays', async () => {
    await commit(() => addMember(5, 'admin'));
    const leave = (m: string) => (c: Client) =>
      c.query('UPDATE group_members SET left_at=now() WHERE id=$1', [m]);
    const r = await Promise.all([par(0, leave(M(0))), par(5, leave(M(5)))]);
    noDeadlock(r);
    const live = (
      await row(
        "SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND role='admin' AND left_at IS NULL AND removed_at IS NULL",
        [env.g.groupId],
      )
    ).n;
    expect(live).toBeGreaterThanOrEqual(1);
  });
  it('C1036 employee ID race on two phones: one wins, the other refused', async () => {
    const set = (m: string) => (c: Client) =>
      c.query('SELECT waves_company_employee_id_set($1,$2,$3)', [env.g.groupId, m, 'E-100']);
    await commit(() => addMember(5, 'admin'));
    const r = await Promise.all([par(0, set(M(3))), par(5, set(M(4)))]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
  });
  it('C1037 leave type with the same name created on two phones: second refused', async () => {
    await commit(() => addMember(5, 'admin'));
    const mk = (c: Client) =>
      c.query('SELECT waves_company_leave_type_set($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)', [
        env.g.groupId,
        randomUUID(),
        'Study leave',
        '0',
        false,
        null,
        null,
        true,
        false,
        true,
      ]);
    const r = await Promise.all([par(0, mk), par(5, mk)]);
    noDeadlock(r);
    expect(r.filter((x) => x === 'ok')).toHaveLength(1);
  });
  it('C1040 pool return and pool adjustment land together: balance is the sum', async () => {
    await commit(() => addMember(5, 'admin'));
    await commit(() =>
      as(0, () =>
        q("SELECT waves_company_pool_post($1,$2,$3,'allocation',1000000,NULL,$4,NULL)", [
          env.g.groupId,
          randomUUID(),
          M(1),
          day(-3),
        ]),
      ),
    );
    const r = await Promise.all([
      par(0, (c) =>
        c.query("SELECT waves_company_pool_post($1,$2,$3,'pool_return',200000,NULL,$4,'back')", [
          env.g.groupId,
          randomUUID(),
          M(1),
          day(-1),
        ]),
      ),
      par(5, (c) =>
        c.query(
          "SELECT waves_company_pool_post($1,$2,$3,'pool_adjustment',-50000,NULL,$4,'short')",
          [env.g.groupId, randomUUID(), M(1), day(-1)],
        ),
      ),
    ]);
    expect(r).toEqual(['ok', 'ok']);
    const b = await commit(
      async () =>
        (await as(0, () => q('SELECT waves_company_pool_balance($1,$2) b', [env.g.groupId, M(1)])))
          .rows[0].b,
    );
    expect(b.balance).toBe('750000');
  });
  it('C1041 slot lapses before a wage run: run refused, company read-only', async () => {
    await commit(async () => {
      await q('UPDATE groups SET slot_lapsed_at=now() WHERE id=$1', [env.g.groupId]);
      const line = {
        paymentEntryId: randomUUID(),
        memberId: M(3),
        calcMode: 'typed',
        fixedMinor: '60000',
        claimIds: [],
        expectedGrossMinor: '60000',
        expectedRecoveryMinor: '0',
        expectedNetMinor: '60000',
      };
      const out = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(-14),
          day(-8),
          day(-7),
          JSON.stringify([line]),
        ]),
      );
      expect(out).toMatch(/COMPANY_BLOCKED|SLOT|LAPSE/);
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM company_entries WHERE entry_kind=$1 AND group_id=$2',
            ['wage_payment', env.g.groupId],
          )
        ).n,
      ).toBe(0);
      const seen = await as(0, () => q('SELECT id FROM groups WHERE id=$1', [env.g.groupId]));
      expect(seen.rows).toHaveLength(1);
    });
  });
  it('C1034 worker stolen phone forgotten by the owner: that session loses the company', async () => {
    // Leave the DB as found: a stray auth.sessions or two-step group changes what later suites (company-two-step) see.
    const hadAuth = (await q("SELECT to_regclass('auth.sessions') t")).rows[0].t !== null;
    await commit(async () => {
      await q('CREATE SCHEMA IF NOT EXISTS auth');
      await q('CREATE TABLE IF NOT EXISTS auth.sessions (id uuid PRIMARY KEY, user_id uuid)');
      const sid = randomUUID();
      await q('INSERT INTO auth.sessions(id,user_id) VALUES($1,$2)', [sid, env.g.profileIds[3]]);
      await q(
        "INSERT INTO two_step_sessions(session_id,profile_id,kind,device_id) VALUES($1,$2,'phone','stolen')",
        [sid, env.g.profileIds[3]],
      );
      await q("INSERT INTO device_sessions(profile_id,device_id) VALUES($1,'stolen')", [
        env.g.profileIds[3],
      ]);
      await q('UPDATE groups SET require_two_step=true WHERE id=$1', [env.g.groupId]);
      const ok = async () => {
        await q('SAVEPOINT s');
        await q("SELECT set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: env.g.profileIds[3], role: 'authenticated', session_id: sid }),
        ]);
        await q('SET LOCAL ROLE authenticated');
        const r = (await q('SELECT waves_two_step_ok($1) ok', [env.g.groupId])).rows[0]
          .ok as boolean;
        await q('RESET ROLE');
        await q('ROLLBACK TO SAVEPOINT s');
        return r;
      };
      expect(await ok()).toBe(true);
      await q(
        "UPDATE device_sessions SET revoked_at=now() WHERE profile_id=$1 AND device_id='stolen'",
        [env.g.profileIds[3]],
      );
      expect(await ok()).toBe(false);
      await q('UPDATE groups SET require_two_step=false WHERE id=$1', [env.g.groupId]);
      if (!hadAuth) await q('DROP TABLE auth.sessions');
    });
  });
  it('C1042 storage pack ends while a photo uploads: upload refused, existing files stay', async () => {
    const e = await commit(() => entry(3, M(3), 'expense', { amount: '100', occurredOn: day(-1) }));
    const p1 = `${e}/${randomUUID()}/${randomUUID()}.jpg`;
    await q(`SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
      env.g.profileIds[3],
      env.g.groupId,
      p1,
    ]);
    await q(`SELECT waves_storage_record($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
      env.g.profileIds[3],
      env.g.groupId,
      p1,
    ]);
    await q('UPDATE company_plans SET storage_quota_bytes=100 WHERE group_id=$1', [env.g.groupId]);
    const p2 = `${e}/${randomUUID()}/${randomUUID()}.jpg`;
    await expect(
      q(`SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
        env.g.profileIds[3],
        env.g.groupId,
        p2,
      ]),
    ).rejects.toThrow(/STORAGE_CAP/);
    expect((await row('SELECT count(*)::int n FROM storage_objects WHERE path=$1', [p1])).n).toBe(
      1,
    );
  });
});
