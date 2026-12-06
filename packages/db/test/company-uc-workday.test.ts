// Use-case verification (docs/qa/company-usecases-2026-12.md): attendance, leave, holidays, daily work tasks.
// Members: 0 owner, 1 manager, 2 employee on manager 1's team, 3 employee (no manager), 4 employee.
import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const h = ucEnv();
const { env, q, row, as, tryAs, scenario, addVendor, invite, join } = h;
let TODAY = '';
const day = (n: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
};
beforeAll(async () => {
  TODAY = (await q("SELECT to_char(current_date,'YYYY-MM-DD') d")).rows[0].d;
});
const mem = (i: number) => env.g.memberIds[i]!;

const mark = (
  actor: number,
  m: number | string,
  d: string,
  status: string | null,
  note: string | null = null,
) =>
  as(actor, () =>
    q('SELECT waves_company_attendance_set($1,$2,$3,$4,$5)', [
      env.g.groupId,
      typeof m === 'number' ? mem(m) : m,
      d,
      status,
      note,
    ]),
  );
const attRow = (m: number, d: string) =>
  row('SELECT status,note,deleted_at FROM company_attendance WHERE member_id=$1 AND day=$2', [
    mem(m),
    d,
  ]);

describe('attendance', () => {
  it('C0173 owner marks Raju present for today', () =>
    scenario(async () => {
      await mark(0, 3, TODAY, 'present');
      expect((await attRow(3, TODAY)).status).toBe('present');
    }));
  it('C0174 owner marks Selvi half day (DB half; counts 0.5 in core test)', () =>
    scenario(async () => {
      await mark(0, 3, TODAY, 'half');
      expect((await attRow(3, TODAY)).status).toBe('half');
    }));
  it('C0175 absent with note fever saved; 201-char note refused', () =>
    scenario(async () => {
      await mark(0, 3, TODAY, 'absent', 'fever');
      expect(await attRow(3, TODAY)).toMatchObject({ status: 'absent', note: 'fever' });
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,$5)', [
            env.g.groupId,
            mem(3),
            day(1),
            'absent',
            'x'.repeat(201),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  it('C0176 tapping cycles present, half, absent, clear: each state is storable and clear removes the mark', () =>
    scenario(async () => {
      for (const s of ['present', 'half', 'absent']) {
        await mark(0, 3, TODAY, s);
        expect((await attRow(3, TODAY)).status).toBe(s);
      }
      await mark(0, 3, TODAY, null);
      expect((await attRow(3, TODAY)).deleted_at).not.toBeNull();
    }));
  it('C0229 owner clears a wrong mark: removed; day shows unmarked', () =>
    scenario(async () => {
      await mark(0, 3, day(2), 'present');
      await mark(0, 3, day(2), null);
      const live = await row(
        'SELECT count(*)::int n FROM company_attendance WHERE member_id=$1 AND day=$2 AND deleted_at IS NULL',
        [mem(3), day(2)],
      );
      expect(live.n).toBe(0);
    }));
  it('C0179 yesterday allowed', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(1),
            'present',
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0180 tomorrow allowed on the server (today+1), day after tomorrow refused', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(-1),
            'present',
          ]),
        ),
      ).toBe('ok');
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(-2),
            'present',
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));
  it('C0181 401 days ago refused; 400 allowed', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(401),
            'present',
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(400),
            'present',
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0182 worker marked not employed: attendance refused', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_employment_set($1,$2,false)', [env.g.groupId, mem(3)]),
      );
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(1),
            'present',
          ]),
        ),
      ).toMatch(/UNKNOWN_MEMBER|insufficient/i);
    }));
  it('C0225 worker left on the 20th: days after the 20th cannot be marked', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_employment_set($1,$2,false,$3)', [env.g.groupId, mem(3), day(10)]),
      );
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(5),
            'present',
          ]),
        ),
      ).toMatch(/UNKNOWN_MEMBER|insufficient/i);
    }));
  it('C0183 attendance for a manager refused (employees only)', () =>
    scenario(async () => {
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(1),
            day(1),
            'present',
          ]),
        ),
      ).toMatch(/UNKNOWN_MEMBER|insufficient/i);
    }));
  it('C0184 manager marks attendance for her team', () =>
    scenario(async () => {
      expect(
        await tryAs(1, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(2),
            day(1),
            'present',
          ]),
        ),
      ).toBe('ok');
    }));
  it('C0185 manager marks a worker on another team: refused', () =>
    scenario(async () => {
      expect(
        await tryAs(1, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(1),
            'present',
          ]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0187 employee marks himself present: server refuses', () =>
    scenario(async () => {
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            day(1),
            'present',
          ]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0196 Sunday marks count as normal days (no weekly-off rule)', () =>
    scenario(async () => {
      // Start from yesterday: on a Sunday, today already carries the fixture's own attendance.
      let d = day(1);
      while (new Date(`${d}T00:00:00Z`).getUTCDay() !== 0) {
        const x = new Date(`${d}T00:00:00Z`);
        x.setUTCDate(x.getUTCDate() - 1);
        d = x.toISOString().slice(0, 10);
      }
      for (const m of [2, 3, 4]) await mark(0, m, d, 'present');
      expect(
        (
          await row('SELECT count(*)::int n FROM company_attendance WHERE day=$1 AND status=$2', [
            d,
            'present',
          ])
        ).n,
      ).toBe(3);
    }));
});

describe('attendance and tasks through the assistant gate', () => {
  const agentAs = async <T>(i: number, run: () => Promise<T>): Promise<T> => {
    await q('SAVEPOINT agent');
    try {
      await q("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({
          sub: env.g.profileIds[i],
          role: 'authenticated',
          client_id: 'assistant-one',
        }),
      ]);
      await q('SET LOCAL ROLE authenticated');
      const out = await run();
      await q('RESET ROLE');
      await q('RELEASE SAVEPOINT agent');
      return out;
    } catch (e) {
      await q('ROLLBACK TO SAVEPOINT agent');
      await q('RESET ROLE');
      throw e;
    }
  };
  const connect = async (i: number) => {
    await as(0, () => q('SELECT waves_company_agent_settings_set($1,true,false)', [env.g.groupId]));
    await as(i, () =>
      q('SELECT waves_company_agent_link($1,$2)', [env.g.groupId, 'assistant-one']),
    );
  };
  it('C0226 owner asks the assistant to mark Raju present: gate passes, mark is set', () =>
    scenario(async () => {
      await connect(0);
      const role = (
        await agentAs(0, () => q('SELECT waves_company_agent_gate($1) r', [env.g.groupId]))
      ).rows[0].r;
      expect(role).toBe('admin');
      await agentAs(0, () =>
        q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
          env.g.groupId,
          mem(3),
          TODAY,
          'present',
        ]),
      );
      expect((await attRow(3, TODAY)).status).toBe('present');
    }));
  it('C0227 employee asks the assistant to mark himself present: refused', () =>
    scenario(async () => {
      await connect(3);
      await agentAs(3, () => q('SELECT waves_company_agent_gate($1)', [env.g.groupId]));
      await expect(
        agentAs(3, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            mem(3),
            TODAY,
            'present',
          ]),
        ),
      ).rejects.toThrow(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0633 owner asks the assistant to give Raju a task: created through the agent tool', () =>
    scenario(async () => {
      await connect(0);
      await agentAs(0, () => q('SELECT waves_company_agent_gate($1)', [env.g.groupId]));
      const id = randomUUID();
      await agentAs(0, () =>
        q(
          "SELECT waves_company_work_set($1,$2,$3,$4,'Clean the mixer',NULL,'todo',NULL,NULL,NULL)",
          [env.g.groupId, id, mem(3), TODAY],
        ),
      );
      expect((await row('SELECT title FROM company_work_tasks WHERE id=$1', [id])).title).toBe(
        'Clean the mixer',
      );
    }));
});

// ---------------------------------------------------------------- leave
const casualType = async () =>
  (
    await row(
      "SELECT id FROM company_leave_types WHERE group_id=$1 AND kind='casual' AND deleted_at IS NULL",
      [env.g.groupId],
    )
  ).id as string;
const joined = (m: number, on: string) =>
  as(0, () =>
    q('SELECT waves_company_dates_set($1,$2,NULL,NULL,$3,false)', [env.g.groupId, mem(m), on]),
  );
const leave = (
  actor: number,
  m: number,
  start: string,
  end: string,
  opts: { half?: boolean; type?: string | null; id?: string } = {},
) =>
  as(actor, () =>
    q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,$6,$7,NULL,$8)', [
      env.g.groupId,
      opts.id ?? randomUUID(),
      mem(m),
      start,
      end,
      opts.half ?? false,
      'casual',
      opts.type === undefined ? null : opts.type,
    ]),
  );
const leaveRow = (id: string) =>
  row('SELECT status,half_day,deleted_at,leave_type_id FROM company_leave WHERE id=$1', [id]);
const balance = async (m: number, type: string, asOf = TODAY) =>
  Number(
    (
      await row('SELECT waves_company_leave_balance($1,$2,$3,$4) b', [
        env.g.groupId,
        mem(m),
        type,
        asOf,
      ])
    ).b,
  );
const lid = async (
  actor: number,
  m: number,
  start: string,
  end: string,
  opts: { half?: boolean } = {},
) => {
  const id = randomUUID();
  await leave(actor, m, start, end, { ...opts, id });
  return id;
};
const decide = (actor: number, id: string, approve = true) =>
  as(actor, () =>
    q('SELECT waves_company_leave_decide($1,$2,$3,NULL)', [env.g.groupId, id, approve]),
  );
const longAgo = () => day(200);

describe('leave', () => {
  it('C0241 manager approves Raju leave: Raju is notified; balance drops by 2', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const t = await casualType();
      const before = await balance(2, t);
      const id = await lid(2, 2, day(5), day(4));
      expect((await leaveRow(id)).status).toBe('pending');
      await decide(1, id);
      expect((await leaveRow(id)).status).toBe('approved');
      expect(before - (await balance(2, t))).toBe(2);
      const n = await row(
        "SELECT title FROM notifications WHERE profile_id=$1 AND kind='company_leave_approved'",
        [env.g.profileIds[2]],
      );
      expect(n.title).toBe('Your leave was approved');
    }));
  it('C0243 leave overlapping an approved leave is refused', () =>
    scenario(async () => {
      await joined(2, longAgo());
      await leave(0, 2, day(5), day(4));
      expect(
        await tryAs(2, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,NULL)', [
            env.g.groupId,
            randomUUID(),
            mem(2),
            day(4),
            day(3),
            'casual',
          ]),
        ),
      ).toMatch(/overlap/);
    }));
  it('C0244 half day on a date saved as half-day leave', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const id = await lid(2, 2, day(5), day(5), { half: true });
      expect((await leaveRow(id)).half_day).toBe(true);
    }));
  it('C0245 half day across two dates refused', () =>
    scenario(async () => {
      await joined(2, longAgo());
      expect(
        await tryAs(2, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,true,$6,NULL,NULL)', [
            env.g.groupId,
            randomUUID(),
            mem(2),
            day(5),
            day(4),
            'casual',
          ]),
        ),
      ).toMatch(/half day/);
    }));
  it('C0246 Raju approves his own leave by API: refused', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const id = await lid(2, 2, day(5), day(5));
      expect(
        await tryAs(2, () =>
          q('SELECT waves_company_leave_decide($1,$2,true,NULL)', [env.g.groupId, id]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0247 Raju withdraws a pending request: removed', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const id = await lid(2, 2, day(5), day(5));
      await as(2, () => q('SELECT waves_company_leave_remove($1,$2)', [env.g.groupId, id]));
      expect((await leaveRow(id)).deleted_at).not.toBeNull();
    }));
  it('C0248 Raju cannot withdraw an approved leave; owner/manager can', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const id = await lid(2, 2, day(5), day(5));
      await decide(1, id);
      expect(
        await tryAs(2, () => q('SELECT waves_company_leave_remove($1,$2)', [env.g.groupId, id])),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
      expect(
        await tryAs(1, () => q('SELECT waves_company_leave_remove($1,$2)', [env.g.groupId, id])),
      ).toBe('ok');
    }));
  it('C0249 owner records leave directly for Raju: approved at once', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const id = await lid(0, 2, day(5), day(5));
      expect((await leaveRow(id)).status).toBe('approved');
    }));
  it('C0250 owner adds leave type Earned 1.5 days/month carry cap 30: saved; balances derive from it', () =>
    scenario(async () => {
      await joined(2, day(61));
      const t = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_leave_type_set($1,$2,$3,$4,$5,$6,NULL,true,false,true)', [
          env.g.groupId,
          t,
          'Earned',
          1.5,
          true,
          30,
        ]),
      );
      expect(
        await row(
          'SELECT accrual_days_per_month a, carry_forward_cap c FROM company_leave_types WHERE id=$1',
          [t],
        ),
      ).toMatchObject({ a: '1.50', c: '30.00' });
      const b = await balance(2, t);
      expect(b).toBeGreaterThanOrEqual(3);
      expect(b % 1.5).toBe(0);
    }));
  it('C0251 default types on a new company: Casual 1/month carry, Sick 1/month resets yearly', () =>
    scenario(async () => {
      const r = (
        await q(
          'SELECT name,kind,accrual_days_per_month a,carry_forward c FROM company_leave_types WHERE group_id=$1 ORDER BY name',
          [env.g.groupId],
        )
      ).rows;
      expect(r).toEqual([
        { name: 'Casual', kind: 'casual', a: '1.00', c: true },
        { name: 'Sick', kind: 'sick', a: '1.00', c: false },
      ]);
    }));
  const monthStart = () => TODAY.slice(0, 8) + '01';
  const addDays = (iso: string, n: number) => {
    const d = new Date(`${iso}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  };
  const customType = async (accrual: number, overdraw: boolean) => {
    const t = randomUUID();
    await as(0, () =>
      q('SELECT waves_company_leave_type_set($1,$2,$3,$4,false,NULL,NULL,true,$5,true)', [
        env.g.groupId,
        t,
        'T' + accrual,
        accrual,
        overdraw,
      ]),
    );
    return t;
  };
  it('C0252 balance 0.5, ask 2 days, overdraw off: approval refused, short by 1.5', () =>
    scenario(async () => {
      await joined(2, monthStart());
      const t = await customType(0.5, false);
      const id = randomUUID();
      await as(2, () =>
        q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,$7)', [
          env.g.groupId,
          id,
          mem(2),
          monthStart(),
          addDays(monthStart(), 1),
          'casual',
          t,
        ]),
      );
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_leave_decide($1,$2,true,NULL)', [env.g.groupId, id]),
        ),
      ).toMatch(/INSUFFICIENT_BALANCE: short by 1\.5/);
    }));
  it('C0253 overdraw allowed: approval allowed; balance goes negative', () =>
    scenario(async () => {
      await joined(2, monthStart());
      const t = await customType(0.5, true);
      const id = await (async () => {
        const i = randomUUID();
        await as(2, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,$7)', [
            env.g.groupId,
            i,
            mem(2),
            monthStart(),
            addDays(monthStart(), 1),
            'casual',
            t,
          ]),
        );
        return i;
      })();
      await decide(0, id);
      expect(await balance(2, t, monthStart())).toBeLessThan(0);
    }));
  it('C0256 owner back-dates leave to before the joining date: refused', () =>
    scenario(async () => {
      await joined(2, day(10));
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,NULL)', [
            env.g.groupId,
            randomUUID(),
            mem(2),
            day(20),
            day(19),
            'casual',
          ]),
        ),
      ).toMatch(/before joining/);
    }));
  it('C0257 two requests, balance covers one: second approval refused, never double-spent', () =>
    scenario(async () => {
      await joined(2, monthStart());
      const t = await customType(3, false);
      const mk = async (a: number, b: number) => {
        const i = randomUUID();
        await as(2, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,$7)', [
            env.g.groupId,
            i,
            mem(2),
            addDays(monthStart(), a),
            addDays(monthStart(), b),
            'casual',
            t,
          ]),
        );
        return i;
      };
      const a = await mk(2, 3),
        b = await mk(5, 6);
      await decide(1, a);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_leave_decide($1,$2,true,NULL)', [env.g.groupId, b]),
        ),
      ).toMatch(/INSUFFICIENT_BALANCE/);
      expect((await leaveRow(b)).status).toBe('pending');
    }));
  it('C0258 leave type removed while in use: past requests keep their type; new requests cannot use it', () =>
    scenario(async () => {
      await joined(2, longAgo());
      const t = await casualType();
      const id = randomUUID();
      await leave(0, 2, day(5), day(5), { id, type: t });
      await as(0, () => q('SELECT waves_company_leave_type_remove($1,$2)', [env.g.groupId, t]));
      expect((await leaveRow(id)).leave_type_id).toBe(t);
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,$7)', [
            env.g.groupId,
            randomUUID(),
            mem(2),
            day(8),
            day(8),
            'casual',
            t,
          ]),
        ),
      ).toMatch(/leave type/);
    }));
  it('C0259 vendor login asks for leave: refused', () =>
    scenario(async () => {
      const v = await addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [mem(4)]);
      const r = await join(await invite(0, v), 4);
      expect(r).toMatchObject({ ok: true });
      expect(
        await tryAs(4, () =>
          q('SELECT waves_company_leave_set($1,$2,$3,$4,$5,false,$6,NULL,NULL)', [
            env.g.groupId,
            randomUUID(),
            r.member_id,
            day(1),
            day(1),
            'casual',
          ]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
});

describe('holidays and events', () => {
  const hol = (actor: number, start: string, end: string, name = 'Pongal') =>
    as(actor, () =>
      q('SELECT waves_company_holiday_set($1,$2,$3,$4,$5)', [
        env.g.groupId,
        randomUUID(),
        start,
        end,
        name,
      ]),
    );
  it('C0199 owner adds holiday Pongal: saved (paid-holiday day count is in the core test)', () =>
    scenario(async () => {
      await hol(0, day(-10), day(-10));
      expect(
        (
          await row('SELECT count(*)::int n FROM company_holidays WHERE group_id=$1 AND name=$2', [
            env.g.groupId,
            'Pongal',
          ])
        ).n,
      ).toBe(1);
    }));
  it('C0260 holiday of 3 days shows for every live member', () =>
    scenario(async () => {
      await hol(0, day(-8), day(-10), 'Eid al-Fitr');
      for (const i of [1, 2, 3, 4]) {
        const r = await as(i, () =>
          q(
            'SELECT start_day,end_day FROM company_holidays WHERE group_id=$1 AND deleted_at IS NULL',
            [env.g.groupId],
          ),
        );
        expect(r.rows).toHaveLength(1);
      }
    }));
  it('C0262 holiday removed after a paid wage run: wages unchanged', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_holiday_set($1,$2,$3,$4,$5)', [
          env.g.groupId,
          id,
          day(3),
          day(3),
          'Local',
        ]),
      );
      const pid = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(6),
          day(1),
          TODAY,
          JSON.stringify([
            {
              paymentEntryId: pid,
              memberId: mem(3),
              calcMode: 'days_rate',
              days: '6',
              rateMinor: '80000',
              claimIds: [],
              expectedGrossMinor: '480000',
              expectedRecoveryMinor: '0',
              expectedNetMinor: '480000',
            },
          ]),
        ]),
      );
      await as(0, () => q('SELECT waves_company_holiday_remove($1,$2)', [env.g.groupId, id]));
      expect((await row('SELECT amount FROM company_entries WHERE id=$1', [pid])).amount).toBe(
        '480000',
      );
    }));
  it('C0263 manager adds a holiday: refused (owner only)', () =>
    scenario(async () => {
      expect(
        await tryAs(1, () =>
          q('SELECT waves_company_holiday_set($1,$2,$3,$4,$5)', [
            env.g.groupId,
            randomUUID(),
            day(-3),
            day(-3),
            'X',
          ]),
        ),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0267 employee does not see an event he is not named in', () =>
    scenario(async () => {
      await as(0, () =>
        q("SELECT waves_company_event_set($1,$2,'Safety talk',$3,NULL,NULL,$4)", [
          env.g.groupId,
          randomUUID(),
          day(-2),
          [mem(2)],
        ]),
      );
      const seen3 = await as(3, () =>
        q('SELECT id FROM company_events WHERE group_id=$1', [env.g.groupId]),
      );
      const seen2 = await as(2, () =>
        q('SELECT id FROM company_events WHERE group_id=$1', [env.g.groupId]),
      );
      expect(seen3.rows).toHaveLength(0);
      expect(seen2.rows).toHaveLength(1);
    }));
});

// ---------------------------------------------------------------- daily work
const wset = (
  actor: number,
  id: string,
  m: number | string,
  over: {
    day?: string;
    title?: string;
    status?: string;
    reason?: string | null;
    project?: string | null;
  } = {},
) =>
  as(actor, () =>
    q('SELECT waves_company_work_set($1,$2,$3,$4,$5,$6,$7,$8,NULL,NULL)', [
      env.g.groupId,
      id,
      typeof m === 'number' ? mem(m) : m,
      over.day ?? TODAY,
      over.title ?? 'Pour slab',
      over.project ?? null,
      over.status ?? 'todo',
      over.reason ?? null,
    ]),
  );
const task = async (actor: number, m: number | string, over = {}) => {
  const id = randomUUID();
  await wset(actor, id, m, over);
  return id;
};
describe('daily work tasks', () => {
  it('C0607 Raju marks Blocked without a reason: refused', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await expect(wset(3, id, 3, { status: 'blocked' })).rejects.toThrow(/blocked reason/);
    }));
  it('C0608 blocked reason of 121 characters refused', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await expect(wset(3, id, 3, { status: 'blocked', reason: 'x'.repeat(121) })).rejects.toThrow(
        /too long/,
      );
      await wset(3, id, 3, { status: 'blocked', reason: 'x'.repeat(120) });
    }));
  it('C0609 task title of 201 characters refused', () =>
    scenario(async () => {
      await expect(task(0, 3, { title: 'x'.repeat(201) })).rejects.toThrow(/title/);
      await task(0, 3, { title: 'x'.repeat(200) });
    }));
  it('C0611 responsible person also added as helper: refused', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await expect(
        as(0, () =>
          q('SELECT waves_company_work_helpers_set($1,$2,$3)', [env.g.groupId, id, [mem(3)]]),
        ),
      ).rejects.toThrow(/responsible person/);
    }));
  it('C0612 helper adds a photo of the finished work; removes only his own', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await as(0, () =>
        q('SELECT waves_company_work_helpers_set($1,$2,$3)', [env.g.groupId, id, [mem(4)]]),
      );
      const photo = async (caller: number) => {
        const key = `${id}/${randomUUID()}/${randomUUID()}.jpg`;
        const aid = key.split('/')[1]!;
        await q("SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')", [
          env.g.profileIds[caller],
          env.g.groupId,
          key,
        ]);
        await q("SELECT waves_storage_record($1,$2,'company-entry-images',$3,100,'image/jpeg')", [
          env.g.profileIds[caller],
          env.g.groupId,
          key,
        ]);
        await as(caller, () =>
          q(
            'SELECT waves_attach_company_task_image(p_task_id => $1, p_storage_path => $2, p_attachment_id => $3)',
            [id, key, aid],
          ),
        );
        return aid;
      };
      const mine = await photo(4);
      const owners = await photo(0);
      expect(
        await tryAs(4, () => q('SELECT waves_remove_company_task_image($1)', [owners])),
      ).not.toBe('ok');
      expect(await tryAs(4, () => q('SELECT waves_remove_company_task_image($1)', [mine]))).toBe(
        'ok',
      );
    }));
  it('C0613 owner sets priority (urgent / very urgent): saved', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await as(0, () =>
        q("SELECT waves_company_work_priority_set($1,$2,'very_urgent')", [env.g.groupId, id]),
      );
      expect(
        (await row('SELECT priority FROM company_work_tasks WHERE id=$1', [id])).priority,
      ).toBe('very_urgent');
    }));
  it('C0616 owner assigns a task to a manager: allowed', () =>
    scenario(async () => {
      await task(0, 1);
      expect(
        (await row('SELECT count(*)::int n FROM company_work_tasks WHERE member_id=$1', [mem(1)]))
          .n,
      ).toBe(1);
    }));
  it('C0617 manager assigns a task to a worker outside her team: refused', () =>
    scenario(async () => {
      await expect(task(1, 3)).rejects.toThrow(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0618 employee assigns a task to a co-worker: refused; self tasks allowed', () =>
    scenario(async () => {
      await expect(task(3, 4)).rejects.toThrow(/NOT_ALLOWED|insufficient/i);
      await task(3, 3);
    }));
  it('C0619 owner plans a task 8 days ahead: allowed (no week limit)', () =>
    scenario(async () => {
      await task(0, 3, { day: day(-8) });
      await task(0, 3, { day: day(-700) });
    }));
  it('C0621 task number: per-company running number', () =>
    scenario(async () => {
      const a = await task(0, 3),
        b = await task(0, 4);
      const s = (
        await q('SELECT seq FROM company_work_tasks WHERE id = ANY($1) ORDER BY seq', [[a, b]])
      ).rows.map((r) => Number(r.seq));
      expect(s[1]! - s[0]!).toBe(1);
    }));
  it('C0622 owner removes a task: gone for everyone', () =>
    scenario(async () => {
      const id = await task(0, 3);
      await as(0, () => q('SELECT waves_company_work_remove($1,$2)', [env.g.groupId, id]));
      const seen = await as(3, () =>
        q('SELECT id FROM company_work_tasks WHERE id=$1 AND deleted_at IS NULL', [id]),
      );
      expect(seen.rows).toHaveLength(0);
    }));
  it('C0623 employee removes a task the owner made: refused', () =>
    scenario(async () => {
      const id = await task(0, 3);
      expect(
        await tryAs(3, () => q('SELECT waves_company_work_remove($1,$2)', [env.g.groupId, id])),
      ).toMatch(/NOT_ALLOWED|insufficient/i);
    }));
  it('C0635 Raju sees only his own tasks and tasks he helps on', () =>
    scenario(async () => {
      const mine = await task(0, 3),
        other = await task(0, 2),
        helped = await task(0, 2);
      await as(0, () =>
        q('SELECT waves_company_work_helpers_set($1,$2,$3)', [env.g.groupId, helped, [mem(3)]]),
      );
      const ids = (
        await as(3, () =>
          q('SELECT id FROM company_work_tasks WHERE group_id=$1 AND deleted_at IS NULL', [
            env.g.groupId,
          ]),
        )
      ).rows.map((r) => r.id);
      expect(ids.sort()).toEqual([mine, helped].sort());
      expect(ids).not.toContain(other);
    }));
  it('C0636 task for a worker without the app (ghost): allowed', () =>
    scenario(async () => {
      const gm = randomUUID();
      await q(
        "INSERT INTO group_members(id,group_id,ghost_name,role,joined_via) VALUES($1,$2,'NoPhone','member','ghost')",
        [gm, env.g.groupId],
      );
      await task(0, gm);
    }));
  it('C0637 task for a worker marked not employed: refused', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_employment_set($1,$2,false)', [env.g.groupId, mem(3)]),
      );
      await expect(task(0, 3)).rejects.toThrow(/UNKNOWN_MEMBER|insufficient/i);
    }));
});
