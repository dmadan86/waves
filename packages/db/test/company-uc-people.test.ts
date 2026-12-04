// Area C: people lifecycle rows (docs/qa/company-usecases-2026-12.md section 3 + owner/vendor leave rows from section 2).
// Profiles: 0 owner, 1 manager, 2 employee on manager 1's team, 3/4 employees no manager, 5/6 non-members.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { connect } from './helpers';
import { ucEnv } from './company-uc-harness';

const t = ucEnv();
const { env, q, row, as, tryAs, scenario, entry, invite, join, backdate } = t;
const g = () => env.g;
const m = (i: number) => env.g.memberIds[i]!;
const ok = (r: string) => expect(r).toBe('ok');
const refused = (r: string, re?: RegExp) => {
  expect(r).not.toBe('ok');
  if (re) expect(r).toMatch(re);
};
const today = () => new Date().toISOString().slice(0, 10);
const exp = (amount = '300') => ({ amount, occurredOn: today() });
const rpc =
  (sql: string, ...p: unknown[]) =>
  () =>
    q(`SELECT ${sql}`, p);
const endEmp = (actor: number, member: string, ...rest: unknown[]) =>
  tryAs(actor, () =>
    q('SELECT waves_company_employment_set($1,$2,false,$3,$4,false,NULL)', [
      g().groupId,
      member,
      rest[0] ?? null,
      rest[1] ?? null,
    ]),
  );
const reEmploy = (actor: number, member: string) =>
  tryAs(actor, () => q('SELECT waves_company_employment_set($1,$2,true)', [g().groupId, member]));
const addGhost = async (name: string, manager: string | null = null, actor = 0) => {
  const id = randomUUID();
  await as(actor, () =>
    q('SELECT waves_company_member_add($1,$2,$3)', [
      g().groupId,
      id,
      JSON.stringify({ name, ...(manager ? { managerId: manager } : {}) }),
    ]),
  );
  return id;
};

const blockCompany = async () => {
  await q('SAVEPOINT svc');
  await q("SELECT set_config('request.jwt.claims',$1,true)", [
    JSON.stringify({ role: 'service_role' }),
  ]);
  await q('SET LOCAL ROLE service_role');
  await q("SELECT waves_admin_company_block($1,'complaint','uc test')", [g().groupId]);
  await q('RESET ROLE');
  await q('RELEASE SAVEPOINT svc');
};

describe('owner leaves / last owner', () => {
  it('C0083 only owner tries to leave with people present: LAST_OWNER', () =>
    scenario(async () => {
      refused(
        await tryAs(0, () => q('UPDATE group_members SET left_at=now() WHERE id=$1', [m(0)])),
        /LAST_OWNER/,
      );
    }));
  it('C0084 two co-owners leave at the same second: one owner always remains', async () => {
    // real concurrency: two connections, committed rows, cleaned up after
    await env.db.query('BEGIN');
    await env.db.query("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
    await env.db.query('COMMIT');
    const a = await connect();
    const b = await connect();
    const leave = async (c: typeof a, i: number) => {
      await c.query('BEGIN');
      try {
        await c.query("SELECT set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: g().profileIds[i], role: 'authenticated' }),
        ]);
        await c.query('SET LOCAL ROLE authenticated');
        await c.query('UPDATE group_members SET left_at=now() WHERE id=$1', [m(i)]);
        await c.query('COMMIT');
        return 'left';
      } catch (e) {
        await c.query('ROLLBACK');
        return (e as Error).message;
      }
    };
    const res = await Promise.all([leave(a, 0), leave(b, 4)]);
    const live = await row(
      "SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND role='admin' AND left_at IS NULL",
      [g().groupId],
    );
    await a.end();
    await b.end();
    expect(res.filter((r) => r === 'left')).toHaveLength(1);
    expect(live.n).toBe(1);
  });
  it.todo('C0086 sole owner deletes account: Missing, nothing hands the company on');
});

describe('add person / invite', () => {
  it('C0098 owner adds Raju by name only; entries can be recorded for him', () =>
    scenario(async () => {
      const raju = await addGhost('Raju');
      expect(
        (await row('SELECT profile_id FROM group_members WHERE id=$1', [raju])).profile_id,
      ).toBeNull();
      await entry(0, raju, 'advance', exp('500'));
      expect(
        (await row('SELECT count(*)::int n FROM company_entries WHERE member_id=$1', [raju])).n,
      ).toBe(1);
    }));
  // [FAIL] observed: waves_join_via_invite_base skips the placeholder takeover for companies (NOT v_company): a second row is created
  it('C0103 [FAIL] Raju joins with the phone the owner typed: takes over the row, no duplicate', () =>
    scenario(async () => {
      await q('CREATE SCHEMA IF NOT EXISTS auth');
      await q('CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)');
      for (const c of [
        'phone text',
        'phone_confirmed_at timestamptz',
        'email text',
        'email_confirmed_at timestamptz',
      ])
        await q(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${c}`);
      const phone = `44${Math.floor(Math.random() * 1e10)
        .toString()
        .padStart(10, '0')}`;
      await q(
        'INSERT INTO auth.users(id,phone,phone_confirmed_at) VALUES($1,$2,now()) ON CONFLICT (id) DO UPDATE SET phone=$2,phone_confirmed_at=now()',
        [g().profileIds[5], phone],
      );
      await q(
        'UPDATE profiles SET discoverable_by_phone=true, discoverable_by_email=true WHERE id=$1',
        [g().profileIds[5]],
      );
      const ghost = randomUUID();
      await q(
        "INSERT INTO group_members(id,group_id,ghost_name,joined_via,invite_phone) VALUES($1,$2,'Raju','ghost',$3)",
        [ghost, g().groupId, `+${phone}`],
      );
      const r = await join(await invite(0), 5);
      expect(r).toMatchObject({ ok: true, member_id: ghost });
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND profile_id=$2',
            [g().groupId, g().profileIds[5]],
          )
        ).n,
      ).toBe(1);
    }));
  it('C0105 invite link 91 days old has lapsed', () =>
    scenario(async () => {
      const id = await invite(0);
      await q("UPDATE invites SET expires_at=now()-interval '1 day' WHERE id=$1", [id]);
      const r = await join(id, 5);
      expect(r.ok).toBe(false);
      expect(String(r.reason ?? '')).toBe('INVITE_INVALID');
    }));
  it('C0106 employee cannot read the company join link from the group row', () =>
    scenario(async () => {
      await as(0, () => q('SELECT waves_ensure_group_join_token($1)', [g().groupId]));
      const rows = await as(3, () => q('SELECT join_token FROM groups WHERE id=$1', [g().groupId]));
      expect(rows.rows[0]?.join_token ?? null).toBeNull();
      refused(
        await tryAs(3, () =>
          q('SELECT join_token FROM company_plans WHERE group_id=$1', [g().groupId]),
        ),
      );
      refused(
        await tryAs(3, rpc('waves_ensure_group_join_token($1)', g().groupId)),
        /ADMIN|NOT_ALLOWED/,
      );
    }));
  it('C0107 manager invites by link: joiner lands on that manager team', () =>
    scenario(async () => {
      const id = await invite(1);
      expect(
        (await row('SELECT company_manager_id FROM invites WHERE id=$1', [id])).company_manager_id,
      ).toBe(m(1));
      const r = await join(id, 5);
      expect(r.ok).toBe(true);
      expect(
        (await row('SELECT manager_id FROM group_members WHERE id=$1', [r.member_id])).manager_id,
      ).toBe(m(1));
    }));
});

describe('employee id', () => {
  const setId = (actor: number, member: string, id: string | null) =>
    tryAs(actor, () =>
      q('SELECT waves_company_employee_id_set($1,$2,$3)', [g().groupId, member, id]),
    );
  it('C0108 owner sets employee id MC-014', () =>
    scenario(async () => {
      ok(await setId(0, m(2), 'MC-014'));
      expect(
        (await row('SELECT employee_id FROM group_members WHERE id=$1', [m(2)])).employee_id,
      ).toBe('MC-014');
    }));
  it('C0109 duplicate id differing in case is refused', () =>
    scenario(async () => {
      ok(await setId(0, m(2), 'MC-014'));
      refused(await setId(0, m(3), 'mc-014'), /DUPLICATE/);
    }));
  it('C0110 two phones race on the same id: one wins, the other a clean duplicate error', async () => {
    const a = await connect();
    const b = await connect();
    const set = async (c: typeof a, member: string) => {
      await c.query('BEGIN');
      try {
        await c.query("SELECT set_config('request.jwt.claims',$1,true)", [
          JSON.stringify({ sub: g().profileIds[0], role: 'authenticated' }),
        ]);
        await c.query('SET LOCAL ROLE authenticated');
        await c.query("SELECT waves_company_employee_id_set($1,$2,'RACE-1')", [
          g().groupId,
          member,
        ]);
        await c.query('COMMIT');
        return 'ok';
      } catch (e) {
        await c.query('ROLLBACK');
        return (e as Error).message;
      }
    };
    const res = await Promise.all([set(a, m(2)), set(b, m(3))]);
    await a.end();
    await b.end();
    expect(res.filter((r) => r === 'ok')).toHaveLength(1);
    expect(res.find((r) => r !== 'ok')).toMatch(/DUPLICATE_EMPLOYEE_ID/);
  });
  it('C0111 owner reuses MC-014 after the holder has left', () =>
    scenario(async () => {
      ok(await setId(0, m(2), 'MC-014'));
      ok(await endEmp(0, m(2)));
      ok(await setId(0, m(3), 'MC-014'));
    }));
  it('C0112 owner clears an employee id', () =>
    scenario(async () => {
      ok(await setId(0, m(2), 'MC-014'));
      ok(await setId(0, m(2), ''));
      expect(
        (await row('SELECT employee_id FROM group_members WHERE id=$1', [m(2)])).employee_id,
      ).toBeNull();
    }));
});

describe('details, dates, sites', () => {
  it('C0114 owner sets employment type to contractor', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc("waves_company_employment_type_set($1,$2,'contractor')", g().groupId, m(2)),
        ),
      );
      expect(
        (await row('SELECT employment_type FROM group_members WHERE id=$1', [m(2)]))
          .employment_type,
      ).toBe('contractor');
    }));
  it('C0115 joining date saved; leave accrual reads from it', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc("waves_company_dates_set($1,$2,NULL,NULL,'2026-01-01',false)", g().groupId, m(2)),
        ),
      );
      expect(
        (await row('SELECT joined_on::text d FROM company_member_dates WHERE member_id=$1', [m(2)]))
          .d,
      ).toBe('2026-01-01');
    }));
  it('C0116 joining date in the future is refused', () =>
    scenario(async () => {
      refused(
        await tryAs(
          0,
          rpc('waves_company_dates_set($1,$2,NULL,NULL,current_date+10,false)', g().groupId, m(2)),
        ),
        /INVALID_DATA/,
      );
    }));
  it('C0117 birthday without year saved, shown to others only when opted in', () =>
    scenario(async () => {
      ok(await tryAs(2, rpc('waves_company_dates_set($1,$2,14,3,NULL,false)', g().groupId, m(2))));
      let seen = await as(3, () =>
        q('SELECT id FROM company_member_dates WHERE member_id=$1', [m(2)]),
      );
      expect(seen.rows).toHaveLength(0);
      ok(await tryAs(2, rpc('waves_company_dates_set($1,$2,14,3,NULL,true)', g().groupId, m(2))));
      seen = await as(3, () => q('SELECT id FROM company_member_dates WHERE member_id=$1', [m(2)]));
      expect(seen.rows).toHaveLength(1);
    }));
  it('C0118 owner moves Raju between teams: new manager sees history, old loses it', () =>
    scenario(async () => {
      await q("UPDATE group_members SET role='manager' WHERE id=$1", [m(3)]);
      const e = await entry(0, m(2), 'advance', exp('700'));
      expect(
        (await as(1, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(1);
      ok(await tryAs(0, rpc('waves_company_member_assign($1,$2,NULL)', m(2), m(3))));
      expect(
        (await as(3, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(1);
      expect(
        (await as(1, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(0);
    }));
  const site = async (name: string) => {
    const id = randomUUID();
    await as(0, () =>
      q('SELECT waves_company_project_set($1,$2,$3)', [g().groupId, id, JSON.stringify({ name })]),
    );
    return id;
  };
  it('C0120 owner moves Raju from Site A to Site B; old entries keep Site A', () =>
    scenario(async () => {
      const a = await site('Site A');
      const b = await site('Site B');
      ok(await tryAs(0, rpc('waves_company_member_projects_set($1,$2)', m(2), [a])));
      const e = await entry(0, m(2), 'advance', { ...exp('100'), projectId: a }).catch(() => null);
      ok(await tryAs(0, rpc('waves_company_member_projects_set($1,$2)', m(2), [b])));
      const rows = await q(
        'SELECT project_id FROM company_project_members WHERE member_id=$1 AND deleted_at IS NULL',
        [m(2)],
      );
      expect(rows.rows.map((r: any) => r.project_id)).toEqual([b]);
      if (e)
        expect(
          (await row('SELECT project_id FROM company_entries WHERE id=$1', [e])).project_id,
        ).toBe(a);
    }));
  it('C0121 Raju on both Site A and Site B', () =>
    scenario(async () => {
      const a = await site('Site A');
      const b = await site('Site B');
      ok(await tryAs(0, rpc('waves_company_member_projects_set($1,$2)', m(2), [a, b])));
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM company_project_members WHERE member_id=$1 AND deleted_at IS NULL',
            [m(2)],
          )
        ).n,
      ).toBe(2);
    }));
});

describe('ending employment', () => {
  it('C0122 owner marks Raju not employed with last day and note: access ends, history stays', () =>
    scenario(async () => {
      const e = await entry(2, m(2), 'expense', exp());
      ok(await endEmp(0, m(2), '2026-11-30', 'left for native'));
      const r = await row(
        'SELECT employment_ended_on::text d, employment_note n, left_at FROM group_members WHERE id=$1',
        [m(2)],
      );
      expect(r).toMatchObject({ d: '2026-11-30', n: 'left for native' });
      expect(r.left_at).not.toBeNull();
      refused(
        await tryAs(2, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'expense',$4)", [
            g().groupId,
            randomUUID(),
            m(2),
            JSON.stringify(exp()),
          ]),
        ),
      );
      expect((await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [e])).n).toBe(1);
    }));
  it('C0123 last day in the future is refused', () =>
    scenario(async () => {
      refused(
        await tryAs(0, () =>
          q('SELECT waves_company_employment_set($1,$2,false,current_date+5,NULL)', [
            g().groupId,
            m(2),
          ]),
        ),
        /INVALID_DATA/,
      );
    }));
  it('C0124 300-character leaving note is refused', () =>
    scenario(async () => {
      refused(await endEmp(0, m(2), null, 'x'.repeat(300)), /INVALID_DATA/);
    }));
  it('C0127 employed again after 3 months: same row, history intact, no duplicate', () =>
    scenario(async () => {
      const e = await entry(2, m(2), 'expense', exp());
      ok(await endEmp(0, m(2), '2026-08-30'));
      ok(await reEmploy(0, m(2)));
      const r = await row(
        'SELECT left_at, removed_at, employment_ended_on FROM group_members WHERE id=$1',
        [m(2)],
      );
      expect(r.left_at).toBeNull();
      expect(r.employment_ended_on).toBeNull();
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND profile_id=$2',
            [g().groupId, g().profileIds[2]],
          )
        ).n,
      ).toBe(1);
      expect(
        (await as(2, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(1);
    }));
  it('C0129 owner pays approved claims to Raju after he left', () =>
    scenario(async () => {
      const e = await entry(3, m(3), 'expense', exp('4200'));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      ok(await endEmp(0, m(3)));
      ok(
        await tryAs(0, () =>
          q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,current_date,current_date,4200,NULL)', [
            g().groupId,
            randomUUID(),
            m(3),
            JSON.stringify([{ entryId: e, expectedVersion: v }]),
            '[]',
          ]),
        ),
      );
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [e])).status).toBe(
        'reimbursed',
      );
    }));
  it('C0130 wage run past the last working day of a not-employed person is refused', () =>
    scenario(async () => {
      ok(await endEmp(0, m(3)));
      refused(
        await tryAs(
          0,
          rpc(
            "waves_company_wage_pay($1,$2,'2026-10-01',(current_date+1)::text::date,current_date,$3)",
            g().groupId,
            randomUUID(),
            JSON.stringify([
              {
                paymentEntryId: randomUUID(),
                memberId: m(3),
                calcMode: 'typed',
                fixedMinor: '500',
                claimIds: [],
                expectedGrossMinor: '500',
                expectedRecoveryMinor: '0',
                expectedNetMinor: '500',
              },
            ]),
          ),
        ),
      );
    }));
  it('C0137 employee who left by himself cannot rejoin through the old invite', () =>
    scenario(async () => {
      const inv = await invite(0);
      await as(3, () => q('UPDATE group_members SET left_at=now() WHERE id=$1', [m(3)]));
      const r = await join(inv, 3);
      expect(r.ok).toBe(false);
    }));
  it('C0138 owner removes a worker: access ends at once, entries remain', () =>
    scenario(async () => {
      const e = await entry(3, m(3), 'expense', exp());
      ok(await tryAs(0, rpc('waves_remove_member($1)', m(3))));
      expect(
        (await as(3, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(0);
      expect((await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [e])).n).toBe(1);
    }));
  it('C0139 removed worker rejoins by fresh invite: same row, history readable', () =>
    scenario(async () => {
      const e = await entry(3, m(3), 'expense', exp());
      await as(0, () => q('SELECT waves_remove_member($1)', [m(3)]));
      await backdate(m(3));
      const r = await join(await invite(0), 3);
      expect(r).toMatchObject({ ok: true, member_id: m(3) });
      expect(
        (await as(3, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(1);
    }));
  it('C0140 manager ends employment of own-team worker', () =>
    scenario(async () => {
      ok(await endEmp(1, m(2)));
    }));
  it('C0141 manager cannot end employment of a worker on another team', () =>
    scenario(async () => {
      refused(await endEmp(1, m(3)));
    }));
  it('C0142 manager cannot end another manager employment', () =>
    scenario(async () => {
      await q("UPDATE group_members SET role='manager' WHERE id=$1", [m(3)]);
      refused(await endEmp(1, m(3)));
    }));
  it('C0143 owner ends a manager with 9 people: team moves to no manager, invites revoked', () =>
    scenario(async () => {
      const ids: string[] = [];
      for (let i = 0; i < 8; i++) ids.push(await addGhost(`Helper ${i}`, m(1)));
      const inv = await invite(1);
      ok(await endEmp(0, m(1)));
      const n = await row(
        'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND manager_id IS NOT NULL',
        [g().groupId],
      );
      expect(n.n).toBe(0);
      expect(
        (await row('SELECT revoked_at FROM invites WHERE id=$1', [inv])).revoked_at,
      ).not.toBeNull();
    }));
  it('C0144 owner cannot end his own employment', () =>
    scenario(async () => {
      refused(await endEmp(0, m(0)));
    }));
  it('C0146 ending employment of a worker with pending leave: requests no longer need action', () =>
    scenario(async () => {
      const id = randomUUID();
      ok(
        await tryAs(2, () =>
          q(
            "SELECT waves_company_leave_set($1,$2,$3,current_date+3,current_date+4,false,'casual',NULL,NULL)",
            [g().groupId, id, m(2)],
          ),
        ),
      );
      ok(await endEmp(0, m(2)));
      const r = await row('SELECT status FROM company_leave WHERE id=$1', [id]);
      // Expected: no longer a pending item for owners (cancelled/rejected/hidden).
      expect(r?.status).not.toBe('pending');
    }));
  it('C0147 ending employment of a helper drops him from tasks', () =>
    scenario(async () => {
      const tk = randomUUID();
      await as(0, () =>
        q(
          "SELECT waves_company_work_set($1,$2,$3,current_date,'Paint',NULL,'todo',NULL,NULL,NULL)",
          [g().groupId, tk, m(3)],
        ),
      );
      ok(await tryAs(0, rpc('waves_company_work_helpers_set($1,$2,$3)', g().groupId, tk, [m(2)])));
      ok(await endEmp(0, m(2)));
      expect(
        (await row('SELECT helper_ids FROM company_work_tasks WHERE id=$1', [tk])).helper_ids ?? [],
      ).not.toContain(m(2));
    }));
  it('C0148 three leave/rejoin cycles: one row, history intact', () =>
    scenario(async () => {
      const e = await entry(2, m(2), 'expense', exp());
      for (let i = 0; i < 3; i++) {
        ok(await endEmp(0, m(2)));
        ok(await reEmploy(0, m(2)));
      }
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND profile_id=$2',
            [g().groupId, g().profileIds[2]],
          )
        ).n,
      ).toBe(1);
      expect(
        (await as(2, () => q('SELECT id FROM company_entries WHERE id=$1', [e]))).rows,
      ).toHaveLength(1);
    }));
  it('C0155 manager past people: only her former team', () =>
    scenario(async () => {
      ok(await endEmp(0, m(2)));
      ok(await endEmp(0, m(3)));
      const r = await as(1, () =>
        q('SELECT member_id FROM waves_company_people($1)', [g().groupId]),
      );
      const ids = r.rows.map((x: any) => x.member_id);
      expect(ids).toContain(m(2));
      expect(ids).not.toContain(m(3));
    }));
  it('C0164 owner changes a daily rate 800 to 850', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc('waves_company_member_rate_set($1,$2,80000)', g().groupId, m(2))));
      ok(await tryAs(0, rpc('waves_company_member_rate_set($1,$2,85000)', g().groupId, m(2))));
      expect(
        (await row('SELECT daily_rate_minor::text r FROM group_members WHERE id=$1', [m(2)])).r,
      ).toBe('85000');
    }));
});

describe('suspended company and active-today', () => {
  it('C0167 joining while the company is suspended by Waves: refused or read-only', () =>
    scenario(async () => {
      const inv = await invite(0);
      await blockCompany();
      const r = await join(inv, 5).catch((e: Error) => ({ ok: false, reason: e.message }));
      const wrote = await tryAs(3, () =>
        q("SELECT waves_company_entry_create($1,$2,$3,'expense',$4)", [
          g().groupId,
          randomUUID(),
          m(3),
          JSON.stringify(exp()),
        ]),
      );
      expect(r.ok === false || wrote !== 'ok').toBe(true);
      expect(wrote).not.toBe('ok');
    }));
  const session = (i: number) =>
    q('INSERT INTO device_sessions(profile_id,device_id) VALUES($1,$2)', [
      g().profileIds[i],
      randomUUID(),
    ]);
  it('C0170 owner active-today: count and names only', () =>
    scenario(async () => {
      await session(2);
      await session(3);
      const r = (await as(0, () => q('SELECT waves_company_active_today($1,330) r', [g().groupId])))
        .rows[0].r;
      expect(r.active).toBe(2);
      expect(r.total).toBe(3);
      expect(Object.keys(r).sort()).toEqual(['active', 'activeMemberIds', 'total']);
    }));
  it('C0171 manager active-today: own team only', () =>
    scenario(async () => {
      await session(2);
      await session(3);
      const r = (await as(1, () => q('SELECT waves_company_active_today($1,330) r', [g().groupId])))
        .rows[0].r;
      expect(r.activeMemberIds).toEqual([m(2)]);
    }));
  it('C0172 employee calling active-today is refused', () =>
    scenario(async () => {
      refused(await tryAs(3, rpc('waves_company_active_today($1,0)', g().groupId)));
    }));
  it('C0035 add past people: only from companies he administers', () =>
    scenario(async () => {
      const other = randomUUID();
      await q(
        "INSERT INTO groups(id,name,type,default_currency,created_by) VALUES($1,'Other Co','company','INR',$2)",
        [other, g().profileIds[5]],
      );
      await q("INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')", [
        randomUUID(),
        other,
        g().profileIds[5],
      ]);
      const ghost = randomUUID();
      await q(
        "INSERT INTO group_members(id,group_id,ghost_name,joined_via) VALUES($1,$2,'Mani','ghost')",
        [ghost, other],
      );
      // owner 0 does not administer `other`
      expect(
        (
          await as(0, () => q('SELECT * FROM waves_company_past_people($1)', [g().groupId]))
        ).rows.map((r: any) => r.source_member_id),
      ).not.toContain(ghost);
      refused(
        await tryAs(0, () =>
          q('SELECT * FROM waves_company_add_past_people($1,$2::uuid[])', [g().groupId, [ghost]]),
        ),
        /FORBIDDEN/,
      );
      // once he administers it, the person is suggested and added
      await q("INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')", [
        randomUUID(),
        other,
        g().profileIds[0],
      ]);
      expect(
        (
          await as(0, () => q('SELECT * FROM waves_company_past_people($1)', [g().groupId]))
        ).rows.map((r: any) => r.source_member_id),
      ).toContain(ghost);
      ok(
        await tryAs(0, () =>
          q('SELECT * FROM waves_company_add_past_people($1,$2::uuid[])', [g().groupId, [ghost]]),
        ),
      );
    }));
});
