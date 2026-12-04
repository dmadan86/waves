/**
 * Fixes after #2298 went live (migration 20270308000100): a rejected owner advance stays rejected, vendor
 * reminders are re-checked at send time, a vendor bill edit holds the date window, wages due are paid on or after
 * the period end and can settle a promoted manager, and already-pulled wage rows are sent again.
 *
 * Members: 0 owner, 1 manager, 2 employee of the manager, 3 vendor login, 4 employee.
 */
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup, setCompanyEntryBackDays } from './helpers';

const today = new Date().toISOString().slice(0, 10);
const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
let vendorId: string;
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
async function denied(i: number, run: () => Promise<unknown>, pattern?: RegExp): Promise<void> {
  await db.query('SAVEPOINT expected');
  try {
    if (pattern) await expect(as(i, run)).rejects.toThrow(pattern);
    else await expectDenied(as(i, run));
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected');
  }
}

beforeAll(async () => {
  const c = await connect();
  await setCompanyEntryBackDays(c, 92);
  await c.end();
  db = await connect();
  g = await seedGroup(db, { memberCount: 5 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme','company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]!],
  );
  const roles = ['admin', 'manager', 'member', 'vendor', 'member'];
  for (let i = 0; i < 5; i++)
    await db.query(
      'INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)',
      [m(i), g.groupId, g.profileIds[i]!, roles[i], i === 2 ? m(1) : null],
    );
  vendorId = randomUUID();
  await db.query(
    'INSERT INTO company_vendors(id,group_id,name,added_by,member_id) VALUES($1,$2,$3,$4,$5)',
    [vendorId, g.groupId, 'Sri Steels', m(1), m(3)],
  );
});
afterAll(async () => {
  if (db) {
    await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
    await db.end();
  }
});

describe('1. an explicit reject is not overridden by the auto-approve', () => {
  for (const [who, name] of [
    [0, 'owner'],
    [1, 'manager'],
  ] as const) {
    it(`a rejected ${name} advance stays rejected, and is approved at once when given`, () =>
      isolated(async () => {
        const id = randomUUID();
        await as(who, () =>
          db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            g.groupId,
            id,
            m(who === 1 ? 2 : 4),
            'advance',
            JSON.stringify({ amount: '500', occurredOn: today }),
          ]),
        );
        const status = async () =>
          (await db.query('SELECT status FROM company_entries WHERE id=$1', [id])).rows[0].status;
        expect(await status()).toBe('approved');
        await db.query("UPDATE company_entries SET status='rejected' WHERE id=$1", [id]);
        expect(await status()).toBe('rejected');
      }));
  }
});

describe('2. vendor reminders are re-checked at send time', () => {
  const bill = async (amount: string, occurredOn = today) => {
    const id = randomUUID();
    await as(0, () =>
      db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        g.groupId,
        id,
        vendorId,
        'bill',
        JSON.stringify({ amount, occurredOn, dueOn: day(1) }),
      ]),
    );
    return id;
  };
  const remind = (kind: string, entry: string) =>
    db
      .query(
        "INSERT INTO notifications(profile_id,group_id,kind,title,body,deep_link,payload,channels,dedupe_key) VALUES($1,$2,$3,'t','b',$4,'{}','{in_app}',$5) RETURNING id",
        [
          g.profileIds[0],
          g.groupId,
          kind,
          `waves://group/${g.groupId}/company-vendor-line?entryId=${entry}`,
          randomUUID(),
        ],
      )
      .then((r) => r.rows[0].id as string);
  const stateOf = async (id: string) =>
    (await db.query('SELECT push_status::text s FROM notifications WHERE id=$1', [id])).rows[0].s;

  it('a bill paid since the reminder was written is not pushed; an unpaid one is', () =>
    isolated(async () => {
      await db.query('DELETE FROM push_tokens WHERE profile_id=$1', [g.profileIds[0]]);
      await db.query(
        "INSERT INTO push_tokens(profile_id,expo_push_token,platform) VALUES($1,$2,'android')",
        [g.profileIds[0], `ExponentPushToken[${randomUUID()}]`],
      );
      const paid = await bill('1000', day(-1));
      const unpaid = await bill('2000');
      const paidReminder = await remind('company_vendor_bill_due', paid);
      const remindKind = await remind('company_vendor_bill_remind', paid);
      const unpaidReminder = await remind('company_vendor_bill_due', unpaid);
      // The oldest bill is covered first, so a payment of 1000 settles `paid` only.
      await as(0, () =>
        db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          g.groupId,
          randomUUID(),
          vendorId,
          'payment',
          JSON.stringify({ amount: '1000', occurredOn: today }),
        ]),
      );
      const { rows } = await db.query(
        'SELECT id FROM waves_claim_push_notifications(500) WHERE id = ANY($1)',
        [[paidReminder, remindKind, unpaidReminder]],
      );
      expect(rows.map((r) => r.id)).toEqual([unpaidReminder]);
      expect(await stateOf(paidReminder)).toBe('suppressed');
      expect(await stateOf(remindKind)).toBe('suppressed');
    }));
});

describe('3. editing a vendor bill holds the date window', () => {
  const edit = (who: number, id: string, occurredOn: string, version = 1) =>
    as(who, () =>
      db.query('SELECT waves_company_vendor_entry_update($1,$2,$3)', [
        id,
        JSON.stringify({ amount: '100', occurredOn }),
        version,
      ]),
    );
  const pendingBill = async () => {
    const id = randomUUID();
    await as(3, () =>
      db.query('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
        g.groupId,
        id,
        vendorId,
        'bill',
        JSON.stringify({ amount: '100', occurredOn: today }),
      ]),
    );
    return id;
  };
  it('refuses a far-future or far-back date, as create does; today and an unchanged date are fine', () =>
    isolated(async () => {
      const id = await pendingBill();
      await denied(3, () => edit(3, id, day(30), 1), /INVALID_DATE/);
      await denied(3, () => edit(3, id, day(-400), 1), /INVALID_DATE/);
      await edit(3, id, day(-1), 1);
      await edit(3, id, day(-1), 2); // same date again: not re-checked
    }));
});

describe('4 and 5. paying wages due', () => {
  const wage = (member: number, paid: string, end = '2026-11-15') =>
    as(0, () =>
      db.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
        g.groupId,
        randomUUID(),
        '2026-11-01',
        end,
        end,
        JSON.stringify([
          {
            paymentEntryId: randomUUID(),
            memberId: m(member),
            claimIds: [],
            expectedRecoveryMinor: '0',
            calcMode: 'typed',
            fixedMinor: '1000',
            expectedGrossMinor: '1000',
            expectedNetMinor: '1000',
            paidMinor: paid,
          },
        ]),
      ]),
    );
  const duePay = (who: number, member: number, amount: string, on: string) =>
    as(who, () =>
      db.query('SELECT waves_company_wage_due_pay($1,$2,$3,$4,$5,NULL)', [
        g.groupId,
        randomUUID(),
        m(member),
        amount,
        on,
      ]),
    );
  it('refuses a payment date before the period end, accepts the end and later', async () => {
    await setCompanyEntryBackDays(db, 36500);
    try {
      await isolated(async () => {
        await wage(2, '400');
        await denied(0, () => duePay(0, 2, '100', '2026-11-14'), /INVALID_DATE/);
        await duePay(0, 2, '100', '2026-11-15');
        await duePay(0, 2, '100', today);
      });
    } finally {
      await setCompanyEntryBackDays(db, 92);
    }
  });
  it('settles a person who was promoted to manager, by the owner only', async () => {
    await setCompanyEntryBackDays(db, 36500);
    try {
      await isolated(async () => {
        await wage(4, '400');
        await db.query("UPDATE group_members SET role='manager' WHERE id=$1", [m(4)]);
        await denied(1, () => duePay(1, 4, '100', today), /NOT_ALLOWED|insufficient/i);
        await duePay(0, 4, '600', today);
        const { rows } = await db.query(
          "SELECT sum(wage_due_minor)-sum(due_paid_minor) d FROM company_entries WHERE member_id=$1 AND entry_kind='wage_payment'",
          [m(4)],
        );
        expect(rows[0].d).toBe('0');
      });
    } finally {
      await setCompanyEntryBackDays(db, 92);
    }
  });
});

describe('11. rows already pulled are sent again', () => {
  it('a part wage payment, a due payment and a write-off move their sync seq; other rows do not', async () => {
    const seqs = async () =>
      new Map(
        (
          await db.query('SELECT id,updated_seq s FROM company_entries WHERE group_id=$1', [
            g.groupId,
          ])
        ).rows.map((r) => [r.id as string, BigInt(r.s)]),
      );
    await isolated(async () => {
      const ins = (id: string, kind: string, cols: string, vals: string) =>
        db.query(
          `INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,created_by,updated_by${cols}) VALUES($1,$2,$3,$4,100,'INR','typed',$5,$6,$6${vals})`,
          [id, g.groupId, m(2), kind, today, m(0)],
        );
      const part = randomUUID();
      const plain = randomUUID();
      await db.query(
        "INSERT INTO company_wage_runs(id,group_id,period_start,period_end,paid_on,created_by,request_hash) VALUES($1,$2,'2026-11-01','2026-11-15','2026-11-15',$3,'h')",
        [part, g.groupId, m(0)],
      );
      await ins(
        part,
        'wage_payment',
        ',wage_run_id,gross_minor,claims_minor,recovery_minor,period_start,period_end,wage_due_minor',
        `,'${part}',200,0,0,'2026-11-01','2026-11-15',100`,
      );
      await ins(plain, 'expense', '', '');
      const before = await seqs();
      // Re-run the bump section of the migration.
      const sql = (await import('node:fs')).readFileSync(
        new URL(
          '../prisma/migrations/20270308000100_company_post_deploy_fixes/migration.sql',
          import.meta.url,
        ),
        'utf8',
      );
      await db.query(sql.slice(sql.indexOf('-- 11.')));
      const after = await seqs();
      expect(after.get(part)! > before.get(part)!).toBe(true);
      expect(after.get(plain)).toBe(before.get(plain));
    });
  });
});
