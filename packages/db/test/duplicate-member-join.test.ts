/**
 * The owner's "testing 1" group: voice made it with the placeholders "Joseph" and
 * "Vivian Anthony". "Vivin Antony" joined and took the first; "Salath Joseph"
 * joined as a NEW fourth person, so Joseph showed twice.
 *
 * The join screen now offers "Are you one of these?" with the best name match
 * pre-selected. Pre-selecting is only a default in the app: it files the same
 * claim every claim files, so these pin that the existing rules hold at the
 * database whichever way the person goes:
 *
 *   - claiming asks, it never takes: the placeholder stays a placeholder (and the
 *     group stays at its member count) until an admin says yes;
 *   - only an admin decides, and a placeholder cannot be claimed twice;
 *   - "I'm new" is a plain join (a fourth member), and the admin's merge folds the
 *     placeholder in: three members, with the placeholder's balance moved over.
 */

import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { addEqualSplitExpense, connect, readBalances, seedGroup } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client.end();
});

async function asProfile<T>(profileId: string, run: () => Promise<T>): Promise<T> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  try {
    return await run();
  } finally {
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

const must = <T>(value: T | undefined, what: string): T => {
  if (value === undefined) throw new Error(`the seed produced no ${what}`);
  return value;
};

async function newcomer(name: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, $2, 'INR')`,
    [id, name],
  );
  return id;
}

async function mintInvite(groupId: string): Promise<string> {
  const id = randomUUID();
  const hash = createHash('sha256').update(randomUUID()).digest('hex');
  await client.query(
    `INSERT INTO invites (id, group_id, token_hash, expires_at, max_uses, use_count)
     VALUES ($1, $2, $3, now() + interval '7 days', 20, 0)`,
    [id, groupId, hash],
  );
  return id;
}

interface Verdict {
  ok: boolean;
  reason?: string;
  status?: string;
  claim_id?: string;
  already_pending?: boolean;
  member_id?: string;
}

const claim = async (
  groupId: string,
  memberId: string,
  profileId: string,
  name: string,
  inviteId: string,
) =>
  (
    await client.query(`SELECT public.waves_request_member_claim($1,$2,$3,$4,$5) AS v`, [
      groupId,
      memberId,
      profileId,
      name,
      inviteId,
    ])
  ).rows[0].v as Verdict;

const decide = (admin: string, claimId: string, approve: boolean) =>
  asProfile(admin, async () => {
    const r = await client.query(`SELECT public.waves_decide_member_claim($1,$2) AS v`, [
      claimId,
      approve,
    ]);
    return r.rows[0].v as Verdict;
  });

const mergeInto = (as: string, ghost: string, into: string) =>
  asProfile(as, async () => {
    const r = await client.query(`SELECT public.waves_merge_member_into($1,$2) AS v`, [
      ghost,
      into,
    ]);
    return r.rows[0].v as Verdict;
  });

const present = async (groupId: string): Promise<number> =>
  (
    await client.query(
      `SELECT count(*)::int AS n FROM group_members
        WHERE group_id = $1 AND left_at IS NULL AND merged_into_member_id IS NULL`,
      [groupId],
    )
  ).rows[0].n;

/** Admin "You", placeholders Joseph and Vivian Anthony, and a bill Joseph owes ₹200 on. */
async function testingOne() {
  const { groupId, profileIds, memberIds } = await seedGroup(client, {
    memberCount: 1,
    ghostCount: 2,
    name: 'testing 1',
  });
  const admin = must(profileIds[0], 'admin');
  const adminMember = must(memberIds[0], 'member');
  const joseph = must(memberIds[1], 'member');
  const vivian = must(memberIds[2], 'member');
  await client.query(`UPDATE group_members SET ghost_name = 'Joseph' WHERE id = $1`, [joseph]);
  await client.query(`UPDATE group_members SET ghost_name = 'Vivian Anthony' WHERE id = $1`, [
    vivian,
  ]);
  await addEqualSplitExpense(client, {
    groupId,
    payers: { [adminMember]: 600n },
    participants: [adminMember, joseph, vivian],
    amount: 600n,
    description: 'Dinner',
  });
  return { groupId, admin, adminMember, joseph, vivian, inviteId: await mintInvite(groupId) };
}

describe('claiming a placeholder from the join prompt', () => {
  it('asks, never takes: nothing changes until an admin approves, then the group stays at 3', async () => {
    const g = await testingOne();
    const vivin = await newcomer('Vivin Antony');
    const salath = await newcomer('Salath Joseph');

    const v = await claim(g.groupId, g.vivian, vivin, 'Vivin Antony', g.inviteId);
    expect(v).toMatchObject({ ok: true, already_pending: false });
    // Still a placeholder, still 3: a claim is a question.
    expect(await present(g.groupId)).toBe(3);
    expect(
      (await client.query(`SELECT profile_id FROM group_members WHERE id = $1`, [g.vivian])).rows[0]
        .profile_id,
    ).toBeNull();
    expect(await decide(g.admin, must(v.claim_id, 'claim'), true)).toMatchObject({ ok: true });

    const s = await claim(g.groupId, g.joseph, salath, 'Salath Joseph', g.inviteId);
    expect(s).toMatchObject({ ok: true, already_pending: false });
    expect(await present(g.groupId)).toBe(3);
    expect(await decide(g.admin, must(s.claim_id, 'claim'), true)).toMatchObject({ ok: true });

    // Both are real people on the rows the placeholders held: 3 members, no duplicate Joseph.
    const { rows } = await client.query(
      `SELECT id, profile_id FROM group_members WHERE group_id = $1 AND left_at IS NULL`,
      [g.groupId],
    );
    expect(rows).toHaveLength(3);
    expect(rows.find((r) => r.id === g.joseph)?.profile_id).toBe(salath);
    expect(rows.find((r) => r.id === g.vivian)?.profile_id).toBe(vivin);
    // Joseph's history is Salath's: the ₹200 share did not move.
    expect((await readBalances(client, g.groupId)).get(g.joseph)).toBe(-200n);
  });

  it('only an admin may decide a claim', async () => {
    const g = await testingOne();
    const vivin = await newcomer('Vivin Antony');
    const salath = await newcomer('Salath Joseph');
    const v = await claim(g.groupId, g.vivian, vivin, 'Vivin Antony', g.inviteId);
    await decide(g.admin, must(v.claim_id, 'claim'), true);
    const s = await claim(g.groupId, g.joseph, salath, 'Salath Joseph', g.inviteId);
    // Vivin is a member now, not an admin.
    expect(await decide(vivin, must(s.claim_id, 'claim'), true)).toMatchObject({ ok: false });
    expect(
      (await client.query(`SELECT profile_id FROM group_members WHERE id = $1`, [g.joseph])).rows[0]
        .profile_id,
    ).toBeNull();
  });

  it('a placeholder cannot be claimed twice', async () => {
    const g = await testingOne();
    const salath = await newcomer('Salath Joseph');
    const other = await newcomer('Josephine Mary');
    const first = await claim(g.groupId, g.joseph, salath, 'Salath Joseph', g.inviteId);
    await decide(g.admin, must(first.claim_id, 'claim'), true);
    expect(await claim(g.groupId, g.joseph, other, 'Josephine Mary', g.inviteId)).toMatchObject({
      ok: false,
      reason: 'ALREADY_CLAIMED',
    });
    expect(await present(g.groupId)).toBe(3);
  });

  it('claiming twice while pending is one claim, not two', async () => {
    const g = await testingOne();
    const salath = await newcomer('Salath Joseph');
    const a = await claim(g.groupId, g.joseph, salath, 'Salath Joseph', g.inviteId);
    const b = await claim(g.groupId, g.joseph, salath, 'Salath Joseph', g.inviteId);
    expect(b).toMatchObject({ ok: true, already_pending: true, claim_id: a.claim_id });
  });
});

describe('"I\'m new", then the admin merge card', () => {
  it('a plain join makes a 4th member; Merge folds Joseph into Salath, balance and all', async () => {
    const g = await testingOne();
    const salath = await newcomer('Salath Joseph');
    const joined = (
      await client.query(`SELECT public.waves_join_via_invite($1, $2) AS v`, [g.inviteId, salath])
    ).rows[0].v as Verdict;
    expect(joined.ok).toBe(true);
    const salathMember = must(joined.member_id, 'member');
    expect(await present(g.groupId)).toBe(4);

    // Not an admin: the merge is refused, nothing moves.
    expect(await mergeInto(salath, g.joseph, salathMember)).toMatchObject({ ok: false });
    expect(await present(g.groupId)).toBe(4);

    const verdict = await mergeInto(g.admin, g.joseph, salathMember);
    expect(verdict).toMatchObject({ ok: true });
    expect(await present(g.groupId)).toBe(3);
    // Joseph's ₹200 share is Salath's now.
    const balances = await readBalances(client, g.groupId);
    expect(balances.get(salathMember)).toBe(-200n);
    expect(balances.get(g.joseph) ?? 0n).toBe(0n);
  });
});
