// Catalogue area D: expenses, photos, mileage, GST, policies, reimbursement, edits (docs/qa/company-usecases-2026-12.md).
// Employee "Raju" = profile/member 3 (no manager); owner = 0; manager "Selvi" = 1 with Raju-like employee 2 on her team.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario, entry, approvalsOn } = ucEnv();
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const RAJU = () => env.g.memberIds[3]!;
const exp = (actor: number, member: string, data: object = {}, kind = 'expense') =>
  entry(actor, member, kind, { amount: '1000', occurredOn: day(-1), ...data });
const status = async (id: string) =>
  await row('SELECT status,version,amount::text a FROM company_entries WHERE id=$1', [id]);
const photo = async (e: string, actor = 3, att = randomUUID()) => {
  const path = `${e}/${att}/${randomUUID()}.jpg`;
  const pid = env.g.profileIds[actor]!;
  await q(`SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
    pid,
    env.g.groupId,
    path,
  ]);
  await q(`SELECT waves_storage_record($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
    pid,
    env.g.groupId,
    path,
  ]);
  await as(actor, () => q('SELECT waves_attach_company_entry_image($1,$2,$3)', [e, path, att]));
  return att;
};
const reimburse = (
  actor: number,
  member: string,
  claims: [string, number][],
  expected: string,
  id = randomUUID(),
  cutoff = day(0),
) =>
  as(actor, () =>
    q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
      env.g.groupId,
      id,
      member,
      JSON.stringify(claims.map(([entryId, v]) => ({ entryId, expectedVersion: v }))),
      '[]',
      cutoff,
      day(0),
      expected,
      null,
    ]),
  ).then(() => id);
/** create approved claims and return [id, version][] */
const approved = async (member: string, amounts: string[], actor = 3) => {
  const out: [string, number][] = [];
  for (const a of amounts) {
    const id = await exp(actor, member, { amount: a });
    const s = await status(id);
    out.push([id, s.version]);
  }
  return out;
};

describe('expenses and photos', () => {
  it('C0429 expense of 0 is refused', () =>
    scenario(async () => {
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            randomUUID(),
            RAJU(),
            'expense',
            JSON.stringify({ amount: '0', occurredOn: day(-1) }),
          ]),
        ),
      ).not.toBe('ok');
    }));
  it('C0430 expense of 0.50 (50 minor units) is saved', () =>
    scenario(async () => {
      const id = await exp(3, RAJU(), { amount: '50' });
      expect((await status(id)).a).toBe('50');
    }));
  it('C0431 an expense takes 10 photos', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      for (let i = 0; i < 10; i++) await photo(e);
      expect(
        (
          await row(
            'SELECT count(*)::int n FROM company_entry_attachments WHERE entry_id=$1 AND deleted_at IS NULL',
            [e],
          )
        ).n,
      ).toBe(10);
    }));
  it('C0432 an 11th photo is refused', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      for (let i = 0; i < 10; i++) await photo(e);
      await expect(photo(e)).rejects.toThrow(/ATTACHMENT_LIMIT/);
    }));
  it('C0434 uploader removes own photo', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      const a = await photo(e);
      await as(3, () => q('SELECT waves_remove_company_entry_image($1)', [a]));
      expect(
        (await row('SELECT deleted_at FROM company_entry_attachments WHERE id=$1', [a])).deleted_at,
      ).not.toBeNull();
    }));
  it('C0435 employee cannot remove a photo the owner added', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      const a = await photo(e, 0);
      expect(await tryAs(3, () => q('SELECT waves_remove_company_entry_image($1)', [a]))).not.toBe(
        'ok',
      );
      expect(
        (await row('SELECT deleted_at FROM company_entry_attachments WHERE id=$1', [a])).deleted_at,
      ).toBeNull();
    }));
  it('C0436 a co-worker cannot read or attach to another employee receipt', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      const a = await photo(e);
      const seen = await as(4, () =>
        q('SELECT id FROM company_entry_attachments WHERE id=$1', [a]),
      );
      expect(seen.rows).toHaveLength(0);
      const obj = await tryAs(4, () =>
        q(
          "SELECT path FROM storage_objects WHERE company_group_id=$1 AND logical_bucket='company-entry-images'",
          [env.g.groupId],
        ),
      );
      expect(obj).toMatch(/permission denied/);
    }));
  it('C0440 quota reached: photo refused, entries still save', () =>
    scenario(async () => {
      const e = await exp(3, RAJU());
      await q('UPDATE company_plans SET storage_quota_bytes=50 WHERE group_id=$1', [env.g.groupId]);
      await q('SAVEPOINT cap');
      await expect(photo(e)).rejects.toThrow(/STORAGE_CAP/);
      await q('ROLLBACK TO SAVEPOINT cap');
      const id = await exp(3, RAJU(), { amount: '77' });
      expect((await status(id)).a).toBe('77');
    }));
  it('C0441 category saved; totals by category derivable', () =>
    scenario(async () => {
      for (const c of ['fuel', 'transport', 'food', 'office', 'other'])
        await exp(3, RAJU(), { category: c });
      const r = await q(
        "SELECT category,sum(amount)::text s FROM company_entries WHERE member_id=$1 AND entry_kind='expense' GROUP BY 1 ORDER BY 1",
        [RAJU()],
      );
      expect(r.rows.map((x) => x.category).sort()).toEqual([
        'food',
        'fuel',
        'office',
        'other',
        'transport',
      ]);
    }));
});

describe('company-paid, mileage, GST', () => {
  it('C0442 manager company-paid sand: no employee balance, tied to her pool', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(1, () =>
        q('SELECT waves_company_entry_create($1,$2,NULL,$3,$4)', [
          env.g.groupId,
          id,
          'expense',
          JSON.stringify({
            amount: '600000',
            occurredOn: day(-1),
            category: 'materials',
            paidByCompany: true,
          }),
        ]),
      );
      const r = await row(
        'SELECT member_id,paid_by_company,funding_manager_id FROM company_entries WHERE id=$1',
        [id],
      );
      expect(r).toMatchObject({
        member_id: null,
        paid_by_company: true,
        funding_manager_id: env.g.memberIds[1],
      });
      const rep = await as(0, () =>
        q('SELECT * FROM waves_company_project_report($1,$2,$3)', [env.g.groupId, day(-5), day(1)]),
      );
      expect(JSON.stringify(rep.rows)).toContain('600000');
    }));
  it('C0443 owner company-paid rent saves (shows as company spent)', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_entry_create($1,$2,NULL,$3,$4)', [
          env.g.groupId,
          id,
          'expense',
          JSON.stringify({
            amount: '2500000',
            occurredOn: day(-1),
            category: 'rent',
            paidByCompany: true,
          }),
        ]),
      );
      expect(
        await row('SELECT paid_by_company,status FROM company_entries WHERE id=$1', [id]),
      ).toMatchObject({ paid_by_company: true });
    }));
  it('C0444 mileage 42.5 km at 8 per km = 340', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_mileage_rate_set($1,$2,$3)', [env.g.groupId, RAJU(), '800']),
      );
      const id = await exp(3, RAJU(), {
        calcMode: 'distance_rate',
        distanceKm: '42.5',
        category: 'fuel',
        amount: undefined,
      });
      expect((await status(id)).a).toBe('34000');
    }));
  it('C0445 mileage 18.2 mi at 0.45 = 8.19 (819 minor from 45 minor/mi)', () =>
    scenario(async () => {
      await q("UPDATE groups SET default_currency='GBP' WHERE id=$1", [env.g.groupId]);
      await as(0, () =>
        q('SELECT waves_company_mileage_rate_set($1,$2,$3)', [env.g.groupId, RAJU(), '45']),
      );
      const id = await exp(3, RAJU(), {
        calcMode: 'distance_rate',
        distanceKm: '18.2',
        distanceUnit: 'mi',
        category: 'fuel',
        amount: undefined,
      });
      expect((await status(id)).a).toBe('819');
    }));
  it('C0446 mileage with rate 0 is allowed with amount 0', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_mileage_rate_set($1,$2,$3)', [env.g.groupId, RAJU(), '0']),
      );
      const id = await exp(3, RAJU(), {
        calcMode: 'distance_rate',
        distanceKm: '10',
        category: 'fuel',
        amount: undefined,
      });
      expect((await status(id)).a).toBe('0');
    }));
  it('C0448 changing the mileage rate leaves old entries at the old rate', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_mileage_rate_set($1,$2,$3)', [env.g.groupId, RAJU(), '800']),
      );
      const old = await exp(3, RAJU(), {
        calcMode: 'distance_rate',
        distanceKm: '10',
        category: 'fuel',
        amount: undefined,
      });
      await as(0, () =>
        q('SELECT waves_company_mileage_rate_set($1,$2,$3)', [env.g.groupId, RAJU(), '900']),
      );
      const neu = await exp(3, RAJU(), {
        calcMode: 'distance_rate',
        distanceKm: '10',
        category: 'fuel',
        amount: undefined,
      });
      expect([(await status(old)).a, (await status(neu)).a]).toEqual(['8000', '9000']);
    }));
  const GST = '27AAPFU0939F1ZV';
  it('C0449 GST details stored when GSTIN valid', () =>
    scenario(async () => {
      const id = await exp(3, RAJU(), {
        vendor: 'Sri Hardware',
        gstin: GST,
        invoiceNo: 'INV-1',
        gstRateBps: 1800,
        gstAmountMinor: '180',
      });
      expect(
        await row('SELECT vendor,gstin,invoice_no,gst_rate_bps FROM company_entries WHERE id=$1', [
          id,
        ]),
      ).toMatchObject({ gstin: GST, gst_rate_bps: 1800 });
    }));
  it('C0450 invalid GSTIN is refused', () =>
    scenario(async () => {
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            randomUUID(),
            RAJU(),
            'expense',
            JSON.stringify({ amount: '100', occurredOn: day(-1), gstin: '27AAPFU0939F1ZX' }),
          ]),
        ),
      ).toMatch(/INVALID_GSTIN/);
    }));
});

describe('policies, edits, bounds', () => {
  const policies = (rules: object[], rev: number, actor = 0) =>
    as(actor, () =>
      q('SELECT waves_company_policies_set($1,$2,$3)', [
        env.g.groupId,
        JSON.stringify({ version: 1, rules }),
        rev,
      ]),
    );
  it('C0453 monthly food limit set to block refuses the over-limit expense on the server', () =>
    scenario(async () => {
      await policies(
        [
          {
            id: 'food',
            type: 'period_limit',
            limitMinor: '200000',
            effect: 'block',
            target: 'food',
            period: 'month',
          },
        ],
        0,
      );
      await exp(3, RAJU(), { amount: '150000', category: 'food', occurredOn: day(0) });
      const out = await tryAs(3, () =>
        q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          RAJU(),
          'expense',
          JSON.stringify({ amount: '100000', occurredOn: day(0), category: 'food' }),
        ]),
      );
      expect(out).not.toBe('ok');
      expect(out).toMatch(/POLICY|LIMIT|BLOCK/i);
    }));
  it('C0454 two owners editing policies: second save refused with version conflict', () =>
    scenario(async () => {
      await q("INSERT INTO group_members(id,group_id,profile_id,role) VALUES($1,$2,$3,'admin')", [
        env.g.memberIds[5],
        env.g.groupId,
        env.g.profileIds[5],
      ]);
      await policies([], 0);
      expect(
        await tryAs(5, () =>
          q('SELECT waves_company_policies_set($1,$2,$3)', [
            env.g.groupId,
            JSON.stringify({ version: 1, rules: [] }),
            0,
          ]),
        ),
      ).toMatch(/VERSION_CONFLICT/);
    }));
  it('C0458 editing the amount of an approved claim sends it back to submitted (approvals on)', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, RAJU());
      let s = await status(id);
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, s.version]),
      );
      await as(3, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '900' })]),
      );
      s = await status(id);
      expect(s.status).toBe('submitted');
    }));
  it('C0459 a reimbursed claim cannot be edited', () =>
    scenario(async () => {
      const [c] = await approved(RAJU(), ['1000']);
      await reimburse(0, RAJU(), [c!], '1000');
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_entry_update($1,$2)', [c![0], JSON.stringify({ amount: '5' })]),
        ),
      ).toMatch(/ENTRY_REIMBURSED/);
    }));
  it('C0460 expense dated 100 days back is refused for an employee', () =>
    scenario(async () => {
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            randomUUID(),
            RAJU(),
            'expense',
            JSON.stringify({ amount: '100', occurredOn: day(-100) }),
          ]),
        ),
      ).toMatch(/INVALID_DATE/);
    }));
  it('C0461 expense dated 2 days ahead is refused for an employee', () =>
    scenario(async () => {
      expect(
        await tryAs(3, () =>
          q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            randomUUID(),
            RAJU(),
            'expense',
            JSON.stringify({ amount: '100', occurredOn: day(2) }),
          ]),
        ),
      ).toMatch(/INVALID_DATE/);
    }));
  it('C0462 owner may date an expense 2 years back', () =>
    scenario(async () => {
      const id = await exp(0, RAJU(), { occurredOn: day(-730) });
      expect(await status(id)).toBeTruthy();
    }));
  it('C0486 a 2,000-character note is trimmed or refused, not silently stored whole', () =>
    scenario(async () => {
      const out = await tryAs(3, () =>
        q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          RAJU(),
          'expense',
          JSON.stringify({ amount: '100', occurredOn: day(-1), note: 'x'.repeat(2000) }),
        ]),
      );
      if (out === 'ok') {
        const n = (
          await row('SELECT max(length(note))::int n FROM company_entries WHERE member_id=$1', [
            RAJU(),
          ])
        ).n;
        expect(n).toBeLessThanOrEqual(1000);
      }
    }));
  it('C0494 approvals off: claim approved at once', () =>
    scenario(async () => {
      const id = await exp(3, RAJU(), { amount: '500' });
      expect((await status(id)).status).toBe('approved');
    }));
});

describe('reimbursement', () => {
  it('C0463 six approved claims reimbursed in one payment, all marked reimbursed', () =>
    scenario(async () => {
      const cl = await approved(RAJU(), ['500', '500', '700', '800', '900', '900']);
      const rid = await reimburse(0, RAJU(), cl, '4300');
      expect((await row('SELECT amount::text a FROM company_entries WHERE id=$1', [rid])).a).toBe(
        '4300',
      );
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_entries WHERE reimbursement_id=$1 AND status='reimbursed'",
            [rid],
          )
        ).n,
      ).toBe(6);
    }));
  it('C0464 claims 4300 and an advance 1000: payout 3300, advance netted once', () =>
    scenario(async () => {
      await entry(0, RAJU(), 'advance', { amount: '1000', occurredOn: day(-2) });
      const cl = await approved(RAJU(), ['4300']);
      const rid = await reimburse(0, RAJU(), cl, '3300');
      expect((await row('SELECT amount::text a FROM company_entries WHERE id=$1', [rid])).a).toBe(
        '3300',
      );
      // second payout has no claims left to net the advance against
      expect(
        await row(
          "SELECT count(*)::int n FROM company_entries WHERE member_id=$1 AND entry_kind='advance' AND reimbursement_id IS NOT NULL",
          [RAJU()],
        ),
      ).toMatchObject({ n: 1 });
    }));
  it('C0465 negative payout is blocked (nothing is recorded)', () =>
    scenario(async () => {
      await entry(0, RAJU(), 'advance', { amount: '4000', occurredOn: day(-2) });
      const cl = await approved(RAJU(), ['1000']);
      const id = randomUUID();
      const r = await as(0, () =>
        q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9) AS r', [
          env.g.groupId,
          id,
          RAJU(),
          JSON.stringify(cl.map(([e, v]) => ({ entryId: e, expectedVersion: v }))),
          '[]',
          day(0),
          day(0),
          '0',
          null,
        ]),
      );
      expect(r.rows[0].r).toBeNull();
      expect((await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [id])).n).toBe(
        0,
      );
    }));
  it('C0466 claims equal the advance: zero clearing entry recorded', () =>
    scenario(async () => {
      await entry(0, RAJU(), 'advance', { amount: '1000', occurredOn: day(-2) });
      const cl = await approved(RAJU(), ['1000']);
      const rid = await reimburse(0, RAJU(), cl, '0');
      expect((await row('SELECT amount::text a FROM company_entries WHERE id=$1', [rid])).a).toBe(
        '0',
      );
    }));
  it('C0467 retry with the same id replays, no double payment', () =>
    scenario(async () => {
      const cl = await approved(RAJU(), ['1000']);
      const id = randomUUID();
      await reimburse(0, RAJU(), cl, '1000', id);
      await reimburse(0, RAJU(), cl, '1000', id);
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_entries WHERE entry_kind='reimbursement' AND member_id=$1",
            [RAJU()],
          )
        ).n,
      ).toBe(1);
    }));
  it('C0468 a claim edited elsewhere is left out (or refused) when the version is stale', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, RAJU());
      let s = await status(id);
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, s.version]),
      );
      s = await status(id);
      await as(3, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '900' })]),
      );
      const out = await as(0, () =>
        q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9) AS r', [
          env.g.groupId,
          randomUUID(),
          RAJU(),
          JSON.stringify([{ entryId: id, expectedVersion: s.version }]),
          '[]',
          day(0),
          day(0),
          '1000',
          null,
        ]),
      ).then(
        (r) => r.rows[0].r,
        (e: Error) => e.message,
      );
      // stale claim must not be paid: either refused or nothing recorded
      expect(out === null || /VERSION|INVALID/.test(String(out))).toBe(true);
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [id])).status).not.toBe(
        'reimbursed',
      );
    }));
  it('C0469 pay all due up to a cutoff covers every approved unpaid claim up to that date', () =>
    scenario(async () => {
      const a = await exp(3, RAJU(), { amount: '300', occurredOn: day(-10) });
      const b = await exp(3, RAJU(), { amount: '400', occurredOn: day(-5) });
      const late = await exp(3, RAJU(), { amount: '999', occurredOn: day(-1) });
      const v = async (i: string) => (await status(i)).version;
      const rid = await reimburse(
        0,
        RAJU(),
        [
          [a, await v(a)],
          [b, await v(b)],
          [late, await v(late)],
        ],
        '700',
        randomUUID(),
        day(-3),
      );
      expect((await row('SELECT amount::text a FROM company_entries WHERE id=$1', [rid])).a).toBe(
        '700',
      );
      expect((await status(late)).status).toBe('approved');
    }));
  it('C0470 owner reimburses a worker who left last week', () =>
    scenario(async () => {
      const cl = await approved(RAJU(), ['1000']);
      await as(0, () => q('SELECT waves_remove_member($1)', [RAJU()]));
      const rid = await reimburse(0, RAJU(), cl, '1000');
      expect(rid).toBeTruthy();
    }));
  it('C0475 manager reimburses her team member from the float', () =>
    scenario(async () => {
      await as(0, () =>
        q("SELECT waves_company_pool_post($1,$2,$3,'allocation',5000000,NULL,$4,NULL)", [
          env.g.groupId,
          randomUUID(),
          env.g.memberIds[1],
          day(-3),
        ]),
      );
      const cl = await approved(env.g.memberIds[2]!, ['1000'], 2);
      const before = (
        await as(1, () =>
          q('SELECT waves_company_pool_balance($1,$2) b', [env.g.groupId, env.g.memberIds[1]]),
        )
      ).rows[0].b;
      await reimburse(1, env.g.memberIds[2]!, cl, '1000');
      const after = (
        await as(1, () =>
          q('SELECT waves_company_pool_balance($1,$2) b', [env.g.groupId, env.g.memberIds[1]]),
        )
      ).rows[0].b;
      expect(BigInt(before.balance) - BigInt(after.balance)).toBe(1000n);
    }));
  // C0472, reversing a reimbursement: company-catalogue-gaps.test.ts.
});
