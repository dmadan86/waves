/**
 * Family groups: relationship labels on members, kids as dependents, and the
 * "for" tag on an expense (TDR A87). Labels only: a dependent is never a
 * member and a tag never moves a share or a balance. Fails before
 * 20270409090000_family_relationships_dependents.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, readBalances } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

/** The statement's error message; fails the test when it did not raise. */
async function raises(sql: string, params: unknown[] = []): Promise<string> {
  await client.query('SAVEPOINT expect_raise');
  try {
    await client.query(sql, params);
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT expect_raise');
    return (error as Error).message;
  }
  await client.query('RELEASE SAVEPOINT expect_raise');
  throw new Error(`expected to raise: ${sql}`);
}

/** Every call after this runs as `profileId`, the way PostgREST hands over the JWT. */
async function as(profileId: string | null): Promise<void> {
  await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [profileId ?? '']);
  await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
    profileId ? JSON.stringify({ sub: profileId, role: 'authenticated' }) : '',
  ]);
}

/** Run `sql` under the `authenticated` role (RLS and grants apply), as `profileId`. */
async function asAuthenticated<T = Record<string, unknown>>(
  profileId: string,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  await as(profileId);
  await client.query('SET LOCAL ROLE authenticated');
  try {
    return (await client.query(sql, params)).rows as T[];
  } finally {
    await client.query('RESET ROLE');
  }
}

async function raisesAsAuthenticated(
  profileId: string,
  sql: string,
  params: unknown[] = [],
): Promise<string> {
  await as(profileId);
  await client.query('SAVEPOINT expect_raise');
  await client.query('SET LOCAL ROLE authenticated');
  try {
    await client.query(sql, params);
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT expect_raise');
    return (error as Error).message;
  }
  await client.query('RESET ROLE');
  await client.query('RELEASE SAVEPOINT expect_raise');
  throw new Error(`expected to raise: ${sql}`);
}

interface Family {
  groupId: string;
  /** [admin, member, member]. */
  profiles: string[];
  members: string[];
}

async function family(type = 'home'): Promise<Family> {
  const profiles: string[] = [];
  for (let index = 0; index < 3; index += 1) {
    const id = randomUUID();
    await client.query(
      `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, $2, 'INR')`,
      [id, `Person ${index + 1}`],
    );
    profiles.push(id);
  }
  const groupId = randomUUID();
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency, created_by) VALUES ($1, 'Ours', $2, 'INR', $3)`,
    [groupId, type, profiles[0]],
  );
  const members: string[] = [];
  for (const [index, profileId] of profiles.entries()) {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO group_members (group_id, profile_id, role, joined_via)
       VALUES ($1, $2, $3, 'creator') RETURNING id`,
      [groupId, profileId, index === 0 ? 'admin' : 'member'],
    );
    members.push(rows[0]!.id);
  }
  return { groupId, profiles, members };
}

const setRelationship = (groupId: string, memberId: string, value: string | null) =>
  client.query(`SELECT waves_set_member_relationship($1, $2, $3)`, [groupId, memberId, value]);

const relationshipOf = async (memberId: string): Promise<string | null> =>
  (
    await client.query<{ relationship: string | null }>(
      `SELECT relationship FROM group_members WHERE id = $1`,
      [memberId],
    )
  ).rows[0]!.relationship;

const setDependent = (
  groupId: string,
  id: string,
  name: string,
  relationship: string | null = 'son',
  birthYear: number | null = null,
) =>
  client.query(`SELECT waves_group_dependent_set($1, $2, $3, $4, $5)`, [
    groupId,
    id,
    name,
    relationship,
    birthYear,
  ]);

describe('relationship labels', () => {
  it('lets a member label themselves and an admin label anyone', async () => {
    const f = await family();
    await as(f.profiles[1]!);
    await setRelationship(f.groupId, f.members[1]!, 'wife');
    expect(await relationshipOf(f.members[1]!)).toBe('wife');

    await as(f.profiles[0]!);
    await setRelationship(f.groupId, f.members[2]!, 'mother_in_law');
    expect(await relationshipOf(f.members[2]!)).toBe('mother_in_law');

    // Clearing is NULL.
    await setRelationship(f.groupId, f.members[2]!, null);
    expect(await relationshipOf(f.members[2]!)).toBeNull();
  });

  it('refuses a non-admin labelling somebody else', async () => {
    const f = await family();
    await as(f.profiles[1]!);
    expect(
      await raises(`SELECT waves_set_member_relationship($1, $2, 'son')`, [
        f.groupId,
        f.members[2],
      ]),
    ).toMatch(/NOT_ALLOWED/);
    expect(await relationshipOf(f.members[2]!)).toBeNull();
  });

  it('refuses a value outside the set, a non-family group, and a stranger', async () => {
    const f = await family();
    await as(f.profiles[0]!);
    expect(
      await raises(`SELECT waves_set_member_relationship($1, $2, 'cousin')`, [
        f.groupId,
        f.members[0],
      ]),
    ).toMatch(/INVALID_DATA/);

    const trip = await family('trip');
    await as(trip.profiles[0]!);
    expect(
      await raises(`SELECT waves_set_member_relationship($1, $2, 'wife')`, [
        trip.groupId,
        trip.members[0],
      ]),
    ).toMatch(/NOT_FAMILY/);

    await as(trip.profiles[0]!);
    expect(
      await raises(`SELECT waves_set_member_relationship($1, $2, 'wife')`, [
        f.groupId,
        f.members[0],
      ]),
    ).toMatch(/NOT_A_MEMBER/);
  });

  it('refuses a direct write of the column, even to your own row', async () => {
    const f = await family();
    expect(
      await raisesAsAuthenticated(
        f.profiles[1]!,
        `UPDATE group_members SET relationship = 'wife' WHERE id = $1`,
        [f.members[1]],
      ),
    ).toMatch(/FORBIDDEN_COLUMN/);
  });

  it('holds the allowed set as a constraint as well', async () => {
    const f = await family();
    expect(
      await raises(`UPDATE group_members SET relationship = 'boss' WHERE id = $1`, [f.members[0]]),
    ).toMatch(/group_members_relationship_known/);
  });

  it('is callable by authenticated and not by anon', async () => {
    const { rows } = await client.query<{ authenticated: boolean; anon: boolean }>(
      `SELECT has_function_privilege('authenticated', 'waves_set_member_relationship(uuid,uuid,text)', 'EXECUTE') AS authenticated,
              has_function_privilege('anon', 'waves_set_member_relationship(uuid,uuid,text)', 'EXECUTE') AS anon`,
    );
    expect(rows[0]).toEqual({ authenticated: true, anon: false });
  });
});

describe('dependents', () => {
  it('adds a kid without making them a member', async () => {
    const f = await family();
    const before = (
      await client.query(`SELECT count(*)::int AS n FROM group_members WHERE group_id = $1`, [
        f.groupId,
      ])
    ).rows[0].n;
    await as(f.profiles[1]!);
    const kid = randomUUID();
    await setDependent(f.groupId, kid, '  Aarav  ', 'son', 2018);

    const { rows } = await client.query(
      `SELECT name, relationship, birth_year, created_by, updated_seq FROM group_dependents WHERE id = $1`,
      [kid],
    );
    expect(rows[0]).toMatchObject({
      name: 'Aarav',
      relationship: 'son',
      birth_year: 2018,
      created_by: f.members[1],
    });
    expect(Number(rows[0].updated_seq)).toBeGreaterThan(0);
    const after = (
      await client.query(`SELECT count(*)::int AS n FROM group_members WHERE group_id = $1`, [
        f.groupId,
      ])
    ).rows[0].n;
    expect(after).toBe(before);
  });

  it('lets the adder and an admin edit or remove, and nobody else', async () => {
    const f = await family();
    const kid = randomUUID();
    await as(f.profiles[1]!);
    await setDependent(f.groupId, kid, 'Meera', 'daughter');

    await as(f.profiles[2]!);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, 'Mira', 'daughter', NULL)`, [
        f.groupId,
        kid,
      ]),
    ).toMatch(/NOT_ALLOWED/);
    expect(await raises(`SELECT waves_group_dependent_remove($1, $2)`, [f.groupId, kid])).toMatch(
      /NOT_ALLOWED/,
    );

    await as(f.profiles[0]!);
    await setDependent(f.groupId, kid, 'Mira', 'daughter', 2020);
    expect(
      (await client.query(`SELECT name FROM group_dependents WHERE id = $1`, [kid])).rows[0].name,
    ).toBe('Mira');

    await as(f.profiles[1]!);
    await client.query(`SELECT waves_group_dependent_remove($1, $2)`, [f.groupId, kid]);
    expect(
      (await client.query(`SELECT deleted_at FROM group_dependents WHERE id = $1`, [kid])).rows[0]
        .deleted_at,
    ).not.toBeNull();
    // A replayed remove is a no-op, not a refusal.
    await client.query(`SELECT waves_group_dependent_remove($1, $2)`, [f.groupId, kid]);
  });

  it('refuses bad input, a non-family group, and an id from another group', async () => {
    const f = await family();
    await as(f.profiles[0]!);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, '', 'son', NULL)`, [
        f.groupId,
        randomUUID(),
      ]),
    ).toMatch(/INVALID_DATA: name/);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, 'Kid', 'wife', NULL)`, [
        f.groupId,
        randomUUID(),
      ]),
    ).toMatch(/INVALID_DATA: relationship/);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, 'Kid', 'son', 1800)`, [
        f.groupId,
        randomUUID(),
      ]),
    ).toMatch(/INVALID_DATA: birth_year/);

    const trip = await family('trip');
    await as(trip.profiles[0]!);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, 'Kid', 'son', NULL)`, [
        trip.groupId,
        randomUUID(),
      ]),
    ).toMatch(/NOT_FAMILY/);

    // An id already used in one family cannot be rewritten from another.
    const other = await family();
    const kid = randomUUID();
    await as(f.profiles[0]!);
    await setDependent(f.groupId, kid, 'Kid');
    await as(other.profiles[0]!);
    expect(
      await raises(`SELECT waves_group_dependent_set($1, $2, 'Taken', 'son', NULL)`, [
        other.groupId,
        kid,
      ]),
    ).toMatch(/NOT_ALLOWED/);
  });

  it('is readable by the family only, and never written directly', async () => {
    const f = await family();
    const outsider = await family();
    const kid = randomUUID();
    await as(f.profiles[0]!);
    await setDependent(f.groupId, kid, 'Aarav');

    expect(
      await asAuthenticated(f.profiles[2]!, `SELECT id FROM group_dependents WHERE id = $1`, [kid]),
    ).toHaveLength(1);
    expect(
      await asAuthenticated(
        outsider.profiles[0]!,
        `SELECT id FROM group_dependents WHERE id = $1`,
        [kid],
      ),
    ).toHaveLength(0);
    expect(
      await raisesAsAuthenticated(
        f.profiles[0]!,
        `INSERT INTO group_dependents (group_id, name) VALUES ($1, 'Sneaky')`,
        [f.groupId],
      ),
    ).toMatch(/permission denied/);

    const { rows } = await client.query<{ anon: boolean }>(
      `SELECT has_table_privilege('anon', 'group_dependents', 'SELECT') AS anon`,
    );
    expect(rows[0]!.anon).toBe(false);
  });
});

describe('the "for" tag on an expense', () => {
  async function familyWithExpense() {
    const f = await family();
    // Written inline rather than with `addEqualSplitExpense`, which commits its
    // own transaction and would end the rolled-back one this suite runs in.
    const expenseId = randomUUID();
    const versionId = randomUUID();
    await client.query(`INSERT INTO expenses (id, group_id, created_by) VALUES ($1, $2, $3)`, [
      expenseId,
      f.groupId,
      f.members[0],
    ]);
    await client.query(
      `INSERT INTO expense_versions
         (id, expense_id, version_no, author_member_id, description, expense_date,
          currency, amount, split_type, split_params)
       VALUES ($1, $2, 1, $3, 'School fees', '2026-12-01', 'INR', 3000, 'equal', '{"kind":"equal"}'::jsonb)`,
      [versionId, expenseId, f.members[0]],
    );
    await client.query(
      `INSERT INTO expense_payers (id, expense_version_id, member_id, amount) VALUES ($1, $2, $3, 3000)`,
      [randomUUID(), versionId, f.members[0]],
    );
    for (const memberId of f.members) {
      await client.query(
        `INSERT INTO expense_shares (id, expense_version_id, member_id, amount) VALUES ($1, $2, $3, 1000)`,
        [randomUUID(), versionId, memberId],
      );
    }
    await client.query(`UPDATE expenses SET current_version_id = $1 WHERE id = $2`, [
      versionId,
      expenseId,
    ]);
    return { ...f, expenseId };
  }

  const tagOf = async (expenseId: string): Promise<string | null | undefined> =>
    (
      await client.query<{ dependent_id: string | null }>(
        `SELECT dependent_id FROM expense_dependents WHERE expense_id = $1`,
        [expenseId],
      )
    ).rows[0]?.dependent_id;

  it('tags, retags and clears, without moving a balance', async () => {
    const f = await familyWithExpense();
    const balancesBefore = await readBalances(client, f.groupId);
    const sharesBefore = (
      await client.query(
        `SELECT member_id, amount FROM expense_shares s
           JOIN expenses e ON e.current_version_id = s.expense_version_id
          WHERE e.id = $1 ORDER BY member_id`,
        [f.expenseId],
      )
    ).rows;

    await as(f.profiles[2]!);
    const aarav = randomUUID();
    const meera = randomUUID();
    await setDependent(f.groupId, aarav, 'Aarav');
    await setDependent(f.groupId, meera, 'Meera', 'daughter');

    await client.query(`SELECT waves_expense_dependent_set($1, $2, $3)`, [
      f.groupId,
      f.expenseId,
      aarav,
    ]);
    expect(await tagOf(f.expenseId)).toBe(aarav);
    await client.query(`SELECT waves_expense_dependent_set($1, $2, $3)`, [
      f.groupId,
      f.expenseId,
      meera,
    ]);
    expect(await tagOf(f.expenseId)).toBe(meera);
    await client.query(`SELECT waves_expense_dependent_set($1, $2, NULL)`, [
      f.groupId,
      f.expenseId,
    ]);
    expect(await tagOf(f.expenseId)).toBeNull();

    expect(await readBalances(client, f.groupId)).toEqual(balancesBefore);
    const sharesAfter = (
      await client.query(
        `SELECT member_id, amount FROM expense_shares s
           JOIN expenses e ON e.current_version_id = s.expense_version_id
          WHERE e.id = $1 ORDER BY member_id`,
        [f.expenseId],
      )
    ).rows;
    expect(sharesAfter).toEqual(sharesBefore);
  });

  it("refuses another family's kid, a removed kid, and an unknown expense", async () => {
    const f = await familyWithExpense();
    const other = await family();
    const theirs = randomUUID();
    await as(other.profiles[0]!);
    await setDependent(other.groupId, theirs, 'Not ours');

    await as(f.profiles[0]!);
    expect(
      await raises(`SELECT waves_expense_dependent_set($1, $2, $3)`, [
        f.groupId,
        f.expenseId,
        theirs,
      ]),
    ).toMatch(/UNKNOWN_DEPENDENT/);

    const gone = randomUUID();
    await setDependent(f.groupId, gone, 'Gone');
    await client.query(`SELECT waves_group_dependent_remove($1, $2)`, [f.groupId, gone]);
    expect(
      await raises(`SELECT waves_expense_dependent_set($1, $2, $3)`, [
        f.groupId,
        f.expenseId,
        gone,
      ]),
    ).toMatch(/UNKNOWN_DEPENDENT/);

    expect(
      await raises(`SELECT waves_expense_dependent_set($1, $2, NULL)`, [f.groupId, randomUUID()]),
    ).toMatch(/UNKNOWN_EXPENSE/);
  });

  it('is pulled by the family under RLS and not by an outsider', async () => {
    const f = await familyWithExpense();
    const outsider = await family();
    const kid = randomUUID();
    await as(f.profiles[0]!);
    await setDependent(f.groupId, kid, 'Aarav');
    await client.query(`SELECT waves_expense_dependent_set($1, $2, $3)`, [
      f.groupId,
      f.expenseId,
      kid,
    ]);
    expect(
      await asAuthenticated(
        f.profiles[1]!,
        `SELECT dependent_id FROM expense_dependents WHERE expense_id = $1`,
        [f.expenseId],
      ),
    ).toEqual([{ dependent_id: kid }]);
    expect(
      await asAuthenticated(
        outsider.profiles[0]!,
        `SELECT dependent_id FROM expense_dependents WHERE expense_id = $1`,
        [f.expenseId],
      ),
    ).toEqual([]);
  });
});
