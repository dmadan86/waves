// Catalogue area D: approvals (C0494-C0530). Owner = profile 0, manager Selvi = 1 (team: 2), Raju = 3 (no manager).
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const { env, q, row, as, tryAs, scenario, entry, approvalsOn, addMember, addVendor, join, invite } =
  ucEnv();
const day = (n = 0) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const M = (i: number) => env.g.memberIds[i]!;
const exp = (actor: number, member: string, data: object = {}) =>
  entry(actor, member, 'expense', { amount: '1000', occurredOn: day(-1), ...data });
const st = (id: string) =>
  row('SELECT status,version,review_note FROM company_entries WHERE id=$1', [id]);
const transition = (actor: number, id: string, to: string, v: number, note: string | null = null) =>
  tryAs(actor, () => q('SELECT waves_company_entry_transition($1,$2,$3,$4)', [id, to, note, v]));
const secondOwner = async (threshold: number) => {
  await addMember(5, 'admin');
  await as(0, () =>
    q('SELECT waves_company_second_approval_set($1,true,$2)', [env.g.groupId, String(threshold)]),
  );
};

describe('approvals basics', () => {
  it('C0497 reject with an empty note is refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const s = await st(id);
      expect(await transition(0, id, 'rejected', s.version, '  ')).toMatch(/REVIEW_NOTE_REQUIRED/);
    }));
  it('C0499 reject note of 501 characters is refused (max 500)', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const s = await st(id);
      const out = await transition(0, id, 'rejected', s.version, 'x'.repeat(501));
      expect(out).not.toBe('ok');
    }));
  it('C0500 rejected claim edited and resubmitted: back to submitted, reviewers notified again', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const s = await st(id);
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'rejected','need bill',$2)", [id, s.version]),
      );
      await q('DELETE FROM notifications WHERE group_id=$1', [env.g.groupId]);
      await as(3, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '900' })]),
      );
      expect((await st(id)).status).toBe('submitted');
      const n = await q(
        "SELECT profile_id FROM notifications WHERE group_id=$1 AND kind LIKE 'company\\_%'",
        [env.g.groupId],
      );
      expect(n.rows.map((r) => r.profile_id)).toContain(env.g.profileIds[0]);
    }));
  it('C0501 owner and manager approve the same claim: one wins, the other is refused, status approved', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(2, M(2));
      const s = await st(id);
      expect(await transition(1, id, 'approved', s.version)).toBe('ok');
      expect(await transition(0, id, 'approved', s.version)).toMatch(
        /VERSION_CONFLICT|INVALID_TRANSITION/,
      );
      expect((await st(id)).status).toBe('approved');
    }));
  it('C0502 owner approves while manager rejects: first wins, second refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(2, M(2));
      const s = await st(id);
      expect(await transition(0, id, 'approved', s.version)).toBe('ok');
      expect(await transition(1, id, 'rejected', s.version, 'no')).toMatch(
        /VERSION_CONFLICT|INVALID_TRANSITION/,
      );
      expect((await st(id)).status).toBe('approved');
    }));
  it('C0503 approval on a stale version after an edit is refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(2, M(2));
      const old = (await st(id)).version;
      await as(2, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '1500' })]),
      );
      expect(await transition(1, id, 'approved', old)).toMatch(/VERSION_CONFLICT/);
    }));
  it('C0504 employee approves own claim by API: refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      expect(await transition(3, id, 'approved', (await st(id)).version)).toMatch(/ADMIN_ONLY/);
    }));
  it('C0505 a colleague approves another employee claim by API: refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      expect(await transition(4, id, 'approved', (await st(id)).version)).toMatch(/ADMIN_ONLY/);
    }));
  it('C0506 removed manager approving an old team claim is refused', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(2, M(2));
      await as(0, () => q('SELECT waves_company_member_assign($1,NULL,NULL)', [M(2)]));
      await as(0, () => q('SELECT waves_remove_member($1)', [M(1)]));
      expect(await transition(1, id, 'approved', (await st(id)).version)).not.toBe('ok');
    }));
  it('C0507 owner turns approvals off with claims pending: pending stay submitted until reviewed (observed)', () =>
    scenario(async () => {
      await approvalsOn();
      const ids = [await exp(3, M(3)), await exp(3, M(3))];
      await as(0, () => q('SELECT waves_company_settings_set($1,NULL,false)', [env.g.groupId]));
      for (const id of ids) expect((await st(id)).status).toBe('submitted');
      const s = await st(ids[0]!);
      expect(await transition(0, ids[0]!, 'approved', s.version)).toBe('ok');
    }));
  it('C0508 turning approvals on leaves approved history unchanged', () =>
    scenario(async () => {
      const id = await exp(3, M(3));
      expect((await st(id)).status).toBe('approved');
      await approvalsOn();
      expect((await st(id)).status).toBe('approved');
    }));
  it('C0509 approvals on: the owner own entry is also submitted', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(0, M(0));
      expect((await st(id)).status).toBe('submitted');
    }));
  it('C0510 approvals off and a rejected claim edited: approved again, not stuck', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const v0 = (await st(id)).version;
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'rejected','no',$2)", [id, v0]),
      );
      await as(0, () => q('SELECT waves_company_settings_set($1,NULL,false)', [env.g.groupId]));
      await as(3, () =>
        q('SELECT waves_company_entry_update($1,$2)', [id, JSON.stringify({ amount: '900' })]),
      );
      expect((await st(id)).status).toBe('approved');
    }));
  it('C0511 assistant claim held for review while agent approval is on, even with approvals off', () =>
    scenario(async () => {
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
      expect((await st(id)).status).toBe('submitted');
    }));
});

describe('approval rules and edge', () => {
  it('C0520 approval limit by amount: only the second-owner threshold exists (manager cannot approve above it)', () =>
    scenario(async () => {
      await approvalsOn();
      await secondOwner(500000);
      const id = await exp(2, M(2), { amount: '600000' });
      expect(await transition(1, id, 'approved', (await st(id)).version)).toMatch(
        /SECOND_OWNER_REQUIRED/,
      );
      const small = await exp(2, M(2), { amount: '100000' });
      expect(await transition(1, small, 'approved', (await st(small)).version)).toBe('ok');
    }));
  it('C0523 approved claim cannot be undone to rejected (void instead)', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const v0 = (await st(id)).version;
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v0]),
      );
      expect(await transition(0, id, 'rejected', (await st(id)).version, 'oops')).toMatch(
        /INVALID_TRANSITION/,
      );
    }));
  it('C0524 claim approved then a new photo is added: evidence change resubmits', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await exp(3, M(3));
      const v0 = (await st(id)).version;
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'approved',NULL,$2)", [id, v0]),
      );
      const att = randomUUID();
      const path = `${id}/${att}/${randomUUID()}.jpg`;
      await q(`SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
        env.g.profileIds[3],
        env.g.groupId,
        path,
      ]);
      await q(`SELECT waves_storage_record($1,$2,'company-entry-images',$3,100,'image/jpeg')`, [
        env.g.profileIds[3],
        env.g.groupId,
        path,
      ]);
      await as(3, () => q('SELECT waves_attach_company_entry_image($1,$2,$3)', [id, path, att]));
      expect((await st(id)).status).toBe('submitted');
    }));
  it('C0525 vendor bill from a vendor login is pending even with approvals off', () =>
    scenario(async () => {
      const v = await addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [M(4)]);
      await join(await invite(0, v), 4);
      const bill = randomUUID();
      await as(4, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          bill,
          v,
          'bill',
          JSON.stringify({ amount: '1000', occurredOn: day(-1) }),
        ]),
      );
      expect(
        (await row('SELECT status FROM company_vendor_entries WHERE id=$1', [bill])).status,
      ).toBe('pending');
    }));
  it('C0526 leave request always needs a decision, approvals off', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(3, () =>
        q('SELECT waves_company_leave_set($1,$2,$3,$4,$4,false,$5,NULL)', [
          env.g.groupId,
          id,
          M(3),
          day(3),
          'casual',
        ]),
      );
      expect((await row('SELECT status FROM company_leave WHERE id=$1', [id])).status).toBe(
        'pending',
      );
    }));
  it('C0528 second-owner rule threshold 50,000: claim of 49,999 may be approved by the manager', () =>
    scenario(async () => {
      await approvalsOn();
      await secondOwner(5000000);
      const id = await exp(2, M(2), { amount: '4999900' });
      expect(await transition(1, id, 'approved', (await st(id)).version)).toBe('ok');
    }));
  it('C0529 claim of exactly 50,000 needs an owner other than its creator', () =>
    scenario(async () => {
      await approvalsOn();
      await secondOwner(5000000);
      const id = await exp(0, M(2), { amount: '5000000' });
      expect(await transition(1, id, 'approved', (await st(id)).version)).toMatch(
        /SECOND_OWNER_REQUIRED/,
      );
      expect(await transition(0, id, 'approved', (await st(id)).version)).toMatch(
        /SECOND_OWNER_REQUIRED/,
      );
      expect(await transition(5, id, 'approved', (await st(id)).version)).toBe('ok');
    }));
  it('C0530 voiding an approved claim stores the reason and drops it from live entries', () =>
    scenario(async () => {
      const id = await exp(3, M(3));
      await as(0, () => q("SELECT waves_company_entry_void($1,'duplicate')", [id]));
      expect(
        await row(
          'SELECT void_reason,deleted_at IS NOT NULL gone FROM company_entries WHERE id=$1',
          [id],
        ),
      ).toMatchObject({ void_reason: 'duplicate', gone: true });
    }));
});
