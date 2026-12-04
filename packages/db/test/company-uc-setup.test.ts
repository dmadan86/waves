// Area C: company setup rows (section 1) at database level.
// Profiles: 0 owner, 1 manager, 2 employee on manager 1's team, 3/4 employees, 5/6 non-members.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const t = ucEnv();
const { env, q, row, as, tryAs, scenario, entry } = t;
const g = () => env.g;
const m = (i: number) => env.g.memberIds[i]!;
const ok = (r: string) => expect(r).toBe('ok');
const refused = (r: string, re?: RegExp) => {
  expect(r).not.toBe('ok');
  if (re) expect(r).toMatch(re);
};
const today = () => new Date().toISOString().slice(0, 10);
const rpc =
  (sql: string, ...p: unknown[]) =>
  () =>
    q(`SELECT ${sql}`, p);
const create = (i: number, currency: string, country: string | null = null) =>
  as(
    i,
    async () =>
      (
        await q("SELECT waves_create_group('Co','company',$1,NULL,true,$2,NULL,$3) id", [
          currency,
          randomUUID(),
          country,
        ])
      ).rows[0].id as string,
  );

describe('company creation', () => {
  it.each([
    ['C0003', 'GBP', 'GB', 'mi'],
    ['C0004', 'USD', 'US', 'mi'],
    ['C0005', 'AUD', 'AU', 'km'],
  ])('%s company in %s/%s defaults mileage to %s', (_id, cur, country, unit) =>
    scenario(async () => {
      const id = await create(5, cur, country);
      const r = await row('SELECT default_currency c, distance_unit u FROM groups WHERE id=$1', [
        id,
      ]);
      expect(r).toMatchObject({ c: cur, u: unit });
    }),
  );
  it('C0010 default bata of 0 is saved as a valid rate', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc('waves_company_settings_set($1,0,false)', g().groupId)));
      expect(
        (
          await row('SELECT company_default_daily_rate_minor::text r FROM groups WHERE id=$1', [
            g().groupId,
          ])
        ).r,
      ).toBe('0');
    }));
  it('C0011 currency change after entries is refused', () =>
    scenario(async () => {
      await entry(0, m(3), 'advance', { amount: '100', occurredOn: today() });
      refused(
        await tryAs(0, () =>
          q("UPDATE groups SET default_currency='USD' WHERE id=$1", [g().groupId]),
        ),
        /CURRENCY_LOCKED/,
      );
      expect(
        (await row('SELECT default_currency c FROM groups WHERE id=$1', [g().groupId])).c,
      ).toBe('INR');
    }));
  it('C0012 trip group cannot become a company (and back)', () =>
    scenario(async () => {
      const trip = randomUUID();
      await q(
        "INSERT INTO groups(id,name,type,default_currency,created_by) VALUES($1,'Goa','trip','INR',$2)",
        [trip, g().profileIds[5]],
      );
      await q("INSERT INTO group_members(group_id,profile_id,role) VALUES($1,$2,'admin')", [
        trip,
        g().profileIds[5],
      ]);
      refused(
        await tryAs(5, () => q("UPDATE groups SET type='company' WHERE id=$1", [trip])),
        /COMPANY_TYPE_IMMUTABLE/,
      );
      refused(
        await tryAs(0, () => q("UPDATE groups SET type='trip' WHERE id=$1", [g().groupId])),
        /COMPANY_TYPE_IMMUTABLE/,
      );
    }));
  it('C0013 second owned company needs a slot subscription; first stays free', () =>
    scenario(async () => {
      await create(5, 'INR', 'IN');
      refused(
        await tryAs(5, () =>
          q("SELECT waves_create_group('Co2','company','INR',NULL,true,$1,NULL,NULL)", [
            randomUUID(),
          ]),
        ),
        /COMPANY_SLOT_REQUIRED/,
      );
    }));
  it('C0014 owner who is only an employee elsewhere creates first company free', () =>
    scenario(async () => {
      // profile 3 is an employee in the seeded company; create his first own
      const id = await create(3, 'INR', 'IN');
      expect(id).toBeTruthy();
    }));
});

describe('details, settings, departments, tags', () => {
  it('C0018 employee cannot change the company logo', () =>
    scenario(async () => {
      refused(
        await tryAs(3, () =>
          q("UPDATE groups SET photo_path='logo.png' WHERE id=$1", [g().groupId]).then((r) => {
            if (!r.rowCount) throw new Error('0 rows');
          }),
        ),
      );
      ok(
        await tryAs(0, () =>
          q("UPDATE groups SET photo_path='logo.png' WHERE id=$1", [g().groupId]),
        ),
      );
    }));
  const details = {
    address: '12 Anna Salai',
    phone: '+914412345678',
    email: 'a@b.in',
    bankName: 'SBI',
    bankAccount: '1234567890',
    ifsc: 'SBIN0001234',
    upi: 'a@upi',
    pan: 'ABCDE1234F',
  };
  it('C0019 public details visible to all; bank/UPI/PAN only to owner and managers', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc('waves_company_details_set($1,$2)', g().groupId, JSON.stringify(details)),
        ),
      );
      for (const i of [0, 1, 2, 3]) {
        const r = await as(i, () =>
          q('SELECT address FROM company_details WHERE group_id=$1', [g().groupId]),
        );
        expect(r.rows[0]?.address).toBe('12 Anna Salai');
      }
      const sec = (i: number) =>
        as(i, () =>
          q('SELECT upi,pan FROM company_details_secure WHERE group_id=$1', [g().groupId]),
        );
      expect((await sec(0)).rows).toHaveLength(1);
      expect((await sec(1)).rows).toHaveLength(1);
      expect((await sec(3)).rows).toHaveLength(0);
    }));
  it('C0020 employee sees address and phone, never bank, UPI or PAN', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc('waves_company_details_set($1,$2)', g().groupId, JSON.stringify(details)),
        ),
      );
      const pub = await as(3, () =>
        q('SELECT * FROM company_details WHERE group_id=$1', [g().groupId]),
      );
      expect(pub.rows[0]).toMatchObject({ address: '12 Anna Salai', phone: '+914412345678' });
      expect(JSON.stringify(pub.rows[0])).not.toMatch(/1234567890|ABCDE1234F|a@upi/);
      expect(
        (
          await as(3, () =>
            q('SELECT * FROM company_details_secure WHERE group_id=$1', [g().groupId]),
          )
        ).rows,
      ).toHaveLength(0);
    }));
  it('C0021 approvals on: new entries start as submitted', () =>
    scenario(async () => {
      await t.approvalsOn();
      const e = await entry(3, m(3), 'expense', { amount: '100', occurredOn: today() });
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [e])).status).toBe(
        'submitted',
      );
    }));
  it('C0024 company mileage rate used when an entry has no own rate', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc('waves_company_mileage_rate_set($1,NULL,800)', g().groupId)));
      const e = await entry(3, m(3), 'expense', {
        category: 'fuel',
        calcMode: 'distance_rate',
        distanceKm: '10',
        occurredOn: today(),
      });
      expect((await row('SELECT amount::text a FROM company_entries WHERE id=$1', [e])).a).toBe(
        '8000',
      );
    }));
  it('C0025 switching distance unit: new entries use miles, old stay km', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc('waves_company_mileage_rate_set($1,NULL,800)', g().groupId)));
      const old = await entry(3, m(3), 'expense', {
        category: 'fuel',
        calcMode: 'distance_rate',
        distanceKm: '10',
        occurredOn: today(),
      });
      ok(await tryAs(0, rpc("waves_company_distance_unit_set($1,'mi')", g().groupId)));
      // the phone sends the unit; the server stores what it is given (no default from the group)
      const neu = await entry(3, m(3), 'expense', {
        category: 'fuel',
        calcMode: 'distance_rate',
        distanceKm: '10',
        distanceUnit: 'mi',
        occurredOn: today(),
      });
      expect((await row('SELECT distance_unit u FROM groups WHERE id=$1', [g().groupId])).u).toBe(
        'mi',
      );
      expect((await row('SELECT distance_unit u FROM company_entries WHERE id=$1', [old])).u).toBe(
        'km',
      );
      expect((await row('SELECT distance_unit u FROM company_entries WHERE id=$1', [neu])).u).toBe(
        'mi',
      );
    }));
  const depts = [
    { id: randomUUID(), name: 'Masonry' },
    { id: randomUUID(), name: 'Electrical' },
    { id: randomUUID(), name: 'Plumbing' },
  ];
  it('C0026 owner sets departments; list saved', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc('waves_company_departments_set($1,$2)', g().groupId, JSON.stringify(depts)),
        ),
      );
      expect(
        (
          await row('SELECT jsonb_array_length(company_departments) n FROM groups WHERE id=$1', [
            g().groupId,
          ])
        ).n,
      ).toBe(3);
      ok(
        await tryAs(
          0,
          rpc('waves_company_department_set($1,$2,$3)', g().groupId, m(2), depts[0]!.id),
        ),
      );
    }));
  it('C0027 removing a department leaves its people with none', () =>
    scenario(async () => {
      ok(
        await tryAs(
          0,
          rpc('waves_company_departments_set($1,$2)', g().groupId, JSON.stringify(depts)),
        ),
      );
      for (const i of [2, 3, 4])
        ok(
          await tryAs(
            0,
            rpc('waves_company_department_set($1,$2,$3)', g().groupId, m(i), depts[2]!.id),
          ),
        );
      ok(
        await tryAs(
          0,
          rpc(
            'waves_company_departments_set($1,$2)',
            g().groupId,
            JSON.stringify(depts.slice(0, 2)),
          ),
        ),
      );
      const n = await row(
        'SELECT count(*)::int n FROM group_members WHERE group_id=$1 AND department_id IS NOT NULL',
        [g().groupId],
      );
      expect(n.n).toBe(0);
    }));
  it('C0028 company tags saved and available', () =>
    scenario(async () => {
      const tags = [
        { key: 'site-a-material', label: 'Site A material' },
        { key: 'diesel', label: 'Diesel' },
      ];
      ok(
        await tryAs(
          0,
          rpc('waves_company_tags_set($1,$2,NULL)', g().groupId, JSON.stringify(tags)),
        ),
      );
      const saved = (await row('SELECT company_tags tg FROM groups WHERE id=$1', [g().groupId])).tg;
      expect(saved.map((x: any) => x.key)).toEqual(
        expect.arrayContaining(['site-a-material', 'diesel']),
      );
      const seen = await as(3, () =>
        q('SELECT company_tags tg FROM groups WHERE id=$1', [g().groupId]),
      );
      expect(seen.rows[0].tg.length).toBeGreaterThanOrEqual(2);
    }));
  it('C0038 calendar settings paid holidays on, paid leave off are saved', () =>
    scenario(async () => {
      ok(await tryAs(0, rpc('waves_company_calendar_settings_set($1,true,false)', g().groupId)));
      expect(
        await row('SELECT company_paid_holidays h, company_paid_leave l FROM groups WHERE id=$1', [
          g().groupId,
        ]),
      ).toEqual({ h: true, l: false });
    }));
});
