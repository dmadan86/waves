import { randomInt, randomUUID } from 'node:crypto';

import { Client } from 'pg';
import 'dotenv/config';

import { computeShares, type SplitParams } from '@waves/core';

/**
 * Deliberately NOT DATABASE_URL / DIRECT_URL: those point at whichever project
 * the developer is currently deploying to, and this suite creates, mutates and
 * deletes rows freely. It only ever talks to an explicitly-named test database.
 */
export const CONNECTION_STRING =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:54330/waves';

export async function connect(): Promise<Client> {
  const client = new Client({ connectionString: CONNECTION_STRING });
  await client.connect();
  return client;
}

/** pg returns BIGINT as a string to avoid precision loss — keep it exact. */
export function big(value: unknown): bigint {
  return BigInt(String(value));
}

export interface SeededGroup {
  groupId: string;
  profileIds: string[];
  memberIds: string[];
}

export async function seedGroup(
  client: Client,
  options: { memberCount?: number; ghostCount?: number; name?: string } = {},
): Promise<SeededGroup> {
  const { memberCount = 3, ghostCount = 0, name = 'Goa trip' } = options;

  const profileIds: string[] = [];
  for (let index = 0; index < memberCount; index += 1) {
    const id = randomUUID();
    await client.query(
      `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, $2, 'INR')`,
      [id, `Member ${index + 1}`],
    );
    profileIds.push(id);
  }

  const groupId = randomUUID();
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency, created_by)
     VALUES ($1, $2, 'trip', 'INR', $3)`,
    [groupId, name, profileIds[0] ?? null],
  );

  const memberIds: string[] = [];
  for (const [index, profileId] of profileIds.entries()) {
    const id = randomUUID();
    await client.query(
      `INSERT INTO group_members (id, group_id, profile_id, role, joined_via)
       VALUES ($1, $2, $3, $4, 'creator')`,
      [id, groupId, profileId, index === 0 ? 'admin' : 'member'],
    );
    memberIds.push(id);
  }
  for (let index = 0; index < ghostCount; index += 1) {
    const id = randomUUID();
    await client.query(
      `INSERT INTO group_members (id, group_id, ghost_name, joined_via)
       VALUES ($1, $2, $3, 'ghost')`,
      [id, groupId, `Ghost ${index + 1}`],
    );
    memberIds.push(id);
  }

  return { groupId, profileIds, memberIds };
}

export interface AddExpenseOptions {
  groupId: string;
  /** memberId → amount paid. Must sum to `amount`. */
  payers: Record<string, bigint>;
  participants: string[];
  amount: bigint;
  currency?: string;
  description?: string;
  date?: string;
  category?: string | null;
  /**
   * The scanned bill this expense came out of. Set here rather than afterwards
   * because `expense_versions` is append-only (ADR-004) — an UPDATE is refused
   * by the trigger.
   */
  receiptId?: string | null;
}

/**
 * Writes an expense the way the server will: shares are computed by
 * @waves/core, never taken from the caller.
 */
export async function addEqualSplitExpense(
  client: Client,
  options: AddExpenseOptions,
): Promise<{ expenseId: string; versionId: string; shares: Map<string, bigint> }> {
  const {
    groupId,
    payers,
    participants,
    amount,
    currency = 'INR',
    description = 'Dinner',
    date = '2026-03-01',
    category = null,
    receiptId = null,
  } = options;

  const expenseId = randomUUID();
  const versionId = randomUUID();
  const shares = computeShares({
    amount,
    currency,
    params: { kind: 'equal' },
    participants,
    seed: expenseId,
  });

  await client.query('BEGIN');
  await client.query(`INSERT INTO expenses (id, group_id, created_by) VALUES ($1, $2, $3)`, [
    expenseId,
    groupId,
    participants[0] ?? null,
  ]);
  await client.query(
    `INSERT INTO expense_versions
       (id, expense_id, version_no, author_member_id, description, category, expense_date,
        currency, amount, split_type, split_params, receipt_id)
     VALUES ($1, $2, 1, $3, $4, $5, $6, $7, $8, 'equal', '{"kind":"equal"}'::jsonb, $9)`,
    [
      versionId,
      expenseId,
      participants[0] ?? null,
      description,
      category,
      date,
      currency,
      amount.toString(),
      receiptId,
    ],
  );
  for (const [memberId, paid] of Object.entries(payers)) {
    await client.query(
      `INSERT INTO expense_payers (id, expense_version_id, member_id, amount)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), versionId, memberId, paid.toString()],
    );
  }
  for (const [memberId, owed] of shares) {
    await client.query(
      `INSERT INTO expense_shares (id, expense_version_id, member_id, amount)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), versionId, memberId, owed.toString()],
    );
  }
  await client.query(`UPDATE expenses SET current_version_id = $1 WHERE id = $2`, [
    versionId,
    expenseId,
  ]);
  await client.query('COMMIT');

  return { expenseId, versionId, shares };
}

export interface AddSplitExpenseOptions {
  groupId: string;
  /** The member who typed/imported the expense; defaults to the first participant. */
  authorMemberId?: string;
  /** memberId → amount paid. Must sum to `amount`. */
  payers: Record<string, bigint>;
  /** The members the cost is split across — a subset of the group is fine, and
   *  members left out simply get no share (they did not contribute). */
  participants: string[];
  amount: bigint;
  /** How the split is computed. `participants` must match the keys the params
   *  carry (the amounts of an exact split, the weights of a shares split). */
  params: SplitParams;
  currency?: string;
  description?: string;
  date?: string;
  category?: string | null;
}

/**
 * The general form of {@link addEqualSplitExpense}: an expense with any split
 * kind (equal / exact / shares / …). Shares are computed by @waves/core from the
 * params — never taken from the caller — so the rows written are exactly what
 * the server would write, and members outside `participants` get no share row.
 */
export async function addSplitExpense(
  client: Client,
  options: AddSplitExpenseOptions,
): Promise<{ expenseId: string; versionId: string; shares: Map<string, bigint> }> {
  const {
    groupId,
    authorMemberId,
    payers,
    participants,
    amount,
    params,
    currency = 'INR',
    description = 'Expense',
    date = '2026-03-01',
    category = null,
  } = options;

  const author = authorMemberId ?? participants[0] ?? null;
  const expenseId = randomUUID();
  const versionId = randomUUID();
  const shares = computeShares({ amount, currency, params, participants, seed: expenseId });

  await client.query('BEGIN');
  await client.query(`INSERT INTO expenses (id, group_id, created_by) VALUES ($1, $2, $3)`, [
    expenseId,
    groupId,
    author,
  ]);
  await client.query(
    `INSERT INTO expense_versions
       (id, expense_id, version_no, author_member_id, description, category, expense_date,
        currency, amount, split_type, split_params)
     VALUES ($1, $2, 1, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
    [
      versionId,
      expenseId,
      author,
      description,
      category,
      date,
      currency,
      amount.toString(),
      params.kind,
      // The share rows carry the ground truth the balance triggers read; the
      // stored params only need to name the kind (the seeder does the same).
      JSON.stringify({ kind: params.kind }),
    ],
  );
  for (const [memberId, paid] of Object.entries(payers)) {
    await client.query(
      `INSERT INTO expense_payers (id, expense_version_id, member_id, amount)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), versionId, memberId, paid.toString()],
    );
  }
  for (const [memberId, owed] of shares) {
    await client.query(
      `INSERT INTO expense_shares (id, expense_version_id, member_id, amount)
       VALUES ($1, $2, $3, $4)`,
      [randomUUID(), versionId, memberId, owed.toString()],
    );
  }
  await client.query(`UPDATE expenses SET current_version_id = $1 WHERE id = $2`, [
    versionId,
    expenseId,
  ]);
  await client.query('COMMIT');

  return { expenseId, versionId, shares };
}

export async function readBalances(client: Client, groupId: string): Promise<Map<string, bigint>> {
  const result = await client.query(
    `SELECT member_id, balance FROM group_balances WHERE group_id = $1`,
    [groupId],
  );
  return new Map(result.rows.map((row) => [String(row.member_id), big(row.balance)]));
}

export async function readTruth(client: Client, groupId: string): Promise<Map<string, bigint>> {
  const result = await client.query(
    `SELECT member_id, balance FROM waves_group_balances_truth($1)`,
    [groupId],
  );
  return new Map(result.rows.map((row) => [String(row.member_id), big(row.balance)]));
}

export async function readPairwise(
  client: Client,
  groupId: string,
): Promise<{ from: string; to: string; amount: bigint }[]> {
  const result = await client.query(
    `SELECT from_member_id, to_member_id, amount FROM pairwise_balances
      WHERE group_id = $1 ORDER BY from_member_id, to_member_id`,
    [groupId],
  );
  return result.rows.map((row) => ({
    from: String(row.from_member_id),
    to: String(row.to_member_id),
    amount: big(row.amount),
  }));
}

/**
 * Run a callback as a Supabase-style role with a JWT claim set, inside a
 * transaction that is always rolled back.
 */
export async function asRole<T>(
  client: Client,
  role: 'authenticated' | 'anon' | 'service_role',
  claims: Record<string, unknown>,
  run: () => Promise<T>,
): Promise<T> {
  await client.query('BEGIN');
  try {
    await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify(claims),
    ]);
    await client.query(`SET LOCAL ROLE ${role}`);
    return await run();
  } finally {
    await client.query('ROLLBACK');
  }
}

/**
 * Seed a `storage_objects` row so an attach / replace RPC — which now requires a
 * committed object at the key (20260825240000) — accepts the metadata. In real
 * life `r2-sign`'s put+commit writes this; a test that attaches a made-up path
 * must stand one in first.
 *
 * `storage_objects` is service-role-only (REVOKE ALL from anon/authenticated), and
 * a caller may be inside a `SET ROLE` block, so the insert runs as the DB
 * superuser and the prior role is restored afterwards. `counted` is irrelevant to
 * the committed-object check, so it is always false; `owner_profile_id` only has
 * to be a real profile (the check ignores it), and `group_id` may be null.
 */
export async function seedCommittedObject(
  client: Client,
  options: {
    bucket: string;
    path: string;
    ownerProfileId: string;
    groupId?: string | null;
    pending?: boolean;
    bytes?: number;
    contentType?: string;
  },
): Promise<void> {
  const {
    bucket,
    path,
    ownerProfileId,
    groupId = null,
    pending = false,
    bytes = 1024,
    contentType = 'image/webp',
  } = options;

  const prev = (await client.query(`SELECT current_setting('role') AS role`)).rows[0]
    .role as string;
  await client.query('RESET ROLE');
  try {
    await client.query(
      `INSERT INTO storage_objects
         (logical_bucket, path, owner_profile_id, group_id, bytes, content_type, counted, pending)
       VALUES ($1, $2, $3, $4, $5, $6, false, $7)
       ON CONFLICT (logical_bucket, path) DO UPDATE
         SET pending = excluded.pending, bytes = excluded.bytes`,
      [bucket, path, ownerProfileId, groupId, bytes, contentType, pending],
    );
  } finally {
    if (prev && prev !== 'none') {
      await client.query(`SET ROLE ${prev}`);
    }
  }
}

export async function expectDenied(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('Expected the statement to be denied, but it succeeded');
}

/** A result row with every value as a number (pg returns bigint as a string). */
export function numbers(row: Record<string, unknown>): Record<string, number> {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v)]));
}

/** `after - before`, key by key: what a suite's own rows added to shared totals. */
export function delta(
  before: Record<string, number>,
  after: Record<string, number>,
): Record<string, number> {
  return Object.fromEntries(Object.keys(before).map((k) => [k, (after[k] ?? 0) - before[k]!]));
}

/** Widen (or restore) how far back a non-owner may date a company entry, for suites whose fixtures use fixed dates. */
export async function setCompanyEntryBackDays(client: Client, days: number): Promise<void> {
  await client.query("UPDATE app_config SET value=$1 WHERE key='company_entry_back_days'", [days]);
}

/**
 * Give these profiles an account with a confirmed phone number, the way GoTrue
 * holds it. Family ('home') and Couple groups take only such members
 * (20270408090000_family_verified_members), so a suite that makes one says so.
 * Stands up the smallest `auth.users` that answers the question when the
 * database has none (CI migrates a bare Postgres). Idempotent.
 */
export async function verifyPhones(client: Client, profileIds: readonly string[]): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)`);
  await client.query(`
    ALTER TABLE auth.users
      ADD COLUMN IF NOT EXISTS phone text,
      ADD COLUMN IF NOT EXISTS phone_confirmed_at timestamptz,
      ADD COLUMN IF NOT EXISTS email text,
      ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz
  `);
  for (const id of profileIds) {
    const phone = `4477${String(randomInt(1e8)).padStart(8, '0')}`;
    await client.query(
      `INSERT INTO auth.users (id, phone, phone_confirmed_at)
       VALUES ($1, $2, now() - interval '30 days')
       ON CONFLICT (id) DO UPDATE
         SET phone = coalesce(auth.users.phone, EXCLUDED.phone),
             phone_confirmed_at = coalesce(auth.users.phone_confirmed_at, EXCLUDED.phone_confirmed_at)`,
      [id, phone],
    );
  }
}

/** `seedGroup`, every account in it holding a verified phone (for a Family or Couple). */
export async function seedVerifiedGroup(
  client: Client,
  options: { memberCount?: number; ghostCount?: number; name?: string } = {},
): Promise<SeededGroup> {
  const seeded = await seedGroup(client, options);
  await verifyPhones(client, seeded.profileIds);
  return seeded;
}

/**
 * `waves_rate_limit` counts per clock window (`floor(epoch / window)`), so a burst that crosses a boundary starts again
 * from zero and the call that should be refused is allowed. Call this before a burst: if less than `needSeconds` of the
 * current window is left, it waits for the next one. Give the test's timeout `needSeconds` more.
 */
export async function roomInWindow(
  client: Client,
  windowSeconds: number,
  needSeconds: number,
): Promise<void> {
  // The database's clock, not this machine's: that is the one the limiter reads.
  const { rows } = await client.query<{ left: number }>(
    `SELECT ($1::int - extract(epoch FROM clock_timestamp())::numeric % $1::int)::float8 AS left`,
    [windowSeconds],
  );
  const left = rows[0]!.left;
  if (left < needSeconds) await new Promise((resolve) => setTimeout(resolve, left * 1000 + 100));
}
