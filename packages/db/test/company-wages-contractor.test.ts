import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, expectDenied, seedGroup, setCompanyEntryBackDays } from './helpers';

// Members: 0 owner, 1 manager, 2 and 3 employees on the owner's team, 4 employee of manager 1.
let db: Client;
let g: Awaited<ReturnType<typeof seedGroup>>;
const today = new Date().toISOString().slice(0, 10);

async function user<T>(i: number, run: () => Promise<T>): Promise<T> {
  await db.query('SAVEPOINT actor_scope');
  try {
    await db.query("SELECT set_config('request.jwt.claims',$1,true)", [
      JSON.stringify({ sub: g.profileIds[i], role: 'authenticated' }),
    ]);
    await db.query('SET LOCAL ROLE authenticated');
    return await run();
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT actor_scope');
    throw error;
  } finally {
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claims','',true)");
    await db.query('RELEASE SAVEPOINT actor_scope');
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
async function denied(run: () => Promise<unknown>, pattern?: RegExp) {
  await db.query('SAVEPOINT expected_failure');
  try {
    if (pattern) await expect(run()).rejects.toThrow(pattern);
    else await expectDenied(run());
  } finally {
    await db.query('ROLLBACK TO SAVEPOINT expected_failure');
  }
}

type Line = Record<string, unknown>;
const line = (member: number, fields: Line): Line => ({
  paymentEntryId: randomUUID(),
  memberId: g.memberIds[member],
  claimIds: [],
  expectedRecoveryMinor: '0',
  ...fields,
});
const typed = (member: number, gross: string, fields: Line = {}): Line =>
  line(member, {
    calcMode: 'typed',
    fixedMinor: gross,
    expectedGrossMinor: gross,
    expectedNetMinor: gross,
    ...fields,
  });
const wage = (lines: Line[], start = '2026-11-01', end = '2026-11-15', actor = 0) =>
  user(actor, () =>
    db.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
      g.groupId,
      randomUUID(),
      start,
      end,
      end,
      JSON.stringify(lines),
    ]),
  );
const paidRow = async (l: Line) =>
  (await db.query('SELECT * FROM company_entries WHERE id=$1', [l.paymentEntryId])).rows[0];
const advance = (member: number, amount: string) =>
  db.query('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
    g.groupId,
    randomUUID(),
    g.memberIds[member],
    'advance',
    JSON.stringify({ amount, occurredOn: '2026-10-20' }),
  ]);

beforeAll(async () => {
  const c = await connect();
  await setCompanyEntryBackDays(c, 36500);
  await c.end();
  db = await connect();
  g = await seedGroup(db, { memberCount: 6 });
  await db.query('DELETE FROM groups WHERE id=$1', [g.groupId]);
  g.groupId = randomUUID();
  await db.query(
    "INSERT INTO groups(id,type,default_currency,country_code,created_by) VALUES($1,'company','INR','IN',$2)",
    [g.groupId, g.profileIds[0]],
  );
  for (let i = 0; i < 5; i++)
    await db.query(
      'INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)',
      [
        g.memberIds[i],
        g.groupId,
        g.profileIds[i],
        i === 0 ? 'admin' : i === 1 ? 'manager' : 'member',
        i === 4 ? g.memberIds[1] : null,
      ],
    );
});
afterAll(async () => {
  if (db) await db.end();
  const c = await connect();
  await setCompanyEntryBackDays(c, 92);
  await c.end();
});

describe('contractor wages: hours, overtime, piece rate', () => {
  it('hours x rate plus overtime rounds half up and is saved on the line', () =>
    isolated(async () => {
      // 7.5 h x 333 = 2497.5 -> 2498; OT 2.25 h x 500 = 1125; base 3623.
      const l = line(2, {
        calcMode: 'hours_rate',
        hours: '7.50',
        rateMinor: '333',
        otHours: '2.25',
        otRateMinor: '500',
        expectedGrossMinor: '3623',
        expectedNetMinor: '3623',
      });
      await wage([l]);
      expect(await paidRow(l)).toMatchObject({
        calc_mode: 'hours_rate',
        amount: '3623',
        gross_minor: '3623',
        hours: '7.50',
        rate_minor: '333',
        ot_hours: '2.25',
        ot_rate_minor: '500',
      });
    }));
  it('overtime rides on a days line; OT at rate 0 adds nothing; OT hours need a rate', () =>
    isolated(async () => {
      const a = line(2, {
        calcMode: 'days_rate',
        days: '6',
        rateMinor: '800',
        otHours: '3',
        otRateMinor: '100',
        expectedGrossMinor: '5100',
        expectedNetMinor: '5100',
      });
      const zero = line(3, {
        calcMode: 'typed',
        fixedMinor: '1000',
        otHours: '2',
        otRateMinor: '0',
        expectedGrossMinor: '1000',
        expectedNetMinor: '1000',
      });
      await wage([a, zero]);
      expect((await paidRow(a)).amount).toBe('5100');
      expect((await paidRow(zero)).amount).toBe('1000');
      await denied(
        () => wage([typed(2, '1000', { otHours: '2' })], '2026-11-20', '2026-11-25'),
        /INVALID_HOURS/,
      );
    }));
  it('piece rate: qty x rate rounds half up, unit saved, qty 0 and huge qty refused', () =>
    isolated(async () => {
      // 1200.5 x 2.5 is not allowed (rate is minor units): 1200.5 x 5 = 6002.5 -> 6003.
      const l = line(2, {
        calcMode: 'qty_rate',
        qty: '1200.500',
        rateMinor: '5',
        unitLabel: 'ईंट',
        expectedGrossMinor: '6003',
        expectedNetMinor: '6003',
      });
      await wage([l]);
      expect(await paidRow(l)).toMatchObject({
        calc_mode: 'qty_rate',
        qty: '1200.500',
        unit_label: 'ईंट',
        rate_minor: '5',
        amount: '6003',
      });
      for (const bad of [
        { qty: '0' },
        { qty: '1000000000' },
        { qty: '1.2345' },
        { unitLabel: 'x'.repeat(21) },
      ])
        await denied(
          () =>
            wage(
              [
                line(3, {
                  calcMode: 'qty_rate',
                  qty: '10',
                  rateMinor: '1',
                  expectedGrossMinor: '10',
                  expectedNetMinor: '10',
                  ...bad,
                }),
              ],
              '2026-11-20',
              '2026-11-25',
            ),
          /INVALID_QTY/,
        );
    }));
  it('a wage base above the entry cap is refused', () =>
    isolated(async () => {
      await denied(
        () =>
          wage([
            line(2, {
              calcMode: 'qty_rate',
              qty: '999999999',
              rateMinor: '999999999',
              expectedGrossMinor: '1',
              expectedNetMinor: '1',
            }),
          ]),
        /INVALID_AMOUNT/,
      );
    }));
});

describe('contractor wages: recovery, deductions, rounding, part pay', () => {
  it('recovery is the owner choice between 0 and the maximum; default stays the maximum', () =>
    isolated(async () => {
      await user(0, () => advance(2, '1000'));
      await user(0, () => advance(3, '1000'));
      const none = typed(2, '600', { recoveryMinor: '0' });
      const some = typed(3, '600', {
        recoveryMinor: '250',
        expectedRecoveryMinor: '250',
        expectedNetMinor: '350',
      });
      await wage([none, some]);
      expect(await paidRow(none)).toMatchObject({ recovery_minor: '0', amount: '600' });
      expect(await paidRow(some)).toMatchObject({ recovery_minor: '250', amount: '350' });
      // Unchanged old behaviour: no recoveryMinor takes min(outstanding, gross).
      const full = typed(2, '600', {
        expectedRecoveryMinor: '600',
        expectedNetMinor: '0',
      });
      await wage([full], '2026-11-16', '2026-11-30');
      expect(await paidRow(full)).toMatchObject({ recovery_minor: '600', amount: '0' });
    }));
  it('recovery above the wage or above what is owed is refused', () =>
    isolated(async () => {
      await user(0, () => advance(2, '300'));
      await denied(
        () => wage([typed(2, '200', { recoveryMinor: '250', expectedRecoveryMinor: '250' })]),
        /INVALID_RECOVERY/,
      );
      await denied(
        () => wage([typed(2, '900', { recoveryMinor: '301', expectedRecoveryMinor: '301' })]),
        /INVALID_RECOVERY/,
      );
    }));
  it('deductions and rounding come off the net; the server compares the expected net', () =>
    isolated(async () => {
      const l = typed(2, '3000', {
        deductions: [
          { label: 'Tool damage', amountMinor: '100' },
          { label: 'Canteen', amountMinor: '49' },
        ],
        roundingMinor: '-1',
        expectedNetMinor: '2850',
      });
      await wage([l]);
      const row = await paidRow(l);
      expect(row).toMatchObject({ amount: '2850', rounding_minor: '-1', gross_minor: '3000' });
      expect(row.deductions).toEqual([
        { label: 'Tool damage', amountMinor: '100' },
        { label: 'Canteen', amountMinor: '49' },
      ]);
      await denied(
        () =>
          wage(
            [typed(3, '3000', { deductions: [{ label: 'x', amountMinor: '100' }] })],
            '2026-11-20',
            '2026-11-25',
          ),
        /AMOUNT_MISMATCH/,
      );
    }));
  it('refuses deduction abuse, a net below zero and rounding above one major unit', () =>
    isolated(async () => {
      const d = (n: number) =>
        Array.from({ length: n }, (_, i) => ({ label: `d${i}`, amountMinor: '1' }));
      await denied(() => wage([typed(2, '500', { deductions: d(6) })]), /INVALID_DEDUCTIONS/);
      await denied(
        () => wage([typed(2, '500', { deductions: [{ label: '', amountMinor: '1' }] })]),
        /INVALID_DEDUCTIONS/,
      );
      await denied(
        () => wage([typed(2, '500', { deductions: [{ label: 'x', amountMinor: '0' }] })]),
        /INVALID_DEDUCTIONS/,
      );
      await denied(
        () => wage([typed(2, '500', { deductions: [{ label: 'x', amountMinor: '501' }] })]),
        /NEGATIVE_NET/,
      );
      await denied(() => wage([typed(2, '500', { roundingMinor: '101' })]), /INVALID_ROUNDING/);
      await denied(() => wage([typed(2, '500', { roundingMinor: '-101' })]), /INVALID_ROUNDING/);
      // Exactly one major unit (INR: 100 paise) is allowed.
      const l = typed(2, '500', { roundingMinor: '100', expectedNetMinor: '600' });
      await wage([l]);
      expect((await paidRow(l)).amount).toBe('600');
    }));
  it('part pay keeps the rest as wages due, and a later run can pay it off exactly once', () =>
    isolated(async () => {
      const first = typed(2, '1000', { paidMinor: '400' });
      await wage([first]);
      expect(await paidRow(first)).toMatchObject({ amount: '400', wage_due_minor: '600' });
      const next = typed(2, '500', { dueMinor: '600', paidMinor: '1000' });
      await denied(
        () => wage([typed(2, '500', { dueMinor: '601' })], '2026-11-16', '2026-11-30'),
        /INVALID_DUE/,
      );
      await denied(
        () => wage([typed(2, '500', { paidMinor: '501' })], '2026-11-16', '2026-11-30'),
        /INVALID_AMOUNT/,
      );
      await wage([next], '2026-11-16', '2026-11-30');
      expect(await paidRow(next)).toMatchObject({
        amount: '1000',
        due_paid_minor: '600',
        wage_due_minor: '100',
      });
      // 600 due cleared by 600 paid; the new 100 shortfall (payable 1100, paid 1000) stays due.
      await denied(
        () => wage([typed(2, '500', { dueMinor: '101' })], '2026-12-01', '2026-12-03'),
        /INVALID_DUE/,
      );
    }));
  it('a part pay of zero is allowed (all of it due)', () =>
    isolated(async () => {
      const l = typed(2, '700', { paidMinor: '0' });
      await wage([l]);
      expect(await paidRow(l)).toMatchObject({ amount: '0', wage_due_minor: '700' });
    }));
  it('old payloads keep their shape: no new column is set', () =>
    isolated(async () => {
      const l = typed(2, '700');
      await wage([l]);
      expect(await paidRow(l)).toMatchObject({
        amount: '700',
        deductions: null,
        rounding_minor: null,
        wage_due_minor: null,
        due_paid_minor: null,
        hours: null,
        qty: null,
        ot_hours: null,
      });
    }));
});

describe('advance write-off in the recovery sum', () => {
  it('an approved write-off lowers what a wage run takes back', () =>
    isolated(async () => {
      await user(0, () => advance(2, '1000'));
      // The kind itself arrives with the leaving flow; allow it for this test only (rolled back).
      await db.query('ALTER TABLE company_entries DROP CONSTRAINT company_entries_kind_v4');
      await db.query(
        "INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,status,created_by,updated_by) VALUES($1,$2,$3,'advance_writeoff',300,'INR','typed','2026-10-25','approved',$4,$4)",
        [randomUUID(), g.groupId, g.memberIds[2], g.memberIds[0]],
      );
      const l = typed(2, '2000', { expectedRecoveryMinor: '700', expectedNetMinor: '1300' });
      await wage([l]);
      expect(await paidRow(l)).toMatchObject({ recovery_minor: '700', amount: '1300' });
    }));
});

describe('paying wages still due (no new period)', () => {
  const dueRow = (e: string) =>
    db.query(
      'SELECT amount,wage_due_minor,due_paid_minor,gross_minor,period_end FROM company_entries WHERE id=$1',
      [e],
    );
  const outstanding = async (who: number) =>
    BigInt(
      (
        await db.query(
          "SELECT coalesce(sum(wage_due_minor),0)-coalesce(sum(due_paid_minor),0) d FROM company_entries WHERE member_id=$1 AND entry_kind='wage_payment' AND deleted_at IS NULL",
          [g.memberIds[who]],
        )
      ).rows[0].d,
    );
  const duePay = (who: number, amount: string, id = randomUUID(), actor = 0, on = today) =>
    user(actor, () =>
      db.query('SELECT waves_company_wage_due_pay($1,$2,$3,$4,$5,NULL)', [
        g.groupId,
        id,
        g.memberIds[who],
        amount,
        on,
      ]),
    ).then(() => id);
  const owe = async (who: number, paidMinor: string, gross = '1000') => {
    await wage([typed(who, gross, { paidMinor })]);
  };
  it('pays part, then the rest, never more than is due; a retry replays', () =>
    isolated(async () => {
      await owe(2, '400');
      expect(await outstanding(2)).toBe(600n);
      const id = await duePay(2, '200');
      expect((await dueRow(id)).rows[0]).toMatchObject({
        amount: '200',
        due_paid_minor: '200',
        gross_minor: '0',
        wage_due_minor: null,
      });
      await duePay(2, '200', id); // same id and payload: no second payment
      expect(await outstanding(2)).toBe(400n);
      await denied(() => duePay(2, '401'), /INVALID_DUE/);
      await denied(() => duePay(2, '300', id), /IDEMPOTENCY_CONFLICT/);
      await denied(() => duePay(2, '0'), /INVALID_DATA/);
      await duePay(2, '400');
      expect(await outstanding(2)).toBe(0n);
      await denied(() => duePay(2, '1'), /INVALID_DUE/);
    }));
  it('does not block the next wage period', () =>
    isolated(async () => {
      await owe(2, '400');
      await duePay(2, '600');
      const next = typed(2, '500');
      await wage([next], '2026-11-16', '2026-11-30');
      expect((await paidRow(next)).amount).toBe('500');
    }));
  it('a person who left can be paid their due; a manager only for their own team', () =>
    isolated(async () => {
      await owe(4, '400');
      await user(0, () =>
        db.query('SELECT waves_company_employment_set($1,$2,false,$3,NULL)', [
          g.groupId,
          g.memberIds[4],
          '2026-11-10',
        ]),
      );
      await duePay(4, '100', randomUUID(), 1);
      await duePay(4, '500', randomUUID(), 0);
      expect(await outstanding(4)).toBe(0n);
      await owe(2, '400');
      await denied(() => duePay(2, '100', randomUUID(), 1), /NOT_ALLOWED|insufficient/i);
    }));
  it('refuses employees, vendors and anyone as the payer who is not owner or manager', () =>
    isolated(async () => {
      await owe(2, '400');
      await denied(() => duePay(2, '100', randomUUID(), 3), /ADMIN_ONLY|insufficient/i);
      await db.query(
        "INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'vendor')",
        [randomUUID(), g.groupId, g.profileIds[5]],
      );
      const vendor = (
        await db.query("SELECT id FROM group_members WHERE group_id=$1 AND role::text='vendor'", [
          g.groupId,
        ])
      ).rows[0].id;
      await denied(
        () =>
          user(0, () =>
            db.query('SELECT waves_company_wage_due_pay($1,$2,$3,100,$4,NULL)', [
              g.groupId,
              randomUUID(),
              vendor,
              today,
            ]),
          ),
        /NOT_ALLOWED|insufficient/i,
      );
    }));
  it('holds the same date bounds as a wage run', () =>
    isolated(async () => {
      await owe(2, '400');
      const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
      await denied(() => duePay(2, '100', randomUUID(), 0, day(30)), /INVALID_DATE/);
      await setCompanyEntryBackDays(db, 92);
      await denied(
        () => duePay(4, '100', randomUUID(), 1, day(-125)),
        /INVALID_DATE|NOT_ALLOWED|INVALID_DUE/i,
      );
    }));
});

describe('wage run date bounds', () => {
  const day = (offset: number) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const paidOn = (lines: Line[], on: string, actor = 0) =>
    user(actor, () =>
      db.query('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
        g.groupId,
        randomUUID(),
        day(-140),
        day(-130),
        on,
        JSON.stringify(lines),
      ]),
    );
  it('refuses a payment dated in the future, even for the owner', () =>
    isolated(async () => {
      await denied(() => paidOn([typed(2, '100')], day(30)), /INVALID_DATE/);
    }));
  it('holds a manager to the back-date window; the owner may catch up', () =>
    isolated(async () => {
      await setCompanyEntryBackDays(db, 92);
      await denied(() => paidOn([typed(4, '100')], day(-125), 1), /INVALID_DATE/);
      const ok = typed(4, '100');
      await paidOn([ok], day(-10), 1);
      expect((await paidRow(ok)).amount).toBe('100');
      const late = typed(3, '100');
      await paidOn([late], day(-125), 0);
      expect((await paidRow(late)).amount).toBe('100');
    }));
});

describe('contractor wages: departed person', () => {
  it('last wages are paid when the period ends on or before the last working day', () =>
    isolated(async () => {
      await user(0, () =>
        db.query('SELECT waves_company_employment_set($1,$2,false,$3,NULL)', [
          g.groupId,
          g.memberIds[3],
          '2026-11-10',
        ]),
      );
      const ok = typed(3, '800');
      await wage([ok], '2026-11-01', '2026-11-10');
      expect((await paidRow(ok)).amount).toBe('800');
      await denied(
        () => wage([typed(3, '100')], '2026-11-11', '2026-11-12'),
        /NOT_ALLOWED|permission|insufficient/i,
      );
      // A person who left with no end date, and a manager's team member who left, stay out.
      await denied(
        () => wage([typed(3, '100')], '2026-11-01', '2026-11-11'),
        /NOT_ALLOWED|permission|insufficient/i,
      );
    }));
  it('a manager can pay their own departed employee, but only up to the last working day', () =>
    isolated(async () => {
      await user(0, () =>
        db.query('SELECT waves_company_employment_set($1,$2,false,$3,NULL)', [
          g.groupId,
          g.memberIds[4],
          '2026-11-10',
        ]),
      );
      const ok = typed(4, '100');
      await wage([ok], '2026-11-01', '2026-11-10', 1);
      expect((await paidRow(ok)).amount).toBe('100');
      await denied(
        () => wage([typed(4, '100')], '2026-11-11', '2026-11-12', 1),
        /NOT_ALLOWED|insufficient/i,
      );
    }));
});

describe('contractor pay columns, rate RPC and attendance hours', () => {
  it('pay type and rates are saved through the rate RPC only; the 3-arg call still works', () =>
    isolated(async () => {
      await user(0, () =>
        db.query('SELECT waves_company_member_rate_set($1,$2,$3)', [
          g.groupId,
          g.memberIds[2],
          800,
        ]),
      );
      await user(0, () =>
        db.query('SELECT waves_company_member_rate_set($1,$2,$3,$4,$5,$6,$7)', [
          g.groupId,
          g.memberIds[2],
          800,
          'monthly',
          2200000,
          90,
          120,
        ]),
      );
      const m = (
        await db.query(
          'SELECT daily_rate_minor,pay_type,pay_amount_minor,hourly_rate_minor,ot_rate_minor FROM group_members WHERE id=$1',
          [g.memberIds[2]],
        )
      ).rows[0];
      expect(m).toMatchObject({
        daily_rate_minor: '800',
        pay_type: 'monthly',
        pay_amount_minor: '2200000',
        hourly_rate_minor: '90',
        ot_rate_minor: '120',
      });
      // A 3-arg call from an old app leaves the new columns alone.
      await user(0, () =>
        db.query('SELECT waves_company_member_rate_set($1,$2,$3)', [
          g.groupId,
          g.memberIds[2],
          900,
        ]),
      );
      expect(
        (await db.query('SELECT pay_type FROM group_members WHERE id=$1', [g.memberIds[2]])).rows[0]
          .pay_type,
      ).toBe('monthly');
      await user(0, async () => {
        await db.query('SAVEPOINT direct');
        await db
          .query('UPDATE group_members SET hourly_rate_minor=1 WHERE id=$1', [g.memberIds[2]])
          .catch(() => undefined);
        await db.query('ROLLBACK TO SAVEPOINT direct');
      });
      expect(
        (
          await db.query('SELECT hourly_rate_minor FROM group_members WHERE id=$1', [
            g.memberIds[2],
          ])
        ).rows[0].hourly_rate_minor,
      ).toBe('90');
      await user(1, () =>
        denied(() =>
          db.query('SELECT waves_company_member_rate_set($1,$2,$3,$4)', [
            g.groupId,
            g.memberIds[2],
            1,
            'daily',
          ]),
        ),
      );
      await user(0, () =>
        denied(
          () =>
            db.query('SELECT waves_company_member_rate_set($1,$2,$3,$4)', [
              g.groupId,
              g.memberIds[2],
              1,
              'yearly',
            ]),
          /INVALID_DATA/,
        ),
      );
    }));
  it('attendance hours and overtime: saved, kept on re-mark, cleared with 0, refused on absent', () =>
    isolated(async () => {
      const mark = (status: string | null, h: number | null, ot: number | null, who = 2) =>
        user(0, () =>
          db.query('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL,$5,$6)', [
            g.groupId,
            g.memberIds[who],
            today,
            status,
            h,
            ot,
          ]),
        );
      const row = async (who = 2) =>
        (
          await db.query(
            'SELECT status,hours,ot_hours FROM company_attendance WHERE member_id=$1 AND day=$2',
            [g.memberIds[who], today],
          )
        ).rows[0];
      await mark('present', 8, 2.5);
      expect(await row()).toMatchObject({ status: 'present', hours: '8.00', ot_hours: '2.50' });
      // The 5-arg call from an old app keeps the hours.
      await user(0, () =>
        db.query('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
          g.groupId,
          g.memberIds[2],
          today,
          'half',
        ]),
      );
      expect(await row()).toMatchObject({ status: 'half', hours: '8.00', ot_hours: '2.50' });
      await mark('half', null, 0);
      expect(await row()).toMatchObject({ hours: '8.00', ot_hours: null });
      await denied(() => mark('absent', null, 1), /INVALID_HOURS/);
      await denied(() => mark('present', 24.5, null), /INVALID_HOURS/);
      await denied(() => mark('present', 7.123, null), /INVALID_HOURS/);
      await mark('absent', null, null);
      expect(await row()).toMatchObject({ status: 'absent', hours: null, ot_hours: null });
      // Hours on a day marked present again start blank (the absent mark cleared them).
      await mark('present', null, null);
      expect(await row()).toMatchObject({ hours: null });
    }));
  it('an employee cannot set attendance hours', () =>
    isolated(async () => {
      await user(3, () =>
        denied(() =>
          db.query('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL,8,0)', [
            g.groupId,
            g.memberIds[3],
            today,
            'present',
          ]),
        ),
      );
    }));
});
