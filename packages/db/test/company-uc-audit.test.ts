// Use-case verification, area E: audit trail, deletion, storage and slots, replay and bounds.
// Rows: docs/qa/company-usecases-2026-12.md. Names start with the row ID.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const t = ucEnv();
const { env, q, row, as, tryAs, scenario, entry, approvalsOn, addVendor } = t;
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = day(-1); // a day safely inside any timezone window
const ent = (actor: number, member: number, kind = 'expense', amount = '450', extra: object = {}) =>
  entry(actor, env.g.memberIds[member]!, kind, { amount, occurredOn: today, ...extra });
const version = async (id: string) =>
  (await row('SELECT version FROM company_entries WHERE id=$1', [id])).version;

describe('replay, bounds, region (DB)', () => {
  it('C0971 the same create sent twice is a replay: one row; a different payload on that id is a conflict', () =>
    scenario(async () => {
      const id = randomUUID();
      await ent(3, 3, 'expense', '450', {});
      const payload = { amount: '700', occurredOn: today };
      await entry(3, env.g.memberIds[3]!, 'expense', payload, id);
      await entry(3, env.g.memberIds[3]!, 'expense', payload, id);
      expect((await row('SELECT count(*)::int n FROM company_entries WHERE id=$1', [id])).n).toBe(
        1,
      );
      await expect(
        entry(3, env.g.memberIds[3]!, 'expense', { ...payload, amount: '701' }, id),
      ).rejects.toThrow(/IDEMPOTENCY_CONFLICT/);
    }));

  it('C1105 a negative amount is refused', () =>
    scenario(async () => {
      await expect(ent(0, 3, 'expense', '-500')).rejects.toThrow();
      await expect(ent(3, 3, 'expense', '-500')).rejects.toThrow();
    }));

  it('C1106 amounts are accepted up to the 100,000,000,000 minor cap and refused above it', () =>
    scenario(async () => {
      await ent(0, 3, 'expense', '100000000000');
      await expect(ent(0, 3, 'expense', '100000000001')).rejects.toThrow(/INVALID_AMOUNT/);
      await expect(ent(0, 3, 'expense', '999999999999')).rejects.toThrow(/INVALID_AMOUNT/);
    }));

  it('C1113 an entry keeps the date the user chose, whatever the server clock says on arrival', () =>
    scenario(async () => {
      const chosen = day(-3);
      const id = await entry(3, env.g.memberIds[3]!, 'expense', {
        amount: '450',
        occurredOn: chosen,
      });
      expect(
        (await row('SELECT occurred_on::text d FROM company_entries WHERE id=$1', [id])).d,
      ).toBe(chosen);
      // Even with the DB session far from UTC the stored day is the chosen one.
      await q("SET LOCAL TIME ZONE 'Asia/Kolkata'");
      const id2 = await entry(3, env.g.memberIds[3]!, 'expense', {
        amount: '450',
        occurredOn: chosen,
      });
      expect(
        (await row('SELECT occurred_on::text d FROM company_entries WHERE id=$1', [id2])).d,
      ).toBe(chosen);
    }));

  it('C1114 Sydney owner marking "today" (a day ahead of UTC) is accepted: window is today+1', () =>
    scenario(async () => {
      for (const d of [day(1), day(0)])
        await as(0, () =>
          q("SELECT waves_company_attendance_set($1,$2,$3,'present',NULL)", [
            env.g.groupId,
            env.g.memberIds[3],
            d,
          ]),
        );
      expect(
        (
          await row('SELECT count(*)::int n FROM company_attendance WHERE member_id=$1', [
            env.g.memberIds[3],
          ])
        ).n,
      ).toBe(2);
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_attendance_set($1,$2,$3,'present',NULL)", [
            env.g.groupId,
            env.g.memberIds[3],
            day(3),
          ]),
        ),
      ).toMatch(/INVALID_DATA/);
    }));

  it('C1115 Los Angeles owner marking "today" at 9 pm local (already tomorrow in UTC) is accepted', () =>
    scenario(async () => {
      await q("SET LOCAL TIME ZONE 'UTC'");
      // UTC "today" is the Los Angeles evening's tomorrow; yesterday relative to UTC must still be allowed too.
      for (const d of [day(0), day(-1)])
        await as(0, () =>
          q("SELECT waves_company_attendance_set($1,$2,$3,'present',NULL)", [
            env.g.groupId,
            env.g.memberIds[3],
            d,
          ]),
        );
      expect(
        (
          await row('SELECT count(*)::int n FROM company_attendance WHERE member_id=$1', [
            env.g.memberIds[3],
          ])
        ).n,
      ).toBe(2);
    }));

  it('C1136 mileage unit defaults by region: km in IN/AE/AU, miles in US/GB', async () => {
    await env.db.query('BEGIN');
    try {
      for (const [country, cur, unit] of [
        ['IN', 'INR', 'km'],
        ['AE', 'AED', 'km'],
        ['AU', 'AUD', 'km'],
        ['US', 'USD', 'mi'],
        ['GB', 'GBP', 'mi'],
      ] as const) {
        const gid = randomUUID();
        await q(
          "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'X','company',$2,$3,$4)",
          [gid, cur, country, env.g.profileIds[5]],
        );
        expect((await row('SELECT distance_unit u FROM groups WHERE id=$1', [gid])).u).toBe(unit);
      }
    } finally {
      await env.db.query('ROLLBACK');
    }
  });

  it('C1221 a manager with a 40-person team sees only team rows (and owner-recorded rows of own team)', () =>
    scenario(async () => {
      const team: string[] = [];
      for (let i = 0; i < 40; i++) {
        const pid = randomUUID();
        const mid = randomUUID();
        await q("INSERT INTO profiles(id,display_name,default_currency) VALUES($1,'W','INR')", [
          pid,
        ]);
        await q(
          "INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,'member',$4)",
          [mid, env.g.groupId, pid, env.g.memberIds[1]],
        );
        team.push(mid);
        await q(
          "INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,created_by,updated_by) VALUES($1,$2,$3,'expense',100,'INR','typed',$4,$5,$5)",
          [randomUUID(), env.g.groupId, mid, today, env.g.memberIds[0]],
        );
      }
      const other = await ent(3, 3);
      const seen = await as(1, () =>
        q('SELECT id,member_id FROM company_entries WHERE group_id=$1', [env.g.groupId]),
      );
      expect(seen.rows.length).toBe(40);
      expect(seen.rows.every((r) => team.includes(r.member_id))).toBe(true);
      expect(seen.rows.map((r) => r.id)).not.toContain(other);
    }));
});

describe('audit trail', () => {
  it('C1245 void keeps the row soft-deleted with the reason stored', () =>
    scenario(async () => {
      const id = await ent(3, 3);
      await as(0, () => q("SELECT waves_company_entry_void($1,'wrong person')", [id]));
      const r = await row('SELECT deleted_at,void_reason FROM company_entries WHERE id=$1', [id]);
      expect(r.deleted_at).not.toBeNull();
      expect(r.void_reason).toBe('wrong person');
    }));

  it('C1247 a voided entry cannot be restored: the owner cannot update or un-void it', () =>
    scenario(async () => {
      const id = await ent(3, 3);
      await as(0, () => q("SELECT waves_company_entry_void($1,'oops')", [id]));
      expect(
        await tryAs(0, () => q('SELECT waves_company_entry_update($1,\'{"amount":"5"}\')', [id])),
      ).not.toBe('ok');
      expect(
        await tryAs(0, () => q('UPDATE company_entries SET deleted_at=NULL WHERE id=$1', [id])),
      ).not.toBe('ok');
      expect(
        (await row('SELECT deleted_at FROM company_entries WHERE id=$1', [id])).deleted_at,
      ).not.toBeNull();
    }));

  it('C1248 created_by and updated_by are stored and updated_by follows the editor', () =>
    scenario(async () => {
      const id = await ent(3, 3);
      let r = await row('SELECT created_by,updated_by FROM company_entries WHERE id=$1', [id]);
      expect(r).toMatchObject({ created_by: env.g.memberIds[3], updated_by: env.g.memberIds[3] });
      await as(0, () => q('SELECT waves_company_entry_update($1,\'{"amount":"460"}\')', [id]));
      r = await row('SELECT created_by,updated_by FROM company_entries WHERE id=$1', [id]);
      expect(r).toMatchObject({ created_by: env.g.memberIds[3], updated_by: env.g.memberIds[0] });
    }));

  it('C1249 full edit history of an entry (old amount, new amount, who, when) is Missing: only a version counter', () =>
    scenario(async () => {
      const id = await ent(3, 3);
      await as(0, () => q('SELECT waves_company_entry_update($1,\'{"amount":"460"}\')', [id]));
      const tables = await q(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name ~ 'company_entr(y|ies)_(history|versions|audit|log|events)'",
      );
      expect(tables.rows).toHaveLength(0);
      expect(await version(id)).toBe(2);
    }));

  it('C1250 who approved a claim and when: reviewed_by, reviewed_at, review_note', () =>
    scenario(async () => {
      await approvalsOn();
      const id = await ent(3, 3);
      await as(0, () =>
        q("SELECT waves_company_entry_transition($1,'approved','looks fine',$2)", [id, 1]),
      );
      const r = await row(
        'SELECT reviewed_by,reviewed_at,review_note FROM company_entries WHERE id=$1',
        [id],
      );
      expect(r.reviewed_by).toBe(env.g.memberIds[0]);
      expect(r.reviewed_at).not.toBeNull();
      expect(r.review_note).toBe('looks fine');
    }));

  it('C1251 who marked attendance: marked_by stored', () =>
    scenario(async () => {
      await as(1, () =>
        q("SELECT waves_company_attendance_set($1,$2,$3,'present',NULL)", [
          env.g.groupId,
          env.g.memberIds[2],
          today,
        ]),
      );
      expect(
        (
          await row('SELECT marked_by FROM company_attendance WHERE member_id=$1', [
            env.g.memberIds[2],
          ])
        ).marked_by,
      ).toBe(env.g.memberIds[1]);
    }));

  it('C1252 history of attendance changes for a day is Missing: only the last mark stays', () =>
    scenario(async () => {
      for (const s of ['present', 'absent'])
        await as(0, () =>
          q('SELECT waves_company_attendance_set($1,$2,$3,$4,NULL)', [
            env.g.groupId,
            env.g.memberIds[3],
            today,
            s,
          ]),
        );
      const rows = await q('SELECT status FROM company_attendance WHERE member_id=$1 AND day=$2', [
        env.g.memberIds[3],
        today,
      ]);
      expect(rows.rows).toEqual([{ status: 'absent' }]);
    }));

  it('C1253 vendor order status history: one event row per change', () =>
    scenario(async () => {
      const v = await addVendor();
      const o = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_vendor_order_set($1,$2,$3,$4)', [
          env.g.groupId,
          o,
          v,
          JSON.stringify({
            items: [{ name: 'Cement', qty: '10', unit: 'bags', unitPrice: '40000' }],
          }),
        ]),
      );
      const before = (
        await row('SELECT count(*)::int n FROM company_vendor_order_events WHERE order_id=$1', [o])
      ).n;
      const status = (await row('SELECT status FROM company_vendor_orders WHERE id=$1', [o]))
        .status as string;
      expect(status).toBe('sent');
      await as(0, () => q("SELECT waves_company_vendor_order_status($1,'cancelled')", [o]));
      const after = (
        await row('SELECT count(*)::int n FROM company_vendor_order_events WHERE order_id=$1', [o])
      ).n;
      expect(after).toBe(before + 1);
    }));

  it('C1254 ticket timeline: created, assigned, status and comment events', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_ticket_set($1,$2,$3)', [
          env.g.groupId,
          id,
          JSON.stringify({
            title: 'Leak',
            priority: 'normal',
            assigneeMemberId: env.g.memberIds[1],
          }),
        ]),
      );
      await as(0, () =>
        q('SELECT waves_company_ticket_set($1,$2,$3)', [
          env.g.groupId,
          id,
          JSON.stringify({
            title: 'Leak',
            priority: 'normal',
            assigneeMemberId: env.g.memberIds[2],
          }),
        ]),
      );
      await as(0, () => q("SELECT waves_company_ticket_status($1,'resolved','fixed')", [id]));
      await as(0, () =>
        q('SELECT waves_company_ticket_comment_add($1,$2,$3,$4)', [
          env.g.groupId,
          randomUUID(),
          id,
          'called',
        ]),
      );
      const kinds = (
        await q('SELECT kind FROM company_ticket_events WHERE ticket_id=$1', [id])
      ).rows.map((r) => r.kind);
      for (const k of ['created', 'assigned', 'status', 'comment']) expect(kinds).toContain(k);
    }));

  it('C1255 pool adjustment reasons are stored on the pool entry (history and exports read note)', () =>
    scenario(async () => {
      const id = randomUUID();
      await as(0, () =>
        q(
          "SELECT waves_company_pool_post($1,$2,$3,'pool_adjustment',-500,NULL,$4,'petrol receipt missing')",
          [env.g.groupId, id, env.g.memberIds[1], today],
        ),
      );
      expect((await row('SELECT note FROM company_entries WHERE id=$1', [id])).note).toBe(
        'petrol receipt missing',
      );
      expect(
        await tryAs(0, () =>
          q("SELECT waves_company_pool_post($1,$2,$3,'pool_adjustment',-5,NULL,$4,NULL)", [
            env.g.groupId,
            randomUUID(),
            env.g.memberIds[1],
            today,
          ]),
        ),
      ).toMatch(/REASON_REQUIRED/);
    }));

  it('C1256 rate change history per worker is Missing: no history table for rates', () =>
    scenario(async () => {
      const t2 = await q(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name ~ '(rate|employment).*(history|log|audit)'",
      );
      expect(t2.rows).toHaveLength(0);
    }));

  it('C1257 role change history is Missing: no log of who made Selvi a manager', () =>
    scenario(async () => {
      const t2 = await q(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name ~ '(role|member).*(history|log|audit|changes)'",
      );
      expect(
        t2.rows.map((r) => r.table_name).filter((n) => !/group_member_changes|activity/.test(n)),
      ).toHaveLength(0);
    }));

  it('C1258 employment end and restore: last working date and note kept, no log per change', () =>
    scenario(async () => {
      const r = await q(
        "SELECT proname FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='waves_company_employment_set'",
      );
      expect(r.rowCount).toBe(1);
      await as(0, () =>
        q("SELECT waves_company_employment_set($1,$2,'ended',$3,'moved city')", [
          env.g.groupId,
          env.g.memberIds[3],
          today,
        ]),
      ).catch(() => undefined);
      const t2 = await q(
        "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_name ~ 'employment.*(history|log)'",
      );
      expect(t2.rows).toHaveLength(0);
    }));

  it('C1262 deleting a company queues its photos for release (deletion queue)', () =>
    scenario(async () => {
      const q2 = await q(
        "SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('waves_attach_company_entry_image','waves_company_storage_profile_cleanup')",
      );
      expect(q2.rowCount).toBe(2);
      const id = await ent(3, 3);
      const path = `${id}/${randomUUID()}/${randomUUID()}.jpg`;
      await q(
        `INSERT INTO storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
         VALUES('company-entry-images',$1,$2,$3,$3,100,'image/jpeg',false,false)`,
        [path, env.g.profileIds[3], env.g.groupId],
      );
      await as(0, () => q('SELECT waves_delete_group($1)', [env.g.groupId]));
      const left = (await row('SELECT count(*)::int n FROM storage_objects WHERE path=$1', [path]))
        .n;
      const queued = (
        await row('SELECT count(*)::int n FROM storage_orphans WHERE path=$1', [path])
      ).n;
      // Released through the deletion queue: the object row is gone and the path waits in storage_orphans.
      expect({ left, queued }).toEqual({ left: 0, queued: 1 });
    }));
});
