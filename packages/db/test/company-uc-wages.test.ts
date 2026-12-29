// Use-case verification (docs/qa/company-usecases-2026-12.md): wages, advances, bata.
// Members: 0 owner, 1 manager, 2 employee on manager 1's team, 3 employee (no manager), 4 employee.
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const h = ucEnv();
const { env, q, row, as, tryAs, scenario, entry, approvalsOn } = h;
let TODAY = '';
const day = (n: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
beforeAll(async () => {
  TODAY = (await q("SELECT to_char(current_date,'YYYY-MM-DD') d")).rows[0].d;
});

type L = {
  m: number | string; // member index or id
  mode?: string;
  days?: string;
  rate?: number;
  fixed?: number;
  gross: number;
  rec?: number;
  net?: number;
  claims?: { entryId: string; expectedVersion: number }[];
  splits?: { projectId: string; amountMinor: string }[];
  id?: string;
};
const mid = (m: number | string) => (typeof m === 'number' ? env.g.memberIds[m]! : m);
const line = (l: L) => ({
  paymentEntryId: l.id ?? randomUUID(),
  memberId: mid(l.m),
  calcMode: l.mode ?? 'days_rate',
  ...(l.days !== undefined ? { days: l.days } : {}),
  ...(l.rate !== undefined ? { rateMinor: String(l.rate) } : {}),
  ...(l.fixed !== undefined ? { fixedMinor: String(l.fixed) } : {}),
  claimIds: l.claims ?? [],
  ...(l.splits ? { splits: l.splits } : {}),
  expectedGrossMinor: String(l.gross),
  expectedRecoveryMinor: String(l.rec ?? 0),
  expectedNetMinor: String(l.net ?? l.gross - (l.rec ?? 0)),
});
const pay = (
  actor: number,
  lines: object[],
  start: string,
  end: string,
  paidOn = TODAY,
  runId = randomUUID(),
) =>
  as(actor, () =>
    q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
      env.g.groupId,
      runId,
      start,
      end,
      paidOn,
      JSON.stringify(lines),
    ]),
  ).then(() => runId);
const wageRow = (m: number | string, start?: string) =>
  row(
    "SELECT * FROM company_entries WHERE member_id=$1 AND entry_kind='wage_payment' AND deleted_at IS NULL" +
      (start ? ' AND period_start=$2' : '') +
      ' ORDER BY period_end DESC LIMIT 1',
    start ? [mid(m), start] : [mid(m)],
  );
const advance = (m: number | string, amount: string, on = day(10), actor = 0) =>
  entry(actor, mid(m), 'advance', { amount, occurredOn: on });
const bata = (actor: number, m: number | string, days: string, on = day(3), extra: object = {}) =>
  entry(actor, mid(m), 'allowance', { days, occurredOn: on, ...extra });
const setRate = (m: number, minor: number | null) =>
  as(0, () =>
    q('SELECT waves_company_member_rate_set($1,$2,$3)', [env.g.groupId, env.g.memberIds[m], minor]),
  );
const defaultRate = (minor: number, appr = false) =>
  as(0, () => q('SELECT waves_company_settings_set($1,$2,$3)', [env.g.groupId, minor, appr]));
const project = async (name: string) => {
  const id = randomUUID();
  await as(0, () =>
    q('SELECT waves_company_project_set($1,$2,$3)', [env.g.groupId, id, JSON.stringify({ name })]),
  );
  return id;
};
const pool = (
  actor: number,
  mgr: number,
  kind: string,
  amount: number,
  reason: string | null = 'x',
) =>
  as(actor, () =>
    q('SELECT waves_company_pool_post($1,$2,$3,$4,$5,NULL,$6,$7)', [
      env.g.groupId,
      randomUUID(),
      env.g.memberIds[mgr],
      kind,
      amount,
      TODAY,
      reason,
    ]),
  );
const poolBal = async (actor: number, mgr: number) =>
  (
    await as(actor, () =>
      q('SELECT waves_company_pool_balance($1,$2) b', [env.g.groupId, env.g.memberIds[mgr]]),
    )
  ).rows[0].b;
const ghost = async (name = 'Ghost') => {
  const id = randomUUID();
  await q(
    "INSERT INTO group_members(id,group_id,ghost_name,role,joined_via) VALUES($1,$2,$3,'member','ghost')",
    [id, env.g.groupId, name],
  );
  return id;
};

describe('wage lines: amounts', () => {
  it('C0276 6 days x 800 = gross 4,800 recorded on the wage payment', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect(await wageRow(3)).toMatchObject({
        amount: '480000',
        gross_minor: '480000',
        status: 'approved',
      });
    }));
  it('C0280 0 days is refused (INVALID_DAYS)', () =>
    scenario(async () => {
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '0', rate: 80000, gross: 0 })]),
        ]),
      );
      expect(r).toMatch(/INVALID_DAYS/);
    }));
  it('C0281 6.75 days accepted', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '6.75', rate: 80000, gross: 540000 })], day(6), day(1));
      expect((await wageRow(3)).days).toBe('6.75');
    }));
  it('C0282 6.755 days refused (INVALID_DAYS)', () =>
    scenario(async () => {
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '6.755', rate: 80000, gross: 540400 })]),
        ]),
      );
      expect(r).toMatch(/INVALID_DAYS/);
    }));
  it('C0284 fixed weekly 5,000 pays gross 5,000', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, mode: 'fixed_weekly', fixed: 500000, gross: 500000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ gross_minor: '500000', calc_mode: 'fixed_weekly' });
    }));
  it('C0285 server accepts fixed_monthly 22,000', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, mode: 'fixed_monthly', fixed: 2200000, gross: 2200000 })],
        day(30),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({
        gross_minor: '2200000',
        calc_mode: 'fixed_monthly',
      });
    }));
  it('C0334 a wage of 0 (trainee week) is accepted with net 0', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, mode: 'typed', fixed: 0, gross: 0 })], day(6), day(1));
      expect(await wageRow(3)).toMatchObject({ amount: '0' });
    }));
  it('C0335 days x rate overflow is refused', () =>
    scenario(async () => {
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '999999', rate: 9_000_000_000_000_000, gross: 1 })]),
        ]),
      );
      expect(r).not.toBe('ok');
    }));
  it('C0319 owner records a typed "wages" entry of 1,500 outside the run: saved, approved', () =>
    scenario(async () => {
      const id = await entry(0, env.g.memberIds[3]!, 'wages', {
        amount: '150000',
        occurredOn: day(1),
      });
      expect(
        await row('SELECT amount,status,entry_kind FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ amount: '150000', status: 'approved', entry_kind: 'wages' });
    }));
  it('C0352 monthly run 1 to 30 Nov paid on 3 Dec', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, days: '26', rate: 80000, gross: 2080000 })],
        '2026-11-01',
        '2026-11-30',
        '2026-12-03',
      );
      expect(await wageRow(3)).toMatchObject({ period_start: expect.anything() });
      expect(
        (
          await q(
            "SELECT to_char(occurred_on,'YYYY-MM-DD') d FROM company_entries WHERE entry_kind='wage_payment'",
          )
        ).rows[0].d,
      ).toBe('2026-12-03');
    }));
});

describe('wage runs: advances recovery', () => {
  it('C0287 advance 2,000 against gross 4,800: recovery 2,000, net 2,800', () =>
    scenario(async () => {
      await advance(3, '200000');
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 200000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '200000', amount: '280000' });
    }));
  it('C0288 advance 6,000 against gross 4,800: recovery 4,800, net 0, 1,200 carries', () =>
    scenario(async () => {
      await advance(3, '600000');
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 480000, net: 0 })],
        day(13),
        day(8),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '480000', amount: '0' });
    }));
  it('C0289 next week with 1,200 carried: recovery 1,200, net 3,600', () =>
    scenario(async () => {
      await advance(3, '600000');
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 480000, net: 0 })],
        day(13),
        day(8),
      );
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 120000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '120000', amount: '360000' });
    }));
  it('C0292 approved unpaid bata 750 and mileage 320 fold into the wage', () =>
    scenario(async () => {
      await defaultRate(25000);
      const b = await bata(0, 3, '3');
      const km = await entry(0, env.g.memberIds[3]!, 'expense', {
        calcMode: 'distance_rate',
        category: 'fuel',
        distanceKm: '40',
        rateMinor: '800',
        occurredOn: day(3),
      });
      const ver = async (id: string) =>
        (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version as number;
      await pay(
        0,
        [
          line({
            m: 3,
            days: '6',
            rate: 80000,
            claims: [
              { entryId: b, expectedVersion: await ver(b) },
              { entryId: km, expectedVersion: await ver(km) },
            ],
            gross: 480000 + 75000 + 32000,
          }),
        ],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ gross_minor: '587000', claims_minor: '107000' });
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [b])).status).toBe(
        'reimbursed',
      );
    }));
  it('C0418 approved unpaid bata folds into the Saturday wage run', () =>
    scenario(async () => {
      await defaultRate(25000);
      const b = await bata(0, 3, '2');
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [b])).version;
      await pay(
        0,
        [
          line({
            m: 3,
            days: '5',
            rate: 80000,
            claims: [{ entryId: b, expectedVersion: v }],
            gross: 450000,
          }),
        ],
        day(6),
        day(1),
      );
      expect(
        (await row('SELECT reimbursement_id FROM company_entries WHERE id=$1', [b]))
          .reimbursement_id,
      ).not.toBeNull();
    }));
  it('C0365 advance dated after the period end is not recovered', () =>
    scenario(async () => {
      await advance(3, '100000', TODAY);
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '0' });
    }));
  it('C0421 advance on the last day of the period is recovered in that run', () =>
    scenario(async () => {
      await advance(3, '100000', day(1));
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 100000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '100000' });
    }));
  it('C0366 advance already netted in a bulk reimbursement is not recovered again', () =>
    scenario(async () => {
      await advance(3, '100000', day(20));
      const exp = await entry(0, env.g.memberIds[3]!, 'expense', {
        amount: '150000',
        occurredOn: day(20),
      });
      const adv = await row("SELECT id,version FROM company_entries WHERE entry_kind='advance'");
      const ex = await row('SELECT id,version FROM company_entries WHERE id=$1', [exp]);
      const out = await tryAs(0, () =>
        q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          env.g.groupId,
          randomUUID(),
          env.g.memberIds[3],
          JSON.stringify([{ entryId: ex.id, expectedVersion: ex.version }]),
          JSON.stringify([{ entryId: adv.id, expectedVersion: adv.version }]),
          day(1),
          TODAY,
          '50000',
          null,
        ]),
      );
      const state = await row('SELECT reimbursement_id FROM company_entries WHERE id=$1', [adv.id]);
      if (out !== 'ok' || !state.reimbursement_id) throw new Error(`could not net advance: ${out}`);
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '0' });
    }));
  it('C0367 cash returned (employee to company) reduces wage recovery', () =>
    scenario(async () => {
      await advance(3, '200000');
      await entry(0, env.g.memberIds[3]!, 'reimbursement', {
        amount: '100000',
        direction: 'employee_to_company',
        occurredOn: day(5),
      });
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 100000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '100000' });
    }));
  it('C0387 Raju returns 500 of the advance in cash: recorded, balance improves', () =>
    scenario(async () => {
      await advance(3, '200000');
      const id = await entry(0, env.g.memberIds[3]!, 'reimbursement', {
        amount: '50000',
        direction: 'employee_to_company',
        occurredOn: day(5),
      });
      expect(
        await row('SELECT direction,status FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ direction: 'employee_to_company' });
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 150000 })],
        day(6),
        day(1),
      );
      expect(await wageRow(3)).toMatchObject({ recovery_minor: '150000' });
    }));
});

describe('wage runs: guards', () => {
  it('C0295 paying the same week twice is refused (overlap)', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).toMatch(/OVERLAPPING_PERIOD/);
    }));
  it('C0338 two owners pay the same week: one lands, the other is refused, one payment', () =>
    scenario(async () => {
      await h.addMember(5, 'admin');
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      const r = await tryAs(5, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).toMatch(/OVERLAPPING_PERIOD/);
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment' AND member_id=$1",
            [env.g.memberIds[3]],
          )
        ).n,
      ).toBe(1);
    }));
  it('C0296 8-14 paid, then 1-7 refused (out of order)', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '7', rate: 80000, gross: 560000 })], day(13), day(7));
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(20),
          day(14),
          TODAY,
          JSON.stringify([line({ m: 3, days: '7', rate: 80000, gross: 560000 })]),
        ]),
      );
      expect(r).toMatch(/WAGE_PERIOD_OUT_OF_ORDER/);
    }));
  it('C0297 mid-week 1-3 then 4-6 both allowed', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '3', rate: 80000, gross: 240000 })], day(9), day(7));
      await pay(0, [line({ m: 3, days: '3', rate: 80000, gross: 240000 })], day(6), day(4));
      expect(
        (await row("SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment'"))
          .n,
      ).toBe(2);
    }));
  it('C0298 rate change mid-week: one rate per line; two periods carry two rates', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '3', rate: 80000, gross: 240000 })], day(9), day(7));
      await pay(0, [line({ m: 3, days: '3', rate: 85000, gross: 255000 })], day(6), day(4));
      const rates = (
        await q(
          "SELECT rate_minor FROM company_entries WHERE entry_kind='wage_payment' ORDER BY period_start",
        )
      ).rows.map((r) => r.rate_minor);
      expect(rates).toEqual(['80000', '85000']);
    }));
  it('C0299 changing the rate after payment leaves old wage lines on the old rate', () =>
    scenario(async () => {
      await setRate(3, 80000);
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(13), day(8));
      await setRate(3, 85000);
      expect(await wageRow(3)).toMatchObject({ rate_minor: '80000', amount: '480000' });
    }));
  it('C0307 same run resent: replays, one payment per worker', () =>
    scenario(async () => {
      const lines = [line({ m: 3, days: '6', rate: 80000, gross: 480000 })];
      const run = randomUUID();
      await pay(0, lines, day(6), day(1), TODAY, run);
      await pay(0, lines, day(6), day(1), TODAY, run);
      expect(
        (await row("SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment'"))
          .n,
      ).toBe(1);
    }));
  it('C0308 same run id, changed amount: IDEMPOTENCY_CONFLICT', () =>
    scenario(async () => {
      const run = randomUUID();
      const l = line({ m: 3, days: '6', rate: 80000, gross: 480000 });
      await pay(0, [l], day(6), day(1), TODAY, run);
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          run,
          day(6),
          day(1),
          TODAY,
          JSON.stringify([
            { ...l, rateMinor: '90000', expectedGrossMinor: '540000', expectedNetMinor: '540000' },
          ]),
        ]),
      );
      expect(r).toMatch(/IDEMPOTENCY_CONFLICT/);
    }));
  it('C0312 worker marked not employed cannot be paid for days after they left', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_employment_set($1,$2,false)', [env.g.groupId, env.g.memberIds[3]]),
      );
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(-1),
          TODAY,
          JSON.stringify([line({ m: 3, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0313 wage dated in the future is refused or limited', () =>
    scenario(async () => {
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          day(-30),
          JSON.stringify([line({ m: 3, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).not.toBe('ok');
    }));
  it('C0314 owner back-dates paid-on by 4 months; a manager is limited to 92 days', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000 })],
        day(130),
        day(125),
        day(122),
      );
      const r = await tryAs(1, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(130),
          day(125),
          day(122),
          JSON.stringify([line({ m: 2, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).not.toBe('ok');
    }));
  it('C0369 wage for dates before the worker joined: no server check (as documented)', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000 })],
        '2020-01-01',
        '2020-01-06',
      );
      expect(
        (await row("SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment'"))
          .n,
      ).toBe(1);
    }));
  it('C0370 a period longer than a year is accepted (no max period)', () =>
    scenario(async () => {
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000 })],
        '2025-01-01',
        '2026-12-31',
      );
      expect(
        (await row("SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment'"))
          .n,
      ).toBe(1);
    }));
  it('C0304 100 workers in one run accepted', () =>
    scenario(async () => {
      const ids = [];
      for (let i = 0; i < 100; i++) ids.push(await ghost(`W${i}`));
      await pay(
        0,
        ids.map((m) => line({ m, days: '1', rate: 1000, gross: 1000 })),
        day(6),
        day(1),
      );
      expect(
        (await row("SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment'"))
          .n,
      ).toBe(100);
    }));
  it('C0305 101 workers refused by the server', () =>
    scenario(async () => {
      const ids: string[] = [];
      for (let i = 0; i < 101; i++) ids.push(await ghost(`W${i}`));
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify(ids.map((m) => line({ m, days: '1', rate: 1000, gross: 1000 }))),
        ]),
      );
      expect(r).toMatch(/INVALID_DATA/);
    }));
  it('C0357 pending (unapproved) bata is not folded', () =>
    scenario(async () => {
      await defaultRate(25000, true);
      const b = await bata(1, 2, '2');
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [b])).status).toBe(
        'submitted',
      );
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [b])).version;
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([
            line({
              m: 2,
              days: '6',
              rate: 80000,
              claims: [{ entryId: b, expectedVersion: v }],
              gross: 530000,
            }),
          ]),
        ]),
      );
      expect(r).toMatch(/SELECTION_CHANGED/);
      await pay(0, [line({ m: 2, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect((await wageRow(2)).claims_minor).toBe('0');
    }));
  it('C0358 a folded claim edited on another phone: version mismatch refuses the run', () =>
    scenario(async () => {
      await defaultRate(25000);
      const b = await bata(0, 3, '2');
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [b])).version;
      await as(0, () =>
        q('SELECT waves_company_entry_update($1,$2)', [b, JSON.stringify({ days: '3' })]),
      );
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([
            line({
              m: 3,
              days: '6',
              rate: 80000,
              claims: [{ entryId: b, expectedVersion: v }],
              gross: 530000,
            }),
          ]),
        ]),
      );
      expect(r).toMatch(/SELECTION_CHANGED/);
    }));
  it('C0360 manager salary: not in the wage run; owner records a plain wages entry', () =>
    scenario(async () => {
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([line({ m: 1, days: '6', rate: 80000, gross: 480000 })]),
        ]),
      );
      expect(r).toMatch(/NOT_ALLOWED|insufficient/i);
      const id = await entry(0, env.g.memberIds[1]!, 'wages', {
        amount: '2000000',
        occurredOn: day(1),
      });
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [id])).status).toBe(
        'approved',
      );
    }));
  it('C0363 approvals on: the owner wage payment is approved at once (no review step)', () =>
    scenario(async () => {
      await approvalsOn();
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect((await wageRow(3)).status).toBe('approved');
    }));
  it('C0317 voiding a wage payment: refused (ENTRY_FROZEN); the only way back is waves_company_wage_undo', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      const w = await wageRow(3);
      const r = await tryAs(0, () =>
        q("SELECT waves_company_entry_void($1,'wrong worker')", [w.id]),
      );
      expect(r).toMatch(/ENTRY_FROZEN/);
      const fns = (
        await q(
          "SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname ~ 'wage.*(void|undo|cancel|reverse)|(void|undo|cancel|reverse).*wage'",
        )
      ).rows;
      expect(fns).toEqual([{ proname: 'waves_company_wage_undo' }]);
    }));
  it('C0318 owner voids a legacy "Wages paid" entry; a non-author employee cannot', () =>
    scenario(async () => {
      const id = await entry(0, env.g.memberIds[3]!, 'wages', {
        amount: '150000',
        occurredOn: day(1),
      });
      expect(await tryAs(3, () => q("SELECT waves_company_entry_void($1,'x')", [id]))).not.toBe(
        'ok',
      );
      expect(await tryAs(0, () => q("SELECT waves_company_entry_void($1,'x')", [id]))).toBe('ok');
    }));
  it('C0356 photo on a wage line: wage_payment rows are frozen to edits; no photo path', () =>
    scenario(async () => {
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      const w = await wageRow(3);
      const key = `${w.id}/${randomUUID()}/${randomUUID()}.jpg`;
      // Observed: the storage door itself refuses a photo on a wage line (ENTRY_REIMBURSED).
      await q('SAVEPOINT r');
      await expect(
        q("SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')", [
          env.g.profileIds[0],
          env.g.groupId,
          key,
        ]),
      ).rejects.toThrow(/ENTRY_REIMBURSED/);
      await q('ROLLBACK TO SAVEPOINT r');
      const r = await tryAs(0, () =>
        q('SELECT waves_company_entry_update($1,\'{"note":"x"}\')', [w.id]),
      );
      expect(r).toMatch(/ENTRY_FROZEN/);
    }));
});

describe('wage runs: splits, pools, projects', () => {
  it('C0301 Raju 4,800 split across two sites 2,400 + 2,400', () =>
    scenario(async () => {
      const a = await project('A'),
        b = await project('B');
      await pay(
        0,
        [
          line({
            m: 3,
            days: '6',
            rate: 80000,
            gross: 480000,
            splits: [
              { projectId: a, amountMinor: '240000' },
              { projectId: b, amountMinor: '240000' },
            ],
          }),
        ],
        day(6),
        day(1),
      );
      expect(
        (await row('SELECT count(*)::int n, sum(amount_minor)::text s FROM company_wage_splits')).s,
      ).toBe('480000');
    }));
  it('C0303 split parts 4,700 on a 4,800 base are refused', () =>
    scenario(async () => {
      const a = await project('A'),
        b = await project('B');
      const r = await tryAs(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([
            line({
              m: 3,
              days: '6',
              rate: 80000,
              gross: 480000,
              splits: [
                { projectId: a, amountMinor: '240000' },
                { projectId: b, amountMinor: '230000' },
              ],
            }),
          ]),
        ]),
      );
      expect(r).toMatch(/SPLIT_MISMATCH/);
    }));
  it('C0361 site report counts the wage base once (not parts and parent)', () =>
    scenario(async () => {
      const a = await project('A'),
        b = await project('B');
      await pay(
        0,
        [
          line({
            m: 3,
            days: '6',
            rate: 80000,
            gross: 480000,
            splits: [
              { projectId: a, amountMinor: '300000' },
              { projectId: b, amountMinor: '180000' },
            ],
          }),
        ],
        day(6),
        day(1),
      );
      const rep = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(30), TODAY]),
        )
      ).rows[0].r;
      const total = rep.projects.reduce(
        (s: number, p: { spent: string }) => s + Number(p.spent),
        0,
      );
      expect(total).toBe(480000);
    }));
  it('C0419 site report counts approved bata per site', () =>
    scenario(async () => {
      await defaultRate(25000);
      const a = await project('A');
      await bata(0, 3, '3', day(3), { projectId: a });
      const rep = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(30), TODAY]),
        )
      ).rows[0].r;
      expect(rep.projects.find((p: { id: string }) => p.id === a).spent).toBe('75000');
    }));
  it('C0310 manager pays team wages from her 50,000 float; float drops by the net', () =>
    scenario(async () => {
      await pool(0, 1, 'allocation', 5000000);
      await pay(1, [line({ m: 2, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      const w = await wageRow(2);
      expect(w.funding_manager_id).toBe(env.g.memberIds[1]);
      expect((await poolBal(1, 1)).balance).toBe('4520000');
    }));
  it('C0372 crew lead with a pool pays his team of two from it', () =>
    scenario(async () => {
      await pool(0, 1, 'allocation', 3000000);
      await q('UPDATE group_members SET manager_id=$1 WHERE id=$2', [
        env.g.memberIds[1],
        env.g.memberIds[3],
      ]);
      await pay(
        1,
        [
          line({ m: 2, days: '6', rate: 80000, gross: 480000 }),
          line({ m: 3, days: '6', rate: 80000, gross: 480000 }),
        ],
        day(6),
        day(1),
      );
      expect((await poolBal(1, 1)).balance).toBe('2040000');
    }));
  it('C0311 manager with a 1,000 float pays 20,000 net: allowed, pool negative', () =>
    scenario(async () => {
      await pool(0, 1, 'allocation', 100000);
      await pay(1, [line({ m: 2, days: '25', rate: 80000, gross: 2000000 })], day(30), day(1));
      expect(Number((await poolBal(1, 1)).balance)).toBeLessThan(0);
    }));
});

describe('advances', () => {
  it('C0376 owner gives Raju a 2,000 advance in cash: saved', () =>
    scenario(async () => {
      const id = await advance(3, '200000');
      expect(
        await row('SELECT amount,status,entry_kind FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ amount: '200000', entry_kind: 'advance', status: 'approved' });
    }));
  it('C0378 advance of 0 is refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[3],
            JSON.stringify({ amount: '0', occurredOn: day(1) }),
          ]),
        ),
      ).not.toBe('ok');
    }));
  it('C0379 advance of 40,000 (bigger than a month wages) allowed and carries across runs', () =>
    scenario(async () => {
      await advance(3, '4000000');
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 480000 })],
        day(13),
        day(8),
      );
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 480000 })],
        day(6),
        day(1),
      );
      expect((await wageRow(3)).recovery_minor).toBe('480000');
    }));
  it('C0381 manager gives a 500 advance from her float: float drops, stamped to pool', () =>
    scenario(async () => {
      await pool(0, 1, 'allocation', 1000000);
      const id = await advance(2, '50000', day(1), 1);
      expect(
        (await row('SELECT funding_manager_id FROM company_entries WHERE id=$1', [id]))
          .funding_manager_id,
      ).toBe(env.g.memberIds[1]);
      expect((await poolBal(1, 1)).balance).toBe('950000');
    }));
  it('C0382 manager advance to a worker on another team is refused', () =>
    scenario(async () => {
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[3],
            JSON.stringify({ amount: '50000', occurredOn: day(1) }),
          ]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0384 owner voids a wrong advance with a reason; recovery corrected', () =>
    scenario(async () => {
      const id = await advance(3, '200000');
      await as(0, () => q("SELECT waves_company_entry_void($1,'wrong worker')", [id]));
      expect(
        await row('SELECT deleted_at IS NOT NULL v, void_reason FROM company_entries WHERE id=$1', [
          id,
        ]),
      ).toMatchObject({ v: true, void_reason: 'wrong worker' });
      await pay(0, [line({ m: 3, days: '6', rate: 80000, gross: 480000 })], day(6), day(1));
      expect((await wageRow(3)).recovery_minor).toBe('0');
    }));
  it('C0385 voiding an advance a wage run already recovered is refused', () =>
    scenario(async () => {
      const id = await advance(3, '200000');
      await pay(
        0,
        [line({ m: 3, days: '6', rate: 80000, gross: 480000, rec: 200000 })],
        day(6),
        day(1),
      );
      expect(await tryAs(0, () => q("SELECT waves_company_entry_void($1,'x')", [id]))).toMatch(
        /ENTRY_FROZEN/,
      );
    }));
  it('C0386 owner edits an advance 2,000 to 2,500 before recovery; version goes up', () =>
    scenario(async () => {
      const id = await advance(3, '200000');
      await as(0, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '250000' })]),
      );
      expect(
        await row('SELECT amount,version FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ amount: '250000', version: 2 });
    }));
  it('C0395 manager advance dated 95 days back is refused', () =>
    scenario(async () => {
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[2],
            JSON.stringify({ amount: '50000', occurredOn: day(95) }),
          ]),
        ),
      ).toMatch(/INVALID_DATE/);
    }));
  it('C0396 owner advance dated 95 days back is allowed', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[2],
            JSON.stringify({ amount: '50000', occurredOn: day(95) }),
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0420 advance to a worker who has not joined the app (ghost) is allowed', () =>
    scenario(async () => {
      const gm = await ghost('Raju NoPhone');
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            env.g.groupId,
            randomUUID(),
            gm,
            JSON.stringify({ amount: '50000', occurredOn: day(1) }),
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0426 advance to a manager: on her own row, not part of her float', () =>
    scenario(async () => {
      await pool(0, 1, 'allocation', 1000000);
      const id = await advance(1, '50000', day(1), 0);
      expect(
        await row('SELECT member_id,funding_manager_id FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ member_id: env.g.memberIds[1], funding_manager_id: null });
      expect((await poolBal(0, 1)).balance).toBe('1000000');
    }));
});

describe('bata', () => {
  it('C0397 Raju adds bata 3 days at 250: 750, approved at once (approvals off)', () =>
    scenario(async () => {
      await defaultRate(25000);
      const id = await bata(3, 3, '3');
      expect(
        await row('SELECT amount,status FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ amount: '75000', status: 'approved' });
    }));
  it('C0399 member rate 300 overrides company rate 250', () =>
    scenario(async () => {
      await defaultRate(25000);
      await setRate(3, 30000);
      const id = await bata(3, 3, '3');
      expect((await row('SELECT amount FROM company_entries WHERE id=$1', [id])).amount).toBe(
        '90000',
      );
    }));
  it('C0400 a typed higher rate from the employee is ignored; server uses trusted rate', () =>
    scenario(async () => {
      await defaultRate(25000);
      const id = await bata(3, 3, '3', day(3), { rateMinor: '99999' });
      expect(
        await row('SELECT amount,rate_minor FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ amount: '75000', rate_minor: '25000' });
    }));
  it('C0402 bata with rate 0 allowed, amount 0', () =>
    scenario(async () => {
      await setRate(3, 0);
      const id = await bata(3, 3, '2');
      expect((await row('SELECT amount FROM company_entries WHERE id=$1', [id])).amount).toBe('0');
    }));
  it('C0404 bata limit 6,000 a month with effect block refuses the crossing claim', () =>
    scenario(async () => {
      await defaultRate(25000);
      const rev = (
        await row('SELECT company_policy_revision r FROM groups WHERE id=$1', [env.g.groupId])
      ).r;
      await as(0, () =>
        q('SELECT waves_company_policies_set($1,$2,$3)', [
          env.g.groupId,
          JSON.stringify({
            version: 1,
            rules: [
              {
                id: 'b',
                type: 'period_limit',
                target: 'allowance',
                period: 'month',
                effect: 'block',
                limitMinor: '600000',
              },
            ],
          }),
          rev,
        ]),
      );
      await bata(0, 3, '20', day(0));
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'allowance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[3],
            JSON.stringify({ days: '10', occurredOn: day(0) }),
          ]),
        ),
      ).toMatch(/POLICY_BLOCKED/);
    }));
  it('C0409 owner records bata for a worker without a phone', () =>
    scenario(async () => {
      await defaultRate(25000);
      const gm = await ghost();
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'allowance',$4)", [
            env.g.groupId,
            randomUUID(),
            gm,
            JSON.stringify({ days: '1', occurredOn: day(1) }),
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0410 manager records bata for her team member', () =>
    scenario(async () => {
      await defaultRate(25000);
      expect(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'allowance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[2],
            JSON.stringify({ days: '1', occurredOn: day(1) }),
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0413 editing bata after approval sends it back to submitted when approvals are on', () =>
    scenario(async () => {
      await defaultRate(25000, true);
      const id = await bata(3, 3, '3');
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;
      await as(0, () => q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v]));
      await as(3, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ days: '4' })]),
      );
      expect(
        await row('SELECT status,amount FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ status: 'submitted', amount: '100000' });
    }));
  it('C0414 Raju withdraws his bata claim: voided', () =>
    scenario(async () => {
      await defaultRate(25000);
      const id = await bata(3, 3, '3');
      await as(3, () => q("SELECT waves_company_entry_void($1,'mistake')", [id]));
      expect(
        (await row('SELECT deleted_at IS NOT NULL v FROM company_entries WHERE id=$1', [id])).v,
      ).toBe(true);
    }));
  it('C0415 withdrawing bata already paid in a wage run is refused', () =>
    scenario(async () => {
      await defaultRate(25000);
      const id = await bata(3, 3, '2');
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;
      await pay(
        0,
        [
          line({
            m: 3,
            days: '5',
            rate: 80000,
            claims: [{ entryId: id, expectedVersion: v }],
            gross: 450000,
          }),
        ],
        day(6),
        day(1),
      );
      expect(await tryAs(3, () => q("SELECT waves_company_entry_void($1,'x')", [id]))).toMatch(
        /ENTRY_REIMBURSED|frozen|NOT_ALLOWED/i,
      );
    }));
  it('C0416 bata dated 3 days in the future by an employee is refused', () =>
    scenario(async () => {
      await defaultRate(25000);
      expect(
        await tryAs(3, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'allowance',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[3],
            JSON.stringify({ days: '1', occurredOn: day(-3) }),
          ]),
        ),
      ).toMatch(/INVALID_DATE/);
    }));
  it('C0417 an absurd amount is refused by the amount cap', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'expense',$4)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[3],
            JSON.stringify({ amount: '999999999900', occurredOn: day(1) }),
          ]),
        ),
      ).toMatch(/INVALID_AMOUNT/);
    }));
});
