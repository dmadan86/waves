// Area C: roles and permissions rows (docs/qa/company-usecases-2026-12.md section 2). Profiles: 0 owner,
// 1 manager, 2 employee on manager 1's team, 3/4 employees with no manager, 5/6 non-members.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const t = ucEnv();
const { env, q, row, as, tryAs, scenario, entry, approvalsOn } = t;
const g = () => env.g;
const m = (i: number) => env.g.memberIds[i]!;
const ok = (r: string) => expect(r).toBe('ok');
const refused = (r: string, re?: RegExp) => {
  expect(r).not.toBe('ok');
  if (re) expect(r).toMatch(re);
};
const exp = (amount = '300') => ({ amount, occurredOn: new Date().toISOString().slice(0, 10) });
const rpc =
  (sql: string, ...p: unknown[]) =>
  () =>
    q(`SELECT ${sql}`, p);

describe('roles', () => {
  it('C0043 owner makes Selvi a manager', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc("waves_set_member_role($1,'manager')", m(3))));
      expect((await row('SELECT role::text r FROM group_members WHERE id=$1', [m(3)])).r).toBe(
        'manager',
      );
      // her team only: employee 2 (on manager 1) is not visible to her in people list
      const names = await as(3, () => q('SELECT * FROM waves_company_people($1)', [g().groupId]));
      expect(names.rows.map((r: any) => r.member_id ?? r.id)).not.toContain(m(2));
    }));
  it('C0044 second owner sees everything and can approve and pay', () =>
    scenario(async () => {
      await approvalsOn();
      ok(await tryAs(0, rpc("waves_set_member_role($1,'admin')", m(4))));
      const e = await entry(3, m(3), 'expense', exp());
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      ok(await tryAs(4, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v)));
      const seen = await as(4, () =>
        q('SELECT id FROM company_entries WHERE group_id=$1', [g().groupId]),
      );
      expect(seen.rows.length).toBe(1);
    }));
  it('C0045 co-owner removes the first owner', () =>
    scenario(async () => {
      await q("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
      const r = await tryAs(4, rpc('waves_remove_member($1)', m(0)));
      // either rule is acceptable, but it must be deterministic and leave an owner
      const live = await row(
        "SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND role='admin' AND left_at IS NULL AND removed_at IS NULL",
        [g().groupId],
      );
      expect(live.n).toBeGreaterThanOrEqual(1);
      expect(typeof r).toBe('string');
    }));
  it('C0046 demote a manager who has a team is refused', () =>
    scenario(async () => {
      refused(
        await tryAs(0, rpc("waves_set_member_role($1,'member')", m(1))),
        /MANAGER_HAS_TEAM_OR_INVITES/,
      );
    }));
  it('C0047 demote manager holding float is refused', () =>
    scenario(async () => {
      await as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [m(2)]));
      await as(0, () =>
        q(
          "SELECT waves_company_pool_post($1,$2,$3,'allocation','1200000',NULL,current_date,NULL)",
          [g().groupId, randomUUID(), m(1)],
        ),
      );
      refused(await tryAs(0, rpc("waves_set_member_role($1,'member')", m(1))), /MANAGER_HAS_POOL/);
    }));
  it('C0048 manager cannot promote an employee', () =>
    scenario(async () => {
      refused(await tryAs(1, rpc("waves_set_member_role($1,'manager')", m(2))));
      expect((await row('SELECT role::text r FROM group_members WHERE id=$1', [m(2)])).r).toBe(
        'member',
      );
    }));
  it('C0049 manager cannot move employee to another manager', () =>
    scenario(async () => {
      await q("UPDATE group_members SET role='manager' WHERE id=$1", [m(3)]);
      refused(
        await tryAs(1, rpc('waves_company_member_assign($1,$2,NULL)', m(2), m(3))),
        /ADMIN_ONLY/,
      );
    }));
  it('C0050 manager people list: owners, self, own team only', () =>
    scenario(async () => {
      const r = await as(1, () => q('SELECT * FROM waves_company_people($1)', [g().groupId]));
      const ids = r.rows.map((x: any) => x.member_id ?? x.id);
      expect(ids).toContain(m(2));
      expect(ids).not.toContain(m(3));
      expect(ids).not.toContain(m(4));
    }));
  it('C0051 employee people list: self, owners, own manager only', () =>
    scenario(async () => {
      const r = await as(2, () => q('SELECT * FROM waves_company_people($1)', [g().groupId]));
      const ids = r.rows.map((x: any) => x.member_id ?? x.id);
      expect(ids).toContain(m(2));
      expect(ids).not.toContain(m(3));
      expect(ids).not.toContain(m(4));
    }));
  it('C0052 employee reads coworker entries by API: none', () =>
    scenario(async () => {
      await entry(3, m(3), 'expense', exp());
      const r = await as(2, () =>
        q('SELECT id FROM company_entries WHERE group_id=$1', [g().groupId]),
      );
      expect(r.rows).toHaveLength(0);
    }));
  it('C0053 employee cannot record an advance for himself', () =>
    scenario(async () => {
      refused(
        await tryAs(3, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'advance',$4)", [
            g().groupId,
            randomUUID(),
            m(3),
            JSON.stringify(exp()),
          ]),
        ),
      );
    }));
  it('C0054 employee cannot mark own attendance', () =>
    scenario(async () => {
      refused(
        await tryAs(
          3,
          rpc("waves_company_attendance_set($1,$2,current_date,'present',NULL)", g().groupId, m(3)),
        ),
      );
    }));
  it('C0055 employee cannot pay wages (ADMIN_ONLY)', () =>
    scenario(async () => {
      refused(
        await tryAs(
          3,
          rpc(
            "waves_company_wage_pay($1,$2,'2026-10-01','2026-10-31','2026-11-01',$3)",
            g().groupId,
            randomUUID(),
            JSON.stringify([]),
          ),
        ),
      );
    }));
  const line = (member: string, gross = '500') => ({
    paymentEntryId: randomUUID(),
    memberId: member,
    calcMode: 'typed',
    fixedMinor: gross,
    claimIds: [],
    expectedGrossMinor: gross,
    expectedRecoveryMinor: '0',
    expectedNetMinor: gross,
  });
  it('C0056 manager pays wages to a worker not on her team: refused', () =>
    scenario(async () => {
      refused(
        await tryAs(
          1,
          rpc(
            "waves_company_wage_pay($1,$2,'2026-10-01','2026-10-31','2026-11-01',$3)",
            g().groupId,
            randomUUID(),
            JSON.stringify([line(m(3))]),
          ),
        ),
      );
    }));
  it('C0057 manager cannot approve her own claim', () =>
    scenario(async () => {
      await approvalsOn();
      const e = await entry(1, m(1), 'expense', exp());
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      refused(await tryAs(1, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v)));
    }));
  it('C0058 manager company-paid purchase comes out of her pool', () =>
    scenario(async () => {
      await as(0, () =>
        q(
          "SELECT waves_company_pool_post($1,$2,$3,'allocation','5000000',NULL,current_date,NULL)",
          [g().groupId, randomUUID(), m(1)],
        ),
      );
      const before = await as(1, () =>
        q('SELECT waves_company_pool_balance($1,$2) b', [g().groupId, m(1)]),
      );
      ok(
        await tryAs(1, () =>
          q("SELECT waves_company_entry_create($1,$2,NULL,'expense',$3)", [
            g().groupId,
            randomUUID(),
            JSON.stringify({ ...exp('1800000'), paidByCompany: true }),
          ]),
        ),
      );
      const after = await as(1, () =>
        q('SELECT waves_company_pool_balance($1,$2) b', [g().groupId, m(1)]),
      );
      expect(BigInt(before.rows[0].b.balance) - BigInt(after.rows[0].b.balance)).toBe(1800000n);
    }));
  it('C0059 employee cannot record company-paid expense', () =>
    scenario(async () => {
      refused(
        await tryAs(3, () =>
          q("SELECT waves_company_entry_create($1,$2,NULL,'expense',$3)", [
            g().groupId,
            randomUUID(),
            JSON.stringify(exp()),
          ]),
        ),
      );
    }));
  it('C0060 manager cannot see another manager company-paid entries', () =>
    scenario(async () => {
      await q("UPDATE group_members SET role='manager' WHERE id=$1", [m(3)]);
      await as(0, () =>
        q(
          "SELECT waves_company_pool_post($1,$2,$3,'allocation','5000000',NULL,current_date,NULL)",
          [g().groupId, randomUUID(), m(3)],
        ),
      );
      const id = randomUUID();
      ok(
        await tryAs(3, () =>
          q("SELECT waves_company_entry_create($1,$2,NULL,'expense',$3)", [
            g().groupId,
            id,
            JSON.stringify({ ...exp('100000'), paidByCompany: true }),
          ]),
        ),
      );
      const r = await as(1, () => q('SELECT id FROM company_entries WHERE id=$1', [id]));
      expect(r.rows).toHaveLength(0);
    }));
  it('C0064 live vendor login cannot become employee (VENDOR_ROLE)', () =>
    scenario(async () => {
      const v = await t.addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [m(4)]);
      await t.join(await t.invite(0, v), 4);
      const vm = (await row('SELECT member_id FROM company_vendors WHERE id=$1', [v])).member_id;
      refused(await tryAs(0, rpc("waves_set_member_role($1,'member')", vm)));
      refused(await tryAs(0, rpc("waves_set_member_role($1,'manager')", vm)));
    }));
  it('C0062 vendor cannot add employee expense; C0063 vendor sees no people', () =>
    scenario(async () => {
      const v = await t.addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [m(4)]);
      const vm = (await t.join(await t.invite(0, v), 4)).member_id;
      refused(
        await tryAs(4, () =>
          q("SELECT waves_company_entry_create($1,$2,$3,'expense',$4)", [
            g().groupId,
            randomUUID(),
            vm,
            JSON.stringify(exp()),
          ]),
        ),
      );
      const people = await as(4, () =>
        q('SELECT * FROM waves_company_people($1)', [g().groupId]).catch(() => ({ rows: [] })),
      );
      const names = JSON.stringify(people.rows);
      expect(names).not.toContain(m(2));
      expect(names).not.toContain(m(3));
    }));
  it('C0061 vendor sees only own vendor card', () =>
    scenario(async () => {
      const v = await t.addVendor();
      const other = await t.addVendor('Other');
      await q('DELETE FROM group_members WHERE id=$1', [m(4)]);
      await t.join(await t.invite(0, v), 4);
      const seen = await as(4, () =>
        q('SELECT id FROM company_vendors WHERE group_id=$1', [g().groupId]),
      );
      expect(seen.rows.map((r: any) => r.id)).toEqual([v]);
      expect(seen.rows.map((r: any) => r.id)).not.toContain(other);
    }));
  it('C0065 manager adds helpers: land on her team', () =>
    scenario(async () => {
      const id = randomUUID();
      ok(
        await tryAs(
          1,
          rpc(
            'waves_company_member_add($1,$2,$3)',
            g().groupId,
            id,
            JSON.stringify({ name: 'Helper 1' }),
          ),
        ),
      );
      expect((await row('SELECT manager_id FROM group_members WHERE id=$1', [id])).manager_id).toBe(
        m(1),
      );
    }));
  it('C0066 crew lead marks attendance for own team only', () =>
    scenario(async () => {
      ok(
        await tryAs(
          1,
          rpc("waves_company_attendance_set($1,$2,current_date,'present',NULL)", g().groupId, m(2)),
        ),
      );
      refused(
        await tryAs(
          1,
          rpc("waves_company_attendance_set($1,$2,current_date,'present',NULL)", g().groupId, m(3)),
        ),
      );
    }));
  it('C0067 crew lead cannot see another crew wages', () =>
    scenario(async () => {
      const e = await entry(0, m(3), 'advance', exp());
      const r = await as(1, () => q('SELECT id FROM company_entries WHERE id=$1', [e]));
      expect(r.rows).toHaveLength(0);
    }));
  it('C0071 manager cannot set site budgets', () =>
    scenario(async () => {
      const p = randomUUID();
      ok(
        await tryAs(
          0,
          rpc(
            'waves_company_project_set($1,$2,$3)',
            g().groupId,
            p,
            JSON.stringify({ name: 'Site A' }),
          ),
        ),
      );
      refused(
        await tryAs(
          1,
          rpc(
            'waves_company_project_set($1,$2,$3)',
            g().groupId,
            p,
            JSON.stringify({ name: 'Site A', budgetMinor: '100000' }),
          ),
        ),
      );
    }));
  it('C0073 manager cannot edit a wages entry the owner recorded', () =>
    scenario(async () => {
      const e = await entry(0, m(2), 'wages', {
        amount: '1000',
        occurredOn: new Date().toISOString().slice(0, 10),
      });
      refused(
        await tryAs(
          1,
          rpc('waves_company_entry_update($1,$2)', e, JSON.stringify({ amount: '5' })),
        ),
      );
      refused(await tryAs(1, rpc("waves_company_entry_void($1,'x')", e)));
    }));
  it('C0074 manager sets daily rate for own team, not others', () =>
    scenario(async () => {
      ok(await tryAs(1, rpc('waves_company_member_rate_set($1,$2,85000)', g().groupId, m(2))));
      refused(await tryAs(1, rpc('waves_company_member_rate_set($1,$2,85000)', g().groupId, m(3))));
    }));
  it('C0075 employee cannot set own daily rate', () =>
    scenario(async () => {
      refused(await tryAs(3, rpc('waves_company_member_rate_set($1,$2,85000)', g().groupId, m(3))));
      refused(
        await tryAs(3, () =>
          q('UPDATE group_members SET daily_rate_minor=1 WHERE id=$1', [m(3)]).then((r) => {
            if (!r.rowCount) throw new Error('0 rows');
          }),
        ),
      );
    }));
  it('C0076 second approval needs two live owners', () =>
    scenario(async () => {
      refused(
        await tryAs(0, rpc('waves_company_second_approval_set($1,true,5000000)', g().groupId)),
        /NEEDS_S/,
      );
      await q("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
      ok(await tryAs(0, rpc('waves_company_second_approval_set($1,true,5000000)', g().groupId)));
    }));
  it('C0077 second owner rule: only owner B approves owner As claim', () =>
    scenario(async () => {
      await approvalsOn();
      await q("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
      await as(0, () =>
        q('SELECT waves_company_second_approval_set($1,true,1000000)', [g().groupId]),
      );
      const e = await entry(0, m(0), 'expense', exp('6000000'));
      const v = await row('SELECT version,status FROM company_entries WHERE id=$1', [e]);
      expect(v.status).toBe('submitted');
      refused(
        await tryAs(0, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v.version)),
      );
      ok(
        await tryAs(4, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v.version)),
      );
    }));
  it('C0078 manager cannot approve a claim over the threshold', () =>
    scenario(async () => {
      await approvalsOn();
      await q("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
      await as(0, () =>
        q('SELECT waves_company_second_approval_set($1,true,1000000)', [g().groupId]),
      );
      const e = await entry(2, m(2), 'expense', exp('6000000'));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      refused(await tryAs(1, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v)));
    }));
  it('C0079 owners drop to one: rule goes inert, single owner can approve', () =>
    scenario(async () => {
      await approvalsOn();
      await q("UPDATE group_members SET role='admin' WHERE id=$1", [m(4)]);
      await as(0, () =>
        q('SELECT waves_company_second_approval_set($1,true,1000000)', [g().groupId]),
      );
      await q('UPDATE group_members SET left_at=now(),removed_at=now() WHERE id=$1', [m(4)]);
      const e = await entry(2, m(2), 'expense', exp('6000000'));
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      ok(await tryAs(0, rpc("waves_company_entry_transition($1,'approved',NULL,$2)", e, v)));
    }));
  it('C0087 manager records wages for herself: refused or routed', () =>
    scenario(async () => {
      const r = await tryAs(1, () =>
        q("SELECT waves_company_entry_create($1,$2,$3,'wages',$4)", [
          g().groupId,
          randomUUID(),
          m(1),
          JSON.stringify({ amount: '1000', occurredOn: new Date().toISOString().slice(0, 10) }),
        ]),
      );
      refused(r);
    }));
  it('C0090 employee adds own task; C0091 cannot edit title of task owner gave', () =>
    scenario(async () => {
      const mine = randomUUID();
      const day = new Date().toISOString().slice(0, 10);
      ok(
        await tryAs(3, () =>
          q("SELECT waves_company_work_set($1,$2,$3,$4,'Sweep',NULL,'todo',NULL,NULL,NULL)", [
            g().groupId,
            mine,
            m(3),
            day,
          ]),
        ),
      );
      ok(
        await tryAs(3, () =>
          q("SELECT waves_company_work_set($1,$2,$3,$4,'Sweep more',NULL,'todo',NULL,NULL,NULL)", [
            g().groupId,
            mine,
            m(3),
            day,
          ]),
        ),
      );
      const given = randomUUID();
      ok(
        await tryAs(0, () =>
          q("SELECT waves_company_work_set($1,$2,$3,$4,'Fix gate',NULL,'todo',NULL,NULL,NULL)", [
            g().groupId,
            given,
            m(3),
            day,
          ]),
        ),
      );
      // observed: the call is accepted but the title is ignored (only status and note are applied)
      ok(
        await tryAs(3, () =>
          q("SELECT waves_company_work_set($1,$2,$3,$4,'Renamed',NULL,'todo',NULL,NULL,NULL)", [
            g().groupId,
            given,
            m(3),
            day,
          ]),
        ),
      );
      expect((await row('SELECT title FROM company_work_tasks WHERE id=$1', [given])).title).toBe(
        'Fix gate',
      );
      ok(
        await tryAs(3, () =>
          q("SELECT waves_company_work_set($1,$2,$3,$4,'Fix gate',NULL,'doing',NULL,'note',NULL)", [
            g().groupId,
            given,
            m(3),
            day,
          ]),
        ),
      );
    }));
  it('C0092 vendor opens Files: sees nothing; C0093 managers-only file hidden; C0094 manager owners-only folder refused', () =>
    scenario(async () => {
      const v = await t.addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [m(4)]);
      await t.join(await t.invite(0, v), 4);
      const f1 = randomUUID();
      const f2 = randomUUID();
      ok(
        await tryAs(0, () =>
          q(
            "SELECT waves_company_file_create($1,$2,NULL,'link','a','everyone','https://x.example/a')",
            [g().groupId, f1],
          ),
        ),
      );
      ok(
        await tryAs(0, () =>
          q(
            "SELECT waves_company_file_create($1,$2,NULL,'link','b','managers','https://x.example/b')",
            [g().groupId, f2],
          ),
        ),
      );
      const vend = await as(4, () =>
        q('SELECT id FROM company_files WHERE group_id=$1', [g().groupId]),
      );
      expect(vend.rows).toHaveLength(0);
      const emp = await as(3, () =>
        q('SELECT id FROM company_files WHERE group_id=$1', [g().groupId]),
      );
      expect(emp.rows.map((r: any) => r.id)).toEqual([f1]);
      refused(
        await tryAs(1, () =>
          q("SELECT waves_company_file_folder_set($1,$2,'F','owners')", [
            g().groupId,
            randomUUID(),
          ]),
        ),
      );
    }));
});
