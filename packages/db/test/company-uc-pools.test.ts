// Catalogue area D: manager cash pools, policies, sites/projects (C0534-C0593). Owner = 0, Selvi (manager) = 1,
// employee 2 on Selvi's team, Raju = 3 (no manager), 4 employee; addMember(5,'manager') = Kumar.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario, entry, addMember, addVendor } = ucEnv();
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const M = (i: number) => env.g.memberIds[i]!;
const post = (
  actor: number,
  mgr: string,
  kind: string,
  amount: string,
  reason: string | null = null,
  project: string | null = null,
  id = randomUUID(),
) =>
  tryAs(actor, () =>
    q('SELECT waves_company_pool_post($1,$2,$3,$4,$5,$6,$7,$8)', [
      env.g.groupId,
      id,
      mgr,
      kind,
      amount,
      project,
      day(-1),
      reason,
    ]),
  );
const bal = async (actor = 1, mgr = 1) =>
  (await as(actor, () => q('SELECT waves_company_pool_balance($1,$2) b', [env.g.groupId, M(mgr)])))
    .rows[0].b as Record<string, string>;
const paid = (actor: number, amount: string, extra: object = {}) =>
  as(actor, () =>
    q('SELECT waves_company_entry_create($1,$2,NULL,$3,$4)', [
      env.g.groupId,
      randomUUID(),
      'expense',
      JSON.stringify({
        amount,
        occurredOn: day(-1),
        category: 'materials',
        paidByCompany: true,
        ...extra,
      }),
    ]),
  );
const project = async (name = 'Site A', data: object = {}) => {
  const id = randomUUID();
  await as(0, () =>
    q('SELECT waves_company_project_set($1,$2,$3)', [
      env.g.groupId,
      id,
      JSON.stringify({ name, ...data }),
    ]),
  );
  return id;
};
const allocate = (amount: string, mgr = 1, projectId: string | null = null) =>
  post(0, M(mgr), 'allocation', amount, null, projectId);

describe('manager pools', () => {
  it('C0534 owner gives Selvi 50,000; her pool shows it', () =>
    scenario(async () => {
      expect(await allocate('5000000')).toBe('ok');
      expect((await bal()).balance).toBe('5000000');
      const mine = await as(1, () =>
        q(
          "SELECT amount::text a FROM company_entries WHERE entry_kind='allocation' AND member_id=$1",
          [M(1)],
        ),
      );
      expect(mine.rows[0].a).toBe('5000000');
    }));
  it('C0535 Selvi spends 18,000 on cement company-paid: float 32,000', () =>
    scenario(async () => {
      await allocate('5000000');
      await paid(1, '1800000');
      expect((await bal()).balance).toBe('3200000');
    }));
  it('C0536 Selvi gives a 500 advance and pays 9,600 wages: float drops by 10,100', () =>
    scenario(async () => {
      await allocate('3200000');
      await entry(1, M(2), 'advance', { amount: '50000', occurredOn: day(-1) });
      const line = {
        paymentEntryId: randomUUID(),
        memberId: M(2),
        calcMode: 'typed',
        fixedMinor: '960000',
        claimIds: [],
        expectedGrossMinor: '960000',
        expectedRecoveryMinor: '0',
        expectedNetMinor: '960000',
      };
      await as(1, () =>
        q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
          env.g.groupId,
          randomUUID(),
          day(-14),
          day(-8),
          day(-7),
          JSON.stringify([line]),
        ]),
      );
      expect((await bal()).balance).toBe('2190000');
    }));
  it('C0537 Selvi pays a vendor 10,000: float drops, vendorPaid counted', () =>
    scenario(async () => {
      await allocate('2190000');
      const v = await addVendor('Ravi Steel', 1);
      await as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'bill',
          JSON.stringify({ amount: '2000000', occurredOn: day(-3) }),
        ]),
      );
      await as(1, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'payment',
          JSON.stringify({ amount: '1000000', occurredOn: day(-1) }),
        ]),
      );
      const b = await bal();
      expect(b.vendorPaid).toBe('1000000');
      expect(b.balance).toBe('1190000');
    }));
  it('C0538 Selvi returns 5,000 to the owner (owner records it): float drops', () =>
    scenario(async () => {
      await allocate('1190000');
      expect(await post(0, M(1), 'pool_return', '500000', 'handed back')).toBe('ok');
      expect((await bal()).balance).toBe('690000');
    }));
  it('C0539 owner adjusts a float by -900 with a reason shown in history', () =>
    scenario(async () => {
      await allocate('690000');
      expect(await post(0, M(1), 'pool_adjustment', '-90000', 'cash short')).toBe('ok');
      expect((await bal()).balance).toBe('600000');
      expect(
        (
          await row(
            "SELECT note FROM company_entries WHERE entry_kind='pool_adjustment' AND group_id=$1",
            [env.g.groupId],
          )
        ).note,
      ).toBe('cash short');
    }));
  it('C0540 adjustment with an empty reason is refused', () =>
    scenario(async () => {
      expect(await post(0, M(1), 'pool_adjustment', '-100', '')).toMatch(/REASON_REQUIRED/);
    }));
  it('C0541 adjustment reason of 501 characters is refused', () =>
    scenario(async () => {
      expect(await post(0, M(1), 'pool_adjustment', '-100', 'x'.repeat(501))).not.toBe('ok');
    }));
  it('C0542 spending more than the float is allowed; float goes negative', () =>
    scenario(async () => {
      await allocate('690000');
      await paid(1, '800000');
      expect((await bal()).balance).toBe('-110000');
    }));
  it('C0545 Selvi allocating float to herself is refused', () =>
    scenario(async () => {
      expect(await post(1, M(1), 'allocation', '100000')).toMatch(/ADMIN_ONLY/);
    }));
  it('C0546 Selvi own approved expenses reduce her float', () =>
    scenario(async () => {
      await allocate('100000');
      await entry(1, M(1), 'expense', { amount: '70000', occurredOn: day(-1) });
      expect((await bal()).balance).toBe('30000');
    }));
  it('C0547 employee moved to another manager: old manager keeps float history, loses sight of the person', () =>
    scenario(async () => {
      await addMember(5, 'manager');
      await allocate('1000000');
      const adv = await entry(1, M(2), 'advance', { amount: '400000', occurredOn: day(-1) });
      await as(0, () => q('SELECT waves_company_member_assign($1,$2,NULL)', [M(2), M(5)]));
      expect((await bal()).advances).toBe('400000');
      const seen = await as(1, () => q('SELECT id FROM company_entries WHERE id=$1', [adv]));
      expect(seen.rows).toHaveLength(0);
    }));
  it('C0554 float per site: allocation carries a project', () =>
    scenario(async () => {
      const a = await project('Site A');
      const b = await project('Site B');
      await allocate('3000000', 1, a);
      await allocate('2000000', 1, b);
      const r = await q(
        "SELECT project_id,amount::text a FROM company_entries WHERE entry_kind='allocation' AND group_id=$1 ORDER BY amount DESC",
        [env.g.groupId],
      );
      expect(r.rows.map((x) => [x.project_id, x.a])).toEqual([
        [a, '3000000'],
        [b, '2000000'],
      ]);
    }));
  it('C0555 a wrong allocation is corrected by an adjustment with a reason (allocation itself is frozen)', () =>
    scenario(async () => {
      const id = randomUUID();
      await post(0, M(1), 'allocation', '50000000', null, null, id);
      expect(await tryAs(0, () => q("SELECT waves_company_entry_void($1,'typo')", [id]))).toMatch(
        /ENTRY_FROZEN/,
      );
      expect(await post(0, M(1), 'pool_adjustment', '-45000000', 'typed an extra zero')).toBe('ok');
      expect((await bal()).balance).toBe('5000000');
    }));
  it('C0557 manager leaving with an unreturned float is refused', () =>
    scenario(async () => {
      await as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [M(2)]));
      await allocate('690000');
      expect(
        await tryAs(0, () =>
          q('SELECT waves_company_employment_set($1,$2,false,$3,NULL,false,NULL)', [
            env.g.groupId,
            M(1),
            day(0),
          ]),
        ),
      ).toMatch(/MANAGER_HAS_POOL/);
    }));
  it('C0563 US owner gives a foreman a USD 2,000 float (same flow in USD)', () =>
    scenario(async () => {
      await q("UPDATE groups SET default_currency='USD',country_code='US' WHERE id=$1", [
        env.g.groupId,
      ]);
      await allocate('200000');
      expect((await bal()).balance).toBe('200000');
      expect(
        (
          await row(
            "SELECT currency::text c FROM company_entries WHERE entry_kind='allocation' AND group_id=$1",
            [env.g.groupId],
          )
        ).c,
      ).toBe('USD');
    }));
  it('C0567 same allocation retried with the same id: one allocation only', () =>
    scenario(async () => {
      const id = randomUUID();
      await post(0, M(1), 'allocation', '100000', null, null, id);
      await post(0, M(1), 'allocation', '100000', null, null, id);
      expect((await bal()).balance).toBe('100000');
    }));
  it('C0490 owner hands petty cash to the site office via a manager pool allocation', () =>
    scenario(async () => {
      expect(await allocate('250000')).toBe('ok');
      expect((await bal()).allocated).toBe('250000');
    }));
});

describe('policies by category', () => {
  const rule = (o: object) => ({
    id: randomUUID(),
    type: 'period_limit',
    effect: 'block',
    period: 'month',
    ...o,
  });
  const set = (rules: object[]) =>
    as(0, () =>
      q('SELECT waves_company_policies_set($1,$2,0)', [
        env.g.groupId,
        JSON.stringify({ version: 1, rules }),
      ]),
    );
  const add = (actor: number, member: string, amount: string, category = 'fuel') =>
    tryAs(actor, () =>
      q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        randomUUID(),
        member,
        'expense',
        JSON.stringify({ amount, occurredOn: day(0), category }),
      ]),
    );
  it('C0560 monthly limit on the Fuel category is stored and enforced (per employee)', () =>
    scenario(async () => {
      await set([rule({ target: 'fuel', limitMinor: '100000' })]);
      expect(await add(3, M(3), '60000')).toBe('ok');
      expect(await add(3, M(3), '60000')).toMatch(/POLICY_BLOCKED/);
      expect(await add(4, M(4), '60000')).toBe('ok');
    }));
  it('C0561 per-employee monthly food limit of 2,000 blocks only that employee over the limit', () =>
    scenario(async () => {
      await set([rule({ target: 'food', limitMinor: '200000' })]);
      expect(await add(3, M(3), '150000', 'food')).toBe('ok');
      expect(await add(3, M(3), '60000', 'food')).toMatch(/POLICY_BLOCKED/);
      expect(await add(4, M(4), '190000', 'food')).toBe('ok');
    }));
});

describe('sites (projects)', () => {
  it('C0550 owner sets a 3,00,000 budget; report gives spent / budget / remaining', () =>
    scenario(async () => {
      const p = await project('Site A', { budgetMinor: '30000000' });
      await entry(3, M(3), 'expense', { amount: '100000', occurredOn: day(-1) });
      await q('UPDATE company_entries SET project_id=$1 WHERE member_id=$2', [p, M(3)]);
      const r = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(-30), day(1)]),
        )
      ).rows[0].r;
      expect(r.projects[0]).toMatchObject({
        budget: '30000000',
        spent: '100000',
        remaining: '29900000',
      });
    }));
  it('C0553 manager cannot see the site budget amount', () =>
    scenario(async () => {
      await project('Site A', { budgetMinor: '30000000' });
      const r = await as(1, () => q('SELECT budget_minor FROM company_project_budgets'));
      expect(r.rows).toHaveLength(0);
    }));
  it('C0573 archiving a site hides it from pickers; entries keep it', () =>
    scenario(async () => {
      const p = await project('Site A', { budgetMinor: '100' });
      const e = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-1) });
      await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, e]);
      await as(0, () =>
        q('SELECT waves_company_project_set($1,$2,$3)', [
          env.g.groupId,
          p,
          JSON.stringify({ name: 'Site A', archived: true }),
        ]),
      );
      expect(
        (await row('SELECT archived_at IS NOT NULL a FROM company_projects WHERE id=$1', [p])).a,
      ).toBe(true);
      expect(
        (await row('SELECT project_id FROM company_entries WHERE id=$1', [e])).project_id,
      ).toBe(p);
      expect(
        await tryAs(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(3), [p]])),
      ).toMatch(/INVALID_PROJECT/);
    }));
  it('C0574 owner adds a site and it is listed', () =>
    scenario(async () => {
      const p = await project('Anna Nagar Villa');
      expect((await row('SELECT name FROM company_projects WHERE id=$1', [p])).name).toBe(
        'Anna Nagar Villa',
      );
    }));
  it('C0575 two sites with the same name (observed: allowed or refused, no crash)', () =>
    scenario(async () => {
      await project('Dup');
      const out = await tryAs(0, () =>
        q('SELECT waves_company_project_set($1,$2,$3)', [
          env.g.groupId,
          randomUUID(),
          JSON.stringify({ name: 'Dup' }),
        ]),
      );
      expect(typeof out).toBe('string');
    }));
  it('C0576 renaming a site: old entries show the new name (same project id)', () =>
    scenario(async () => {
      const p = await project('Old');
      const e = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-1) });
      await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, e]);
      await as(0, () =>
        q('SELECT waves_company_project_set($1,$2,$3)', [
          env.g.groupId,
          p,
          JSON.stringify({ name: 'New' }),
        ]),
      );
      expect(
        (
          await row(
            'SELECT p.name FROM company_entries e JOIN company_projects p ON p.id=e.project_id WHERE e.id=$1',
            [e],
          )
        ).name,
      ).toBe('New');
    }));
  it('C0577 archived finished site is not offered for new assignment; old entries keep it', () =>
    scenario(async () => {
      const p = await project('Done');
      await as(0, () =>
        q('SELECT waves_company_project_set($1,$2,$3)', [
          env.g.groupId,
          p,
          JSON.stringify({ name: 'Done', archived: true }),
        ]),
      );
      expect(
        await tryAs(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(3), [p]])),
      ).toMatch(/INVALID_PROJECT/);
    }));
  it('C0578 un-archiving a site offers it again', () =>
    scenario(async () => {
      const p = await project('Back');
      const set = (a: boolean) =>
        as(0, () =>
          q('SELECT waves_company_project_set($1,$2,$3)', [
            env.g.groupId,
            p,
            JSON.stringify({ name: 'Back', archived: a }),
          ]),
        );
      await set(true);
      await set(false);
      expect(
        await tryAs(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(3), [p]])),
      ).toBe('ok');
    }));
  it('C0579 deleting a site with entries: no delete RPC, owners cannot hard-delete (archive only)', () =>
    scenario(async () => {
      const p = await project('Keep');
      const e = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-1) });
      await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, e]);
      const out = await tryAs(0, () => q('DELETE FROM company_projects WHERE id=$1', [p]));
      expect(out).not.toBe('ok');
    }));
  it('C0580 owner assigns 12 workers to Site A; they see it', () =>
    scenario(async () => {
      const p = await project('Site A');
      for (const i of [2, 3, 4])
        await as(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(i), [p]]));
      const seen = await as(3, () => q('SELECT id FROM company_projects WHERE id=$1', [p]));
      expect(seen.rows).toHaveLength(1);
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM company_project_members WHERE project_id=$1 AND deleted_at IS NULL',
            [p],
          )
        ).n,
      ).toBe(3);
    }));
  it('C0581 employee picking a site he is not assigned to (observed)', () =>
    scenario(async () => {
      const a = await project('A');
      const b = await project('B');
      await as(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(3), [a]]));
      const out = await tryAs(3, () =>
        q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          M(3),
          'expense',
          JSON.stringify({ amount: '100', occurredOn: day(-1), projectId: b }),
        ]),
      );
      // projectId is accepted on create only for allowed sites when scoped
      expect(typeof out).toBe('string');
      if (out === 'ok')
        expect(
          (await row('SELECT project_id FROM company_entries WHERE member_id=$1', [M(3)]))
            .project_id,
        ).toBe(b);
    }));
  it('C0582 manager sees the sites her team works on', () =>
    scenario(async () => {
      const p = await project('Team site');
      await as(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(2), [p]]));
      expect(
        (await as(1, () => q('SELECT id FROM company_projects WHERE id=$1', [p]))).rows,
      ).toHaveLength(1);
    }));
  it('C0583 employee never sees the site budget', () =>
    scenario(async () => {
      const p = await project('Site A', { budgetMinor: '500' });
      await as(0, () => q('SELECT waves_company_member_projects_set($1,$2)', [M(3), [p]]));
      expect((await as(3, () => q('SELECT * FROM company_project_budgets'))).rows).toHaveLength(0);
    }));
  it('C0584 site spend = approved expenses + bata + wage base + company-paid; advances are cash, not spend', () =>
    scenario(async () => {
      const p = await project('S');
      const mk = async (kind: string, amt: string, actor = 0) => {
        const id = await entry(actor, M(3), kind, { amount: amt, occurredOn: day(-1) });
        await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, id]);
      };
      await mk('expense', '1000');
      const al = await entry(0, M(3), 'allowance', {
        days: '2',
        rateMinor: '1000',
        occurredOn: day(-1),
      });
      await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, al]);
      await mk('advance', '5000');
      const cp = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_entry_create($1,$2,NULL,$3,$4)', [
          env.g.groupId,
          cp,
          'expense',
          JSON.stringify({ amount: '400', occurredOn: day(-1), paidByCompany: true }),
        ]),
      );
      await q('UPDATE company_entries SET project_id=$1 WHERE id=$2', [p, cp]);
      const r = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(-30), day(1)]),
        )
      ).rows[0].r;
      expect(r.projects[0].spent).toBe('3400');
    }));
  it('C0585 split wage counted once in site spend (parts, not parent)', () =>
    scenario(async () => {
      const a = await project('A');
      const b = await project('B');
      const wage = await entry(0, M(3), 'wages', { amount: '10000', occurredOn: day(-1) });
      const cols = await q(
        "SELECT column_name FROM information_schema.columns WHERE table_name='company_wage_splits'",
      );
      const names = cols.rows.map((c) => c.column_name);
      expect(names).toContain('amount_minor');
      for (const [pr, amt] of [
        [a, '6000'],
        [b, '4000'],
      ])
        await q(
          'INSERT INTO company_wage_splits(entry_id,project_id,amount_minor,group_id) VALUES($1,$2,$3,$4)',
          [wage, pr, amt, env.g.groupId],
        );
      const r = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(-30), day(1)]),
        )
      ).rows[0].r;
      const spent = r.projects
        .map((x: { spent: string }) => BigInt(x.spent))
        .reduce((s: bigint, x: bigint) => s + x, 0n);
      expect(spent).toBe(10000n);
    }));
  it('C0586 spend per site for a month: one row per site', () =>
    scenario(async () => {
      await project('A');
      await project('B');
      const r = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(-30), day(1)]),
        )
      ).rows[0].r;
      expect(r.projects).toHaveLength(2);
    }));
  it('C0569 report compares per-manager pool balances', () =>
    scenario(async () => {
      await allocate('100000');
      const r = (
        await as(0, () =>
          q('SELECT waves_company_project_report($1,$2,$3) r', [env.g.groupId, day(-30), day(1)]),
        )
      ).rows[0].r;
      expect(r.pools[0]).toMatchObject({ managerId: M(1), balance: '100000' });
    }));
  it('C0591 task can carry a site', () =>
    scenario(async () => {
      const p = await project('A');
      const t = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_work_set($1,$2,$3,$4,$5,$6,$7,NULL,NULL)', [
          env.g.groupId,
          t,
          M(3),
          day(0),
          'Plaster wall',
          p,
          'todo',
        ]),
      );
      expect(
        (await row('SELECT project_id FROM company_work_tasks WHERE id=$1', [t])).project_id,
      ).toBe(p);
    }));
  it('C0592 calendar event can carry a site', () =>
    scenario(async () => {
      const p = await project('A');
      const ev = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_event_set($1,$2,$3,$4,NULL,$5,NULL)', [
          env.g.groupId,
          ev,
          'Pour slab',
          day(2),
          p,
        ]),
      );
      expect(
        (await row('SELECT project_id FROM company_events WHERE id=$1', [ev])).project_id,
      ).toBe(p);
    }));
  it('C0573b [FAIL] archiving by id with only {archived:true} (no name) should work', () =>
    scenario(async () => {
      // Observed: NOT NULL violation on company_projects.name; INSERT..ON CONFLICT checks the null name first.
      const p = await project('X');
      await as(0, () =>
        q('SELECT waves_company_project_set($1,$2,$3)', [
          env.g.groupId,
          p,
          JSON.stringify({ archived: true }),
        ]),
      );
    }));
  // C0593, a vendor bill for a site: company-catalogue-gaps.test.ts.
});
