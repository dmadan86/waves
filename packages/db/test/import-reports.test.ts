/**
 * import_reports (20270329090000): failed-import files sent by their owner.
 *
 * The grants are the boundary: no client role can read or write the table or
 * call any of the functions; the service role (the edge function and the admin
 * console) does everything. Plus the two behaviours the edge function relies
 * on: one row per (person, file hash), and a deleted row queues its R2 key.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers.js';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});

const SHA = (c: string) => c.repeat(64);
const CREATE = `SELECT public.waves_import_report_create($1, 'statement', 'stmt.csv', 'text/csv', 120, $2,
  true, 'parse', 'errUnknown', 'unknown layout', '1.2.3', 'android', 'en', 'csv') AS r`;

async function profile(): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'Reporter', 'INR')`,
    [id],
  );
  return id;
}

async function inRollback<T>(run: () => Promise<T>): Promise<T> {
  await client.query('BEGIN');
  try {
    return await run();
  } finally {
    await client.query('ROLLBACK');
  }
}

describe('import_reports', () => {
  it.each(['anon', 'authenticated'])(
    '%s cannot touch the tables or call any function',
    async (role) => {
      const id = randomUUID();
      for (const sql of [
        `SELECT * FROM public.import_reports`,
        `SELECT * FROM public.import_report_orphans`,
        `INSERT INTO public.import_reports (profile_id, source, file_name, mime, size_bytes, sha256, r2_key)
         VALUES ('${id}', 'statement', 'a', 'text/csv', 1, '${SHA('a')}', 'import-reports/x')`,
        `SELECT public.waves_import_report_create('${id}', 'statement', 'a', 'text/csv', 1, '${SHA('a')}',
         false, NULL, NULL, NULL, NULL, NULL, NULL, 'csv')`,
        `SELECT public.waves_import_report_forget('${id}')`,
        `SELECT public.waves_import_reports_expire()`,
        `SELECT public.waves_import_report_orphans(10)`,
        `SELECT public.waves_import_report_orphan_clear('import-reports/x')`,
        `SELECT public.waves_admin_import_reports()`,
        `SELECT public.waves_admin_import_report('${id}')`,
        `SELECT public.waves_admin_import_report_update('${id}', 'fixed', 'x')`,
        `SELECT public.waves_admin_import_report_delete('${id}')`,
      ]) {
        await inRollback(async () => {
          await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
            JSON.stringify({ sub: id, role }),
          ]);
          await client.query(`SET LOCAL ROLE ${role}`);
          await expectDenied(client.query(sql));
        });
      }
    },
  );

  it('every function is SECURITY DEFINER and executable by service_role only', async () => {
    const { rows } = await client.query<{ proname: string; secdef: boolean; acl: string }>(
      `SELECT p.proname, p.prosecdef AS secdef, COALESCE(p.proacl::text, '') AS acl
         FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'
          AND (p.proname LIKE 'waves_import_report%' OR p.proname LIKE 'waves_admin_import_report%')`,
    );
    expect(rows.length).toBeGreaterThanOrEqual(10);
    for (const row of rows) {
      expect(row.secdef, row.proname).toBe(true);
      expect(row.acl, row.proname).not.toMatch(/(^|[{,])anon=/);
      expect(row.acl, row.proname).not.toMatch(/(^|[{,])authenticated=/);
      expect(row.acl, row.proname).not.toMatch(/(^|[{,])=X/);
    }
  });

  it('dedupes by (person, hash), and delete queues the R2 key', async () => {
    await inRollback(async () => {
      const me = await profile();
      const first = (await client.query(CREATE, [me, SHA('b')])).rows[0].r;
      expect(first.duplicate).toBe(false);
      expect(first.r2_key).toBe(`import-reports/${me}/${first.id}.csv`);

      const again = (await client.query(CREATE, [me, SHA('b')])).rows[0].r;
      expect(again).toEqual({ id: first.id, r2_key: null, duplicate: true });

      const someoneElse = await profile();
      const theirs = (await client.query(CREATE, [someoneElse, SHA('b')])).rows[0].r;
      expect(theirs.duplicate).toBe(false);

      const key = (
        await client.query(`SELECT public.waves_admin_import_report_delete($1) AS k`, [first.id])
      ).rows[0].k;
      expect(key).toBe(first.r2_key);
      const queued = await client.query(`SELECT 1 FROM import_report_orphans WHERE r2_key = $1`, [
        key,
      ]);
      expect(queued.rowCount).toBe(1);
    });
  });

  it('expires rows past 30 days and the admin list hides test accounts', async () => {
    await inRollback(async () => {
      const real = await profile();
      const tester = await profile();
      await client.query(`INSERT INTO test_accounts (user_id) VALUES ($1)`, [tester]);
      const a = (await client.query(CREATE, [real, SHA('c')])).rows[0].r;
      await client.query(CREATE, [tester, SHA('d')]);

      const hidden = (await client.query(`SELECT public.waves_admin_import_reports() AS j`)).rows[0]
        .j;
      const ids = hidden.rows.map((r: { id: string }) => r.id);
      expect(ids).toContain(a.id);
      expect(hidden.rows.every((r: { is_test: boolean }) => !r.is_test)).toBe(true);
      const shown = (
        await client.query(`SELECT public.waves_admin_import_reports(NULL, NULL, 30, true) AS j`)
      ).rows[0].j;
      expect(shown.total).toBeGreaterThan(hidden.total);

      await client.query(
        `SELECT public.waves_admin_import_report_update($1, 'fixed', ' parser patched ')`,
        [a.id],
      );
      const detail = (
        await client.query(`SELECT public.waves_admin_import_report($1) AS j`, [a.id])
      ).rows[0].j;
      expect(detail.status).toBe('fixed');
      expect(detail.admin_note).toBe('parser patched');

      await client.query(
        `UPDATE import_reports SET expires_at = now() - interval '1 minute' WHERE id = $1`,
        [a.id],
      );
      const expired = (await client.query(`SELECT public.waves_import_reports_expire() AS n`))
        .rows[0].n;
      expect(expired).toBeGreaterThanOrEqual(1);
      const gone = await client.query(`SELECT 1 FROM import_reports WHERE id = $1`, [a.id]);
      expect(gone.rowCount).toBe(0);
      const queued = await client.query(`SELECT 1 FROM import_report_orphans WHERE r2_key = $1`, [
        a.r2_key,
      ]);
      expect(queued.rowCount).toBe(1);
    });
  });
});
