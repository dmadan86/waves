// Shared harness for the company-uc-*.test.ts verification suites (docs/qa/company-usecases-2026-12.md).
// Same pattern as company-qa-flows.test.ts: one transaction per scenario, rolled back; `as(i, fn)` runs
// fn as profile i under the `authenticated` role (RLS + auth.uid() live).
import { randomUUID } from 'node:crypto';
import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { connect, seedGroup } from './helpers';

// 0 owner, 1 manager, 2 employee on manager 1's team, 3 employee (no manager), 4 employee,
// 5 and 6: profiles that are not members (use addMember).
export const ROLES = ['admin', 'manager', 'member', 'member', 'member'];

export function ucEnv() {
  const env = {} as { db: Client; g: Awaited<ReturnType<typeof seedGroup>> };
  const q = (sql: string, p: unknown[] = []) => env.db.query(sql, p);
  const row = async (sql: string, p: unknown[] = []) => (await q(sql, p)).rows[0];

  async function as<T>(i: number, run: () => Promise<T>): Promise<T> {
    await q('SAVEPOINT actor');
    try {
      await q("SELECT set_config('request.jwt.claims',$1,true)", [
        JSON.stringify({ sub: env.g.profileIds[i], role: 'authenticated' }),
      ]);
      await q('SET LOCAL ROLE authenticated');
      const out = await run();
      await q('RESET ROLE');
      await q('RELEASE SAVEPOINT actor');
      return out;
    } catch (e) {
      await q('ROLLBACK TO SAVEPOINT actor');
      await q('RESET ROLE');
      throw e;
    }
  }
  /** Run fn as profile i; resolve to 'ok' or the error message (never throws). */
  const tryAs = (i: number, run: () => Promise<unknown>) =>
    as(i, run).then(
      () => 'ok',
      (e: Error) => e.message,
    );
  async function scenario(fn: () => Promise<void>) {
    await q('BEGIN');
    try {
      await fn();
    } finally {
      await q('ROLLBACK');
    }
  }
  async function setup(opts: { currency?: string; country?: string } = {}) {
    env.g = await seedGroup(env.db, { memberCount: 7 });
    await q('DELETE FROM groups WHERE id=$1', [env.g.groupId]);
    env.g.groupId = randomUUID();
    await q(
      "INSERT INTO groups(id,name,type,default_currency,country_code,created_by) VALUES($1,'Acme Works','company',$2,$3,$4)",
      [env.g.groupId, opts.currency ?? 'INR', opts.country ?? 'IN', env.g.profileIds[0]],
    );
    for (let i = 0; i < 5; i++)
      await q(
        'INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)',
        [
          env.g.memberIds[i],
          env.g.groupId,
          env.g.profileIds[i],
          ROLES[i],
          i === 2 ? env.g.memberIds[1]! : null,
        ],
      );
  }
  /** Add profile i (5 or 6) as a member with a role and optional manager member id. */
  const addMember = async (i: number, role: string, managerId: string | null = null) =>
    q('INSERT INTO group_members(id,group_id,profile_id,role,manager_id) VALUES($1,$2,$3,$4,$5)', [
      env.g.memberIds[i],
      env.g.groupId,
      env.g.profileIds[i],
      role,
      managerId,
    ]);
  const invite = async (actor = 0, vendorId: string | null = null) => {
    if (vendorId) {
      await as(actor, () => q('SELECT waves_company_vendor_invite($1)', [vendorId]));
      return (
        await q('SELECT id FROM invites WHERE company_vendor_id=$1 AND revoked_at IS NULL', [
          vendorId,
        ])
      ).rows[0].id as string;
    }
    const id = randomUUID();
    await as(actor, () =>
      q(
        "INSERT INTO invites(id,group_id,token_hash,expires_at) VALUES($1,$2,$3,now()+interval '7 days')",
        [id, env.g.groupId, randomUUID()],
      ),
    );
    return id;
  };
  const backdate = (member: string) =>
    q(
      "UPDATE group_members SET left_at=left_at-interval '1 hour', removed_at=removed_at-interval '1 hour' WHERE id=$1",
      [member],
    );
  const join = async (inviteId: string, i: number) =>
    (await q('SELECT waves_join_via_invite($1,$2) AS r', [inviteId, env.g.profileIds[i]])).rows[0]
      .r;
  const entry = (actor: number, member: string, kind: string, data: object, id = randomUUID()) =>
    as(actor, () =>
      q('SELECT waves_company_entry_create($1,$2,$3,$4,$5)', [
        env.g.groupId,
        id,
        member,
        kind,
        JSON.stringify(data),
      ]),
    ).then(() => id);
  const approvalsOn = () =>
    as(0, () => q('SELECT waves_company_settings_set($1,NULL,true)', [env.g.groupId]));
  const addVendor = async (name = 'Ravi Steel', actor = 0) => {
    const vendor = randomUUID();
    await as(actor, () =>
      q('SELECT waves_company_vendor_set($1,$2,$3)', [
        env.g.groupId,
        vendor,
        JSON.stringify({ name }),
      ]),
    );
    return vendor;
  };

  beforeAll(async () => {
    env.db = await connect();
  });
  beforeEach(() => setup());
  afterAll(async () => {
    if (env.db) await env.db.end();
  });
  return {
    env,
    q,
    row,
    as,
    tryAs,
    scenario,
    setup,
    addMember,
    invite,
    backdate,
    join,
    entry,
    approvalsOn,
    addVendor,
  };
}
