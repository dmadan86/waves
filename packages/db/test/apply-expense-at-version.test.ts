/**
 * `waves_apply_expense_at_version`: an edit that asked not to replace anybody's
 * work is refused when another edit landed first, including one that lands while
 * it is being written. `waves_apply_expense` keeps the app's rule: later wins.
 *
 * The concurrent cases need two connections and real commits, so this suite
 * leaves its own (randomly named) group behind, like the other ledger suites.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { buildApplyExpenseArgs } from '@waves/core';

import { connect, seedGroup } from './helpers.js';

const STRICT = 'waves_apply_expense_at_version';
const APP = 'waves_apply_expense';

interface Applied {
  expenseId: string;
  versionId: string;
  versionNo: number;
  replayed: boolean;
  superseded?: boolean;
}

let client: Client;
let other: Client;
let groupId: string;
let author: string;
let expenseId: string;

/** The arguments expense-write sends, for an edit of the one expense here. */
const args = (base: number | null, amount: bigint, mutationId: string = randomUUID()) =>
  buildApplyExpenseArgs({
    groupId,
    expenseId,
    authorMemberId: author,
    description: 'Dinner',
    expenseDate: '2026-03-01',
    currency: 'INR',
    amount,
    splitParams: { kind: 'equal' },
    payers: [[author, amount]],
    shares: [[author, amount]],
    clientMutationId: mutationId,
    baseVersionNo: base,
  });

/** Called by name, the way PostgREST does. */
async function apply(on: Client, fn: string, sent: ReturnType<typeof args>): Promise<Applied> {
  const entries = Object.entries(sent);
  const { rows } = await on.query(
    `SELECT ${fn}(${entries.map(([name], i) => `${name} => $${i + 1}`).join(', ')}) AS out`,
    entries.map(([, v]) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : v)),
  );
  return rows[0].out as Applied;
}

/** The outcome as a value, so a refusal that arrives early is not "unhandled". */
const settle = (write: Promise<Applied>) =>
  write.then(
    (ok) => ({ ok, error: null }),
    (error: Error) => ({ ok: null, error: error.message }),
  );

async function waitUntilBlocked(blocked: Client, watcher: Client) {
  const pid = (blocked as unknown as { processID: number }).processID;
  for (let i = 0; i < 200; i += 1) {
    const { rows } = await watcher.query(`SELECT cardinality(pg_blocking_pids($1)) AS n`, [pid]);
    if (rows[0].n > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error('the second write never waited for the first');
}

async function amounts(): Promise<string[]> {
  const { rows } = await client.query(
    `SELECT amount FROM expense_versions WHERE expense_id = $1 ORDER BY version_no`,
    [expenseId],
  );
  return rows.map((r) => String(r.amount));
}

beforeAll(async () => {
  client = await connect();
  other = await connect();
  const group = await seedGroup(client, { memberCount: 1 });
  groupId = group.groupId;
  author = group.memberIds[0]!;
});
afterAll(async () => {
  await client?.end();
  await other?.end();
});
beforeEach(async () => {
  expenseId = randomUUID();
  await apply(client, APP, args(null, 100n));
});

describe('an edit that must not replace anybody', () => {
  it('goes through from the current version', async () => {
    expect(await apply(client, STRICT, args(1, 200n))).toMatchObject({
      versionNo: 2,
      replayed: false,
    });
    expect(await amounts()).toEqual(['100', '200']);
  });

  it.each([1, 3, null])('is refused from %s when 2 is current, and leaves no trace', async (n) => {
    await apply(client, APP, args(1, 200n));
    const history = async () =>
      (
        await client.query(`SELECT count(*)::int AS n FROM activity_log WHERE group_id = $1`, [
          groupId,
        ])
      ).rows[0].n;
    const before = await history();
    await expect(apply(client, STRICT, args(n, 300n))).rejects.toThrow(/^STALE_REVISION: /);
    expect(await amounts()).toEqual(['100', '200']);
    expect(await history()).toBe(before);
  });

  it('does not create an expense that is not there', async () => {
    const real = expenseId;
    expenseId = randomUUID();
    await expect(apply(client, STRICT, args(1, 300n))).rejects.toThrow(/^STALE_REVISION: /);
    expect(await amounts()).toEqual([]);
    expenseId = real;
  });

  it('answers a retry as a replay, even after somebody else edited', async () => {
    const sent = args(1, 200n);
    const first = await apply(client, STRICT, sent);
    await apply(client, APP, args(2, 300n));
    expect(await apply(client, STRICT, sent)).toMatchObject({
      versionId: first.versionId,
      versionNo: 2,
      replayed: true,
    });
    expect(await amounts()).toEqual(['100', '200', '300']);
  });
});

describe('at the same moment', () => {
  it('is refused when an app edit that was still being written commits', async () => {
    await other.query('BEGIN');
    await apply(other, APP, args(1, 200n));
    const strict = settle(apply(client, STRICT, args(1, 300n)));
    await waitUntilBlocked(client, other);
    await other.query('COMMIT');
    expect((await strict).error).toMatch(/^STALE_REVISION: /);
    expect(await amounts()).toEqual(['100', '200']);
  });

  it('goes through when that app edit is rolled back instead', async () => {
    await other.query('BEGIN');
    await apply(other, APP, args(1, 200n));
    const strict = settle(apply(client, STRICT, args(1, 300n)));
    await waitUntilBlocked(client, other);
    await other.query('ROLLBACK');
    expect((await strict).ok).toMatchObject({ versionNo: 2 });
    expect(await amounts()).toEqual(['100', '300']);
  });

  it('answers the same edit sent twice at once as a replay', async () => {
    const sent = args(1, 200n);
    await other.query('BEGIN');
    const first = await apply(other, STRICT, sent);
    const second = settle(apply(client, STRICT, sent));
    await waitUntilBlocked(client, other);
    await other.query('COMMIT');
    expect((await second).ok).toMatchObject({ versionId: first.versionId, replayed: true });
    expect(await amounts()).toEqual(['100', '200']);
  });

  it('never deadlocks against app edits, and never writes on top of one', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, () => connect()));
    try {
      for (let round = 0; round < 15; round += 1) {
        const base = (await amounts()).length;
        const results = await Promise.all(
          people.map((p, i) => settle(apply(p, i % 2 ? STRICT : APP, args(base, BigInt(i + 1))))),
        );
        results.forEach(({ ok, error }, i) => {
          expect(error ?? '').not.toMatch(/deadlock/i);
          if (i % 2 && ok) expect(ok.versionNo).toBe(base + 1);
          if (i % 2 && error) expect(error).toMatch(/^STALE_REVISION: /);
        });
      }
    } finally {
      await Promise.all(people.map((p) => p.end()));
    }
  });
});

it('leaves the app rule alone: a stale app edit still wins', async () => {
  await apply(client, APP, args(1, 200n));
  expect(await apply(client, APP, args(1, 300n))).toMatchObject({ versionNo: 3, superseded: true });
});

describe('the function itself', () => {
  it('takes exactly the arguments expense-write sends', async () => {
    // PostgREST matches by name: a new argument in the builder that is missing
    // here would read as "no such function" and drop the check without a sound.
    const { rows } = await client.query(`SELECT proargnames FROM pg_proc WHERE proname = $1`, [
      STRICT,
    ]);
    expect(rows).toHaveLength(1);
    expect([...rows[0].proargnames].sort()).toEqual(Object.keys(args(1, 1n)).sort());
  });

  it('is for the service role only, with a fixed search path', async () => {
    const { rows } = await client.query(
      `SELECT has_function_privilege('anon', oid, 'EXECUTE') AS anon,
              has_function_privilege('authenticated', oid, 'EXECUTE') AS authed,
              has_function_privilege('service_role', oid, 'EXECUTE') AS service,
              EXISTS (SELECT 1 FROM aclexplode(proacl) a WHERE a.grantee = 0) AS everyone,
              proconfig
         FROM pg_proc WHERE proname = $1`,
      [STRICT],
    );
    expect(rows).toEqual([
      {
        anon: false,
        authed: false,
        service: true,
        everyone: false,
        proconfig: ['search_path=public, pg_temp'],
      },
    ]);
  });
});
