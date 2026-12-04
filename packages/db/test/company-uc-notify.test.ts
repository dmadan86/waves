// Catalogue area D: notifications recipients (waves_notify / waves_company_notify_trigger) C0888-C0947.
// Owner 0, manager 1, employee 2 (team of 1), Raju 3, 4; second owner = addMember(5,'admin').
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, scenario, entry, approvalsOn, addMember, addVendor, join, invite } =
  ucEnv();
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const M = (i: number) => env.g.memberIds[i]!;
const clear = () => q('DELETE FROM notifications WHERE group_id=$1', [env.g.groupId]);
const heard = async (kind?: string) => {
  const r = await q(
    'SELECT kind,profile_id FROM notifications WHERE group_id=$1 AND ($2::text IS NULL OR kind=$2) ORDER BY created_at',
    [env.g.groupId, kind ?? null],
  );
  return r.rows.map((x) => `${x.kind}:${env.g.profileIds.indexOf(x.profile_id)}`);
};

describe('who hears what', () => {
  it('C0888 the employee manager left: owners hear about the claim instead', () =>
    scenario(async () => {
      await approvalsOn();
      await as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [M(2)]));
      await as(0, () => q('SELECT waves_remove_member($1)', [M(1)]));
      await clear();
      await entry(2, M(2), 'expense', { amount: '500', occurredOn: day(-1) });
      expect(await heard('company_claim_submitted')).toEqual(['company_claim_submitted:0']);
    }));
  it('C0892 wage run retried by sync: no second push', () =>
    scenario(async () => {
      const run = randomUUID();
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
      const pay = () =>
        as(0, () =>
          q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
            env.g.groupId,
            run,
            day(-14),
            day(-8),
            day(-7),
            JSON.stringify([line]),
          ]),
        );
      await pay();
      await pay();
      expect(await heard('company_payment')).toEqual(['company_payment:3']);
    }));
  it('C0893 owner edits an approved claim note only: no push', () =>
    scenario(async () => {
      const id = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-1) });
      await clear();
      await as(0, () =>
        q('SELECT waves_company_entry_update($1,$2)', [
          id,
          JSON.stringify({ note: 'sand for slab' }),
        ]),
      );
      expect(await heard()).toEqual([]);
    }));
  it('C0896 employee creates a task for himself and finishes it: owners hear "finished"', () =>
    scenario(async () => {
      const t = randomUUID();
      const work = (status: string) =>
        as(3, () =>
          q('SELECT waves_company_work_set($1,$2,$3,$4,$5,NULL,$6,NULL,NULL)', [
            env.g.groupId,
            t,
            M(3),
            day(0),
            'Level the floor',
            status,
          ]),
        );
      await work('todo');
      await clear();
      await work('done');
      expect(await heard('company_task_done')).toEqual(['company_task_done:0']);
    }));
  // FAIL: owners cannot be task assignees at all (waves_company_work_set v_roles = member only) -> UNKNOWN_MEMBER.
  it('C0897 [FAIL] owner gives himself a task: no push to himself', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_work_set($1,$2,$3,$4,$5,NULL,$6,NULL,NULL)', [
          env.g.groupId,
          randomUUID(),
          M(0),
          day(0),
          'Pay GST',
          'todo',
        ]),
      );
      expect(await heard()).toEqual([]);
    }));
  it('C0898 vendor payment for a vendor without a login: no push, nothing fails', () =>
    scenario(async () => {
      const v = await addVendor();
      await as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'advance',
          JSON.stringify({ amount: '1000', occurredOn: day(-1) }),
        ]),
      );
      expect(await heard()).toEqual([]);
      expect(
        (await row('SELECT count(*)::int n FROM company_vendor_entries WHERE vendor_id=$1', [v])).n,
      ).toBe(1);
    }));
  it('C0924 not-employed worker: old claim approved -> no push and no in-app row', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-2) });
      await as(0, () =>
        q('SELECT waves_company_employment_set($1,$2,false,$3,NULL,false,NULL)', [
          env.g.groupId,
          M(3),
          day(-1),
        ]),
      );
      await clear();
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;
      await as(0, () => q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v]));
      expect(await heard('company_claim_approved')).toEqual([]);
    }));
  it('C0925 removed worker: nothing is sent for that company (waves_notify drops it)', () =>
    scenario(async () => {
      await as(0, () => q('SELECT waves_remove_member($1)', [M(3)]));
      await clear();
      const r = await q(
        "SELECT waves_notify($1,$2,'company_payment','t','b',NULL,'{}'::jsonb,$3) id",
        [env.g.profileIds[3], env.g.groupId, randomUUID()],
      );
      expect(r.rows[0].id).toBeNull();
      expect(await heard()).toEqual([]);
    }));
  it('C0926 removed vendor login is never notified again', () =>
    scenario(async () => {
      const v = await addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [M(4)]);
      const r = await join(await invite(0, v), 4);
      await as(0, () => q('SELECT waves_remove_member($1)', [r.member_id]));
      await clear();
      await as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'advance',
          JSON.stringify({ amount: '1000', occurredOn: day(-1) }),
        ]),
      );
      expect(await heard()).toEqual([]);
    }));
  it('C0927 notification write fails: the money write still succeeds and a warning is logged', () =>
    scenario(async () => {
      await q('ALTER TABLE notifications ADD CONSTRAINT uc_break_notify CHECK (false) NOT VALID');
      const notices: string[] = [];
      const on = (n: { message?: string }) => notices.push(n.message ?? '');
      env.db.on('notice', on);
      await approvalsOn();
      const id = await entry(3, M(3), 'expense', { amount: '500', occurredOn: day(-1) });
      env.db.off('notice', on);
      expect((await row('SELECT status FROM company_entries WHERE id=$1', [id])).status).toBe(
        'submitted',
      );
      expect(notices.join(' ')).toMatch(/waves_company_notify_trigger/);
    }));
  it('C0947 assistant adds a claim: the reviewer (other owner) is notified like any claim', () =>
    scenario(async () => {
      await addMember(5, 'admin');
      await as(0, () =>
        q('SELECT waves_company_agent_settings_set($1,true,true)', [env.g.groupId]),
      );
      await as(0, () =>
        q('SELECT waves_company_agent_link($1,$2)', [env.g.groupId, 'assistant-uc']),
      );
      const id = randomUUID();
      await q('SAVEPOINT ag');
      await q("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({
          sub: env.g.profileIds[0],
          role: 'authenticated',
          client_id: 'assistant-uc',
        }),
      ]);
      await q('SET LOCAL ROLE authenticated');
      await q('SELECT waves_company_agent_entry_add($1,$2,$3,$4)', [
        env.g.groupId,
        id,
        M(3),
        JSON.stringify({ amount: '500', occurredOn: day(-1) }),
      ]);
      await q('RESET ROLE');
      expect(await heard('company_claim_submitted')).toEqual(['company_claim_submitted:5']);
    }));
});
