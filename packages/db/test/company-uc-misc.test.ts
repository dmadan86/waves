// Use-case verification, area E: deletion, retention, slots, storage packs, scale and misc DB rows.
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join as pathJoin } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ucEnv } from './company-uc-harness';

const t = ucEnv();
const { env, q, row, as, tryAs, scenario, entry, addVendor, invite, join } = t;
const day = (offset = 0) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const today = day(-1);
const GB = 1024 ** 3;
const FREE = 262144000;
const ent = (actor: number, member: number, kind = 'expense', amount = '450', extra: object = {}) =>
  entry(actor, env.g.memberIds[member]!, kind, { amount, occurredOn: today, ...extra });
const ms = async (fn: () => Promise<unknown>) => {
  const s = performance.now();
  await fn();
  return performance.now() - s;
};
const slotApply = async (
  txn: string,
  active: boolean,
  at = new Date(),
  user = env.g.profileIds[0]!,
) =>
  (
    await q('SELECT waves_company_slot_apply($1,$2,$3,$4,$5) AS o', [
      randomUUID(),
      'TEST',
      user,
      at,
      JSON.stringify({ kind: 'company_slot', store_txn_id: txn, active }),
    ])
  ).rows[0].o as string;
const packApply = async (
  action: Record<string, unknown>,
  at = new Date(),
  user = env.g.profileIds[0]!,
) =>
  (
    await q('SELECT waves_company_storage_pack_apply($1,$2,$3,$4,$5) AS o', [
      randomUUID(),
      'TEST',
      user,
      at,
      JSON.stringify({ kind: 'company_storage', ...action }),
    ])
  ).rows[0].o as string;
const quota = async (gid = env.g.groupId) =>
  Number((await row('SELECT waves_company_storage_quota($1) q', [gid])).q);
/** A second company owned by profile 0 (owner), created as a service write (no slot check). */
const secondCompany = async () => {
  const gid = randomUUID();
  await q(
    "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Second','company','INR','IN',$2)",
    [gid, env.g.profileIds[0]],
  );
  await q("INSERT INTO group_members(group_id,profile_id,role) VALUES($1,$2,'admin')", [
    gid,
    env.g.profileIds[0],
  ]);
  return gid;
};
const createAs = (i: number) =>
  as(i, async () => {
    const id = randomUUID();
    await q("SELECT waves_create_group('Co','company','INR',NULL,false,$1)", [id]);
    return id;
  });

describe('deletion and retention', () => {
  it('C1260 owner deletes a company with 3,000 entries: soft delete, rows kept, slot freed', () =>
    scenario(async () => {
      await q(
        `INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,created_by,updated_by)
         SELECT gen_random_uuid(),$1,$2,'expense',100,'INR','typed',$3,$4,$4 FROM generate_series(1,3000)`,
        [env.g.groupId, env.g.memberIds[3], today, env.g.memberIds[0]],
      );
      const txn = `GPA.${randomUUID()}`;
      await slotApply(txn, true);
      await q('UPDATE company_slots SET group_id=$1 WHERE store_txn_id=$2', [env.g.groupId, txn]);
      await as(0, () => q('SELECT waves_delete_group($1)', [env.g.groupId]));
      expect(
        (await row('SELECT deleted_at FROM groups WHERE id=$1', [env.g.groupId])).deleted_at,
      ).not.toBeNull();
      expect(
        (
          await row('SELECT count(*)::int n FROM company_entries WHERE group_id=$1', [
            env.g.groupId,
          ])
        ).n,
      ).toBe(3000);
      const st = (await as(0, () => q('SELECT waves_company_slot_status() s'))).rows[0].s;
      expect(st.has_free_slot).toBe(true);
    }));

  // Observed: waves_purge_deleted_groups skips type 'company' for ever (migration 20261219090000 says retention is
  // "a separate decision"), so a deleted company is never purged.
  it.fails('C1260 [FAIL] a deleted company is purged later (40 days after delete)', () =>
    scenario(async () => {
      await as(0, () => q('SELECT waves_delete_group($1)', [env.g.groupId]));
      await q("UPDATE groups SET deleted_at=now()-interval '40 days' WHERE id=$1", [env.g.groupId]);
      await q('SELECT waves_purge_deleted_groups(1000)');
      expect((await row('SELECT count(*)::int n FROM groups WHERE id=$1', [env.g.groupId])).n).toBe(
        0,
      );
    }),
  );

  // Missing: there is no restore RPC and the owner's direct UPDATE of groups.deleted_at is refused.
  it('C1261 [MISSING] an owner cannot restore a deleted company: no restore RPC, direct write refused', () =>
    scenario(async () => {
      expect(
        (
          await q(
            "SELECT 1 FROM pg_proc WHERE proname ~ '(restore|undelete).*group|group.*(restore|undelete)'",
          )
        ).rowCount,
      ).toBe(0);
      await as(0, () => q('SELECT waves_delete_group($1)', [env.g.groupId]));
      await tryAs(0, () => q('UPDATE groups SET deleted_at=NULL WHERE id=$1', [env.g.groupId]));
      expect(
        (await row('SELECT deleted_at FROM groups WHERE id=$1', [env.g.groupId])).deleted_at,
      ).not.toBeNull();
    }));

  it('C1263 owner removes a vendor: vendor login loses the ledger, owner still reads it', () =>
    scenario(async () => {
      const v = await addVendor();
      await q('DELETE FROM group_members WHERE id=$1', [env.g.memberIds[4]]);
      const r = await join(await invite(0, v), 4);
      await as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          randomUUID(),
          v,
          'advance',
          JSON.stringify({ amount: '100', occurredOn: today }),
        ]),
      );
      await as(0, () => q('SELECT waves_company_vendor_remove($1)', [v]));
      const vendorSees = await as(4, () =>
        q('SELECT id FROM company_vendor_entries WHERE vendor_id=$1', [v]),
      );
      expect(vendorSees.rows).toHaveLength(0);
      const ownerSees = await as(0, () =>
        q('SELECT id FROM company_vendor_entries WHERE vendor_id=$1', [v]),
      );
      expect(ownerSees.rows.length).toBeGreaterThan(0);
      expect(r.ok).toBe(true);
    }));

  it('C1264 owner removes a client with bills: the bills stay', () =>
    scenario(async () => {
      const client = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_client_set($1,$2,$3)', [
          env.g.groupId,
          client,
          JSON.stringify({ name: 'Lakshmi Traders' }),
        ]),
      );
      const doc = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_doc_save($1,$2,$3)', [
          env.g.groupId,
          doc,
          JSON.stringify({
            docType: 'bill',
            customerName: 'Lakshmi Traders',
            docDate: today,
            clientId: client,
            items: [{ description: 'Wiring', qtyMilli: '1000', rateMinor: '1000000' }],
          }),
        ]),
      );
      await as(0, () => q('SELECT waves_company_client_remove($1)', [client]));
      const seen = await as(0, () =>
        q('SELECT id,deleted_at FROM company_documents WHERE id=$1', [doc]),
      );
      expect(seen.rows).toHaveLength(1);
      expect(seen.rows[0].deleted_at).toBeNull();
    }));

  it('C1265 file delete frees the quota at once; bytes are queued for the storage sweep', () =>
    scenario(async () => {
      const id = randomUUID();
      const key = `cf/${env.g.groupId}/${id}`;
      await q(
        "SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,5000,'application/pdf')",
        [env.g.profileIds[1], env.g.groupId, key],
      );
      await q(
        "SELECT waves_storage_record($1,$2,'company-entry-images',$3,5000,'application/pdf')",
        [env.g.profileIds[1], env.g.groupId, key],
      );
      await as(1, () =>
        q("SELECT waves_company_file_create($1,$2,NULL,'file','plan.pdf','everyone')", [
          env.g.groupId,
          id,
        ]),
      );
      const used = async () =>
        (
          await row(
            'SELECT coalesce(sum(bytes),0)::int n FROM storage_objects WHERE company_group_id=$1',
            [env.g.groupId],
          )
        ).n;
      expect(await used()).toBe(5000);
      await as(1, () => q('SELECT waves_company_file_delete($1)', [id]));
      expect(await used()).toBe(0);
      expect((await q('SELECT 1 FROM storage_orphans WHERE path=$1', [key])).rowCount).toBe(1);
    }));

  it('C1266 a manager cannot delete a folder holding the owner’s files', () =>
    scenario(async () => {
      const f = randomUUID();
      await as(1, () =>
        q("SELECT waves_company_file_folder_set($1,$2,'Plans','everyone')", [env.g.groupId, f]),
      );
      await as(0, () =>
        q(
          "SELECT waves_company_file_create($1,$2,$3,'link','owner doc','everyone','https://example.com')",
          [env.g.groupId, randomUUID(), f],
        ),
      );
      expect(await tryAs(1, () => q('SELECT waves_company_file_folder_delete($1)', [f]))).toMatch(
        /NOT_ALLOWED/,
      );
    }));

  it('C1267 reimbursed rows are frozen against edit, void', () =>
    scenario(async () => {
      const e = await ent(3, 3, 'expense', '100');
      const v = (await row('SELECT version FROM company_entries WHERE id=$1', [e])).version;
      await as(0, () =>
        q('SELECT waves_company_reimburse($1,$2,$3,$4,$5,$6,$7,$8,$9)', [
          env.g.groupId,
          randomUUID(),
          env.g.memberIds[3],
          JSON.stringify([{ entryId: e, expectedVersion: v }]),
          '[]',
          today,
          today,
          '100',
          null,
        ]),
      );
      expect(
        (await row('SELECT reimbursement_id FROM company_entries WHERE id=$1', [e]))
          .reimbursement_id,
      ).not.toBeNull();
      expect(
        await tryAs(0, () => q('SELECT waves_company_entry_update($1,\'{"amount":"5"}\')', [e])),
      ).toMatch(/ENTRY_REIMBURSED/);
      expect(await tryAs(0, () => q("SELECT waves_company_entry_void($1,'x')", [e]))).toMatch(
        /ENTRY_REIMBURSED/,
      );
    }));

  it('C1268 a paid bill cannot be removed (HAS_PAYMENTS)', () =>
    scenario(async () => {
      let doc2 = '';
      const doc = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_doc_save($1,$2,$3)', [
          env.g.groupId,
          doc,
          JSON.stringify({
            docType: 'estimate',
            customerName: 'X',
            docDate: today,
            items: [{ description: 'W', qtyMilli: '1000', rateMinor: '1000000' }],
          }),
        ]),
      );
      await as(0, () => q("SELECT waves_company_doc_status($1,'sent')", [doc]));
      const bill = randomUUID();
      await as(0, () => q('SELECT waves_company_doc_convert($1,$2)', [doc, bill]));
      await as(0, () =>
        q('SELECT waves_company_doc_payment($1,$2,$3,$4)', [bill, randomUUID(), '1000', today]),
      );
      doc2 = bill;
      expect(await tryAs(0, () => q('SELECT waves_company_doc_void($1)', [doc2]))).toMatch(
        /HAS_PAYMENTS/,
      );
    }));

  it('C1269 receipt numbers are kept and never reused after a void', () =>
    scenario(async () => {
      const v = await addVendor();
      const pay = async () => {
        const id = randomUUID();
        await as(0, () =>
          q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
            env.g.groupId,
            id,
            v,
            'payment',
            JSON.stringify({ amount: '100', occurredOn: today }),
          ]),
        );
        return id;
      };
      const bill = randomUUID();
      await as(0, () =>
        q('SELECT waves_company_vendor_entry_create($1,$2,$3,$4,$5)', [
          env.g.groupId,
          bill,
          v,
          'bill',
          JSON.stringify({ amount: '100000', occurredOn: today }),
        ]),
      );
      await as(0, () =>
        q("SELECT waves_company_vendor_entry_review($1,'approved',NULL,1)", [bill]),
      );
      const a = await pay();
      const b = await pay();
      const no = async (id: string) =>
        (await row('SELECT receipt_no FROM company_vendor_entries WHERE id=$1', [id])).receipt_no;
      expect([await no(a), await no(b)]).toEqual([1, 2]);
      await as(0, () => q("SELECT waves_company_vendor_entry_void($1,'wrong')", [b]));
      const c = await pay();
      expect(await no(b)).toBe(2);
      expect(await no(c)).toBe(3);
    }));

  it('C1270 assistant writes are listed in agent writes', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_agent_settings_set($1,true,false)', [env.g.groupId]),
      );
      await as(0, () =>
        q('SELECT waves_company_agent_link($1,$2)', [env.g.groupId, 'assistant-one']),
      );
      await q('SAVEPOINT a1');
      await q("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({
          sub: env.g.profileIds[0],
          role: 'authenticated',
          client_id: 'assistant-one',
        }),
      ]);
      await q('SET LOCAL ROLE authenticated');
      await q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        randomUUID(),
        env.g.memberIds[3],
        'expense',
        JSON.stringify({ amount: '12500', occurredOn: today }),
      ]);
      await q('RESET ROLE');
      await q('RELEASE SAVEPOINT a1');
      const w = await as(0, () =>
        q('SELECT * FROM waves_company_agent_writes($1,10)', [env.g.groupId]),
      );
      expect(w.rows.length).toBeGreaterThan(0);
      expect(w.rows[0]).toMatchObject({ client_id: 'assistant-one', amount_minor: '12500' });
    }));

  it('C1271 Waves admin actions on a company go to an append-only log', () =>
    scenario(async () => {
      await q("SELECT waves_admin_company_block($1,'complaint','test')", [env.g.groupId]);
      const log = await row('SELECT id FROM company_moderation_log WHERE group_id=$1', [
        env.g.groupId,
      ]);
      expect(log).toBeTruthy();
      await expect(
        q("UPDATE company_moderation_log SET reason='x' WHERE id=$1", [log.id]),
      ).rejects.toThrow();
    }));
});

describe('slots', () => {
  it('C1275 first owned company is free', () =>
    scenario(async () => {
      await q('DELETE FROM groups WHERE id=$1', [env.g.groupId]);
      await createAs(5);
      expect(
        (
          await row("SELECT count(*)::int n FROM groups WHERE created_by=$1 AND type='company'", [
            env.g.profileIds[5],
          ])
        ).n,
      ).toBe(1);
    }));

  it('C1276 a second owned company needs the monthly slot subscription', () =>
    scenario(async () => {
      await createAs(5);
      await expect(createAs(5)).rejects.toThrow(/COMPANY_SLOT_REQUIRED/);
    }));

  it('C1277 a slot purchase lets the second company be created and binds to it', () =>
    scenario(async () => {
      await createAs(5);
      const txn = `GPA.${randomUUID()}`;
      expect(await slotApply(txn, true, new Date(), env.g.profileIds[5]!)).toBe('applied');
      const second = await createAs(5);
      expect(
        (await row('SELECT group_id FROM company_slots WHERE store_txn_id=$1', [txn])).group_id,
      ).toBe(second);
    }));

  it('C1278 a lapsed slot makes only that company read-only; data stays; the free company is untouched', () =>
    scenario(async () => {
      const first = await createAs(5);
      await q(
        "INSERT INTO group_members(group_id,profile_id,role) VALUES($1,$2,'admin') ON CONFLICT DO NOTHING",
        [first, env.g.profileIds[5]],
      ).catch(() => undefined);
      const txn = `GPA.${randomUUID()}`;
      const t0 = Date.now();
      await slotApply(txn, true, new Date(t0), env.g.profileIds[5]!);
      const second = await createAs(5);
      await q(
        "INSERT INTO group_members(group_id,profile_id,role) VALUES($1,$2,'admin') ON CONFLICT DO NOTHING",
        [second, env.g.profileIds[5]],
      ).catch(() => undefined);
      await slotApply(txn, false, new Date(t0 + 1000), env.g.profileIds[5]!);
      const lapsed = async (id: string) =>
        (await row('SELECT slot_lapsed_at IS NOT NULL l FROM groups WHERE id=$1', [id])).l;
      expect(await lapsed(second)).toBe(true);
      expect(await lapsed(first)).toBe(false);
      expect((await row('SELECT waves_company_is_blocked($1) b', [second])).b).toBe(true);
      expect((await row('SELECT waves_company_is_blocked($1) b', [first])).b).toBe(false);
      expect(
        (
          await row('SELECT count(*)::int n FROM groups WHERE id=$1 AND deleted_at IS NULL', [
            second,
          ])
        ).n,
      ).toBe(1);
    }));

  it('C1279 a renewal with a new transaction makes the company writable again', () =>
    scenario(async () => {
      await createAs(5);
      const txn = `GPA.${randomUUID()}`;
      const t0 = Date.now();
      await slotApply(txn, true, new Date(t0), env.g.profileIds[5]!);
      const second = await createAs(5);
      await slotApply(txn, false, new Date(t0 + 1000), env.g.profileIds[5]!);
      await slotApply(`GPA.${randomUUID()}`, true, new Date(t0 + 2000), env.g.profileIds[5]!);
      const ok = (await as(5, () => q('SELECT waves_company_slot_renew($1) r', [second]))).rows[0]
        .r;
      expect(ok).toBe(true);
      expect((await row('SELECT waves_company_is_blocked($1) b', [second])).b).toBe(false);
    }));

  it('C1280 deleting the paid company frees the slot for another company', () =>
    scenario(async () => {
      await createAs(5);
      const txn = `GPA.${randomUUID()}`;
      await slotApply(txn, true, new Date(), env.g.profileIds[5]!);
      const second = await createAs(5);
      await expect(createAs(5)).rejects.toThrow(/COMPANY_SLOT_REQUIRED/);
      await as(5, () => q('SELECT waves_delete_group($1)', [second]));
      await createAs(5);
    }));

  it('C1281 an employee in 5 companies is never charged: employee roles are not counted', () =>
    scenario(async () => {
      for (let i = 0; i < 5; i++) {
        const gid = randomUUID();
        await q(
          "INSERT INTO groups(id,name,type,default_currency,created_by) VALUES($1,'Other','company','INR',$2)",
          [gid, env.g.profileIds[0]],
        );
        await q("INSERT INTO group_members(group_id,profile_id,role) VALUES($1,$2,'member')", [
          gid,
          env.g.profileIds[6],
        ]);
      }
      expect((await as(6, () => q('SELECT waves_company_slot_status() s'))).rows[0].s).toEqual({
        needs_slot: false,
        has_free_slot: false,
      });
      await createAs(6);
    }));

  it('C1288 a refund (slot event active=false) lapses the company the same way', () =>
    scenario(async () => {
      await createAs(5);
      const txn = `GPA.${randomUUID()}`;
      const t0 = Date.now();
      await slotApply(txn, true, new Date(t0), env.g.profileIds[5]!);
      const second = await createAs(5);
      expect(await slotApply(txn, false, new Date(t0 + 500), env.g.profileIds[5]!)).toBe('applied');
      expect((await row('SELECT waves_company_is_blocked($1) b', [second])).b).toBe(true);
    }));
});

describe('storage', () => {
  let entryId = '';
  const reserve = async (bytes: number, gid = env.g.groupId) => {
    if (!entryId) entryId = await ent(0, 0, 'expense', '1');
    return q("SELECT waves_storage_reserve($1,$2,'company-entry-images',$3,$4,'image/jpeg')", [
      env.g.profileIds[0],
      gid,
      `${entryId}/${randomUUID()}/${randomUUID()}.jpg`,
      bytes,
    ]);
  };
  it('C1282 at the free quota uploads are refused but entries still save', () =>
    scenario(async () => {
      await q("UPDATE app_config SET value=150 WHERE key='company_free_storage_bytes'");
      entryId = '';
      await reserve(100);
      await q('SAVEPOINT cap');
      await expect(reserve(100)).rejects.toThrow(/STORAGE_CAP/);
      await q('ROLLBACK TO SAVEPOINT cap');
      await ent(3, 3);
    }));
  it('C1283 a 1 GB pack makes the quota free + 1 GB', () =>
    scenario(async () => {
      expect(
        await packApply({
          group_id: env.g.groupId,
          store_txn_id: `GPA.${randomUUID()}`,
          pack_bytes: GB,
        }),
      ).toBe('applied');
      expect(await quota()).toBe(FREE + GB);
    }));
  it('C1284 when the pack ends the quota reverts, files stay, new uploads blocked', () =>
    scenario(async () => {
      const txn = `GPA.${randomUUID()}`;
      const t0 = Date.now();
      await packApply({ group_id: env.g.groupId, store_txn_id: txn, pack_bytes: GB }, new Date(t0));
      await q("UPDATE app_config SET value=150 WHERE key='company_free_storage_bytes'");
      entryId = '';
      await ent(0, 0, 'expense', '1').then((id) => (entryId = id));
      await q(
        `INSERT INTO storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
         VALUES('company-entry-images',$1,$2,$3,$3,500,'image/jpeg',false,false)`,
        [`${entryId}/${randomUUID()}/${randomUUID()}.jpg`, env.g.profileIds[0], env.g.groupId],
      );
      await packApply({ group_id: null, store_txn_id: txn, pack_bytes: 0 }, new Date(t0 + 10));
      expect(await quota()).toBe(150);
      expect(
        (
          await row('SELECT count(*)::int n FROM storage_objects WHERE company_group_id=$1', [
            env.g.groupId,
          ])
        ).n,
      ).toBe(1);
      await expect(reserve(10)).rejects.toThrow(/STORAGE_CAP/);
    }));
  it('C1285 one storage subscription pays for one company only', () =>
    scenario(async () => {
      const other = await secondCompany();
      const txn = `GPA.${randomUUID()}`;
      const t0 = Date.now();
      await packApply({ group_id: env.g.groupId, store_txn_id: txn, pack_bytes: GB }, new Date(t0));
      await packApply({ group_id: other, store_txn_id: txn, pack_bytes: GB }, new Date(t0 + 100));
      expect(await quota(env.g.groupId)).toBe(FREE + GB);
      expect(await quota(other)).toBe(FREE);
    }));
  it('C1286 rollout backfill: a company above the default keeps what it uses plus 10%', () =>
    scenario(async () => {
      const sql = readFileSync(
        pathJoin(
          __dirname,
          '../prisma/migrations/20261117090000_company_storage_quota/migration.sql',
        ),
        'utf8',
      );
      const stmt = /UPDATE public\.company_plans cp SET[\s\S]*?WHERE cp\.group_id=u\.g;/.exec(
        sql,
      )![0];
      await q("UPDATE app_config SET value=150 WHERE key='company_free_storage_bytes'");
      await ent(0, 0, 'expense', '1').then((id) => (entryId = id));
      await q('INSERT INTO company_plans(group_id) VALUES($1) ON CONFLICT DO NOTHING', [
        env.g.groupId,
      ]);
      await q(
        `INSERT INTO storage_objects(logical_bucket,path,owner_profile_id,group_id,company_group_id,bytes,content_type,counted,pending)
         VALUES('company-entry-images',$1,$2,$3,$3,1000,'image/jpeg',false,false)`,
        [`${entryId}/${randomUUID()}/${randomUUID()}.jpg`, env.g.profileIds[0], env.g.groupId],
      );
      await q(stmt);
      expect(await quota()).toBe(1100);
    }));
  it('C1287 Waves admin raises a quota; null returns it to the default', () =>
    scenario(async () => {
      await q('SELECT waves_admin_company_storage_set($1,5000)', [env.g.groupId]);
      expect(await quota()).toBe(5000);
      await q('SELECT waves_admin_company_storage_set($1,NULL)', [env.g.groupId]);
      expect(await quota()).toBe(FREE);
    }));
  it('C1292 assistant access for a free company: no plan gate, the owner can switch it on', () =>
    scenario(async () => {
      await as(0, () =>
        q('SELECT waves_company_agent_settings_set($1,true,true)', [env.g.groupId]),
      );
      expect(
        (await row('SELECT company_agents_enabled e FROM groups WHERE id=$1', [env.g.groupId])).e,
      ).toBe(true);
    }));
});

describe('scale (DB half)', () => {
  const people = async (n: number) => {
    await q(
      `INSERT INTO group_members(id,group_id,ghost_name,role,joined_via,manager_id)
       SELECT gen_random_uuid(),$1,'W'||g,'member','ghost',NULL FROM generate_series(1,$2) g`,
      [env.g.groupId, n],
    );
    return (
      await q(
        "SELECT id FROM group_members WHERE group_id=$1 AND ghost_name LIKE 'W%' ORDER BY ghost_name",
        [env.g.groupId],
      )
    ).rows.map((r) => r.id as string);
  };
  const lines = (ids: string[]) =>
    ids.map((m) => ({
      paymentEntryId: randomUUID(),
      memberId: m,
      calcMode: 'typed',
      fixedMinor: '60000',
      claimIds: [],
      expectedGrossMinor: '60000',
      expectedRecoveryMinor: '0',
      expectedNetMinor: '60000',
    }));
  const wage = (ls: unknown[]) =>
    as(0, () =>
      q('SELECT waves_company_wage_pay($1,$2,$3,$4,$5,$6)', [
        env.g.groupId,
        randomUUID(),
        day(-14),
        day(-1),
        day(-1),
        JSON.stringify(ls),
      ]),
    );

  it('C1208 500 employees: wage run in batches of 100, each under 5 s', () =>
    scenario(async () => {
      const ids = await people(500);
      for (let b = 0; b < 5; b++)
        expect(await ms(() => wage(lines(ids.slice(b * 100, b * 100 + 100))))).toBeLessThan(5000);
      expect(
        (
          await row(
            "SELECT count(*)::int n FROM company_entries WHERE entry_kind='wage_payment' AND group_id=$1",
            [env.g.groupId],
          )
        ).n,
      ).toBe(500);
    }));

  it('C1222 notify trigger cost on a 100-line wage run: run still under 5 s', () =>
    scenario(async () => {
      const ids = await people(100);
      expect(await ms(() => wage(lines(ids)))).toBeLessThan(5000);
    }));

  it(
    'C1218 project report with 50 sites and 10,000 entries under 1 s',
    () =>
      scenario(async () => {
        const projects: string[] = [];
        for (let i = 0; i < 50; i++) {
          const id = randomUUID();
          projects.push(id);
          await as(0, () =>
            q('SELECT waves_company_project_set($1,$2,$3)', [
              env.g.groupId,
              id,
              JSON.stringify({ name: `Site ${i}`, budgetMinor: '100000', archived: false }),
            ]),
          );
        }
        await q(
          `INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,created_by,updated_by,project_id)
         SELECT gen_random_uuid(),$1,$2,'expense',100,'INR','typed',$3,$4,$4,($5::uuid[])[1+(g%50)] FROM generate_series(1,10000) g`,
          [env.g.groupId, env.g.memberIds[3], today, env.g.memberIds[0], projects],
        );
        const ms1 = await ms(() =>
          as(0, () =>
            q('SELECT waves_company_project_report($1,$2,$3)', [env.g.groupId, day(-30), day(0)]),
          ),
        );
        expect(ms1).toBeLessThan(1000);
      }),
    120_000,
  ); // the 10,000-row seed insert runs every row trigger: ~15 s locally, 26-30 s on a CI runner

  it('C1219 pool balance with 2,000 entries for one manager under 300 ms', () =>
    scenario(async () => {
      await q(
        `INSERT INTO company_entries(id,group_id,member_id,entry_kind,amount,currency,calc_mode,occurred_on,created_by,updated_by,funding_manager_id)
         SELECT gen_random_uuid(),$1,$2,'expense',100,'INR','typed',$3,$4,$4,$5 FROM generate_series(1,2000)`,
        [env.g.groupId, env.g.memberIds[2], today, env.g.memberIds[0], env.g.memberIds[1]],
      );
      const ms1 = await ms(() =>
        as(0, () =>
          q('SELECT waves_company_pool_balance($1,$2)', [env.g.groupId, env.g.memberIds[1]]),
        ),
      );
      expect(ms1).toBeLessThan(300);
    }));

  it('C1223 policy rules at the 500 limit: saves, 501 refused, evaluate-side data stays readable', () =>
    scenario(async () => {
      const rules = (n: number) =>
        Array.from({ length: n }, (_, i) => ({
          id: `r${i}`,
          type: 'period_limit',
          target: 'fuel',
          period: 'month',
          limitMinor: String(100000 + i),
          effect: 'warn',
        }));
      const save = (n: number, rev: number) =>
        as(0, () =>
          q('SELECT waves_company_policies_set($1,$2,$3)', [
            env.g.groupId,
            JSON.stringify({ version: 1, rules: rules(n) }),
            rev,
          ]),
        );
      const rev = (
        await row('SELECT company_policy_revision r FROM groups WHERE id=$1', [env.g.groupId])
      ).r;
      expect(await ms(() => save(500, rev))).toBeLessThan(2000);
      const rev2 = (
        await row('SELECT company_policy_revision r FROM groups WHERE id=$1', [env.g.groupId])
      ).r;
      await expect(save(501, rev2)).rejects.toThrow(/INVALID_POLICIES/);
    }));
});
