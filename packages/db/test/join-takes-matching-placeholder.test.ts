/**
 * Joining by link takes the placeholder added with your own address, and the
 * group hears that you joined (20270125090000_join_takes_matching_placeholder).
 *
 * The owner's story end to end: "Sam" is added by name (and maybe address),
 * bills are filed against him, the link goes out, and the real Sam joins.
 * Either the join recognises him on the spot, or he arrives as "Samuel" and
 * the admin merges the two — and in both the group's money is unchanged.
 */

import { createHash, randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { addEqualSplitExpense, connect, readBalances, readTruth, seedGroup } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)`);
  for (const column of [
    'email text',
    'email_confirmed_at timestamptz',
    'phone text',
    'phone_confirmed_at timestamptz',
    'deleted_at timestamptz',
    'created_at timestamptz DEFAULT now()',
    'is_anonymous boolean NOT NULL DEFAULT false',
  ]) {
    await client.query(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS ${column}`);
  }
});

afterAll(async () => {
  await client.end();
});

interface Account {
  id: string;
  email: string;
  phone: string;
}

async function account(
  name: string,
  options: { emailConfirmed?: boolean; phoneConfirmed?: boolean; findable?: boolean } = {},
): Promise<Account> {
  const { emailConfirmed = true, phoneConfirmed = true, findable = true } = options;
  const id = randomUUID();
  const email = `${name.toLowerCase()}.${randomUUID().slice(0, 8)}@example.com`;
  const phone = `44${Math.floor(Math.random() * 1e10)
    .toString()
    .padStart(10, '0')}`;
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency, discoverable_by_email, discoverable_by_phone)
     VALUES ($1, $2, 'INR', $3, $3)`,
    [id, name, findable],
  );
  await client.query(
    `INSERT INTO auth.users (id, email, email_confirmed_at, phone, phone_confirmed_at)
     VALUES ($1, $2, CASE WHEN $3 THEN now() END, $4, CASE WHEN $5 THEN now() END)`,
    [id, email, emailConfirmed, phone, phoneConfirmed],
  );
  return { id, email, phone };
}

async function placeholder(
  groupId: string,
  name: string,
  contact: { email?: string; phone?: string } = {},
): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO group_members (id, group_id, ghost_name, joined_via, invite_email, invite_phone)
     VALUES ($1, $2, $3, 'ghost', $4, $5)`,
    [id, groupId, name, contact.email ?? null, contact.phone ?? null],
  );
  return id;
}

async function invite(groupId: string): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO invites (id, group_id, token_hash, expires_at, max_uses)
     VALUES ($1, $2, $3, now() + interval '1 day', 10)`,
    [id, groupId, createHash('sha256').update(randomUUID()).digest('hex')],
  );
  return id;
}

type Verdict = { ok: boolean; reason?: string; member_id?: string; claimed?: boolean };

const join = (inviteId: string, profileId: string) =>
  client
    .query(`SELECT waves_join_via_invite($1, $2) AS v`, [inviteId, profileId])
    .then((r) => r.rows[0].v as Verdict);

async function rowsFor(groupId: string, profileId: string) {
  const { rows } = await client.query(
    `SELECT id, joined_via FROM group_members WHERE group_id = $1 AND profile_id = $2`,
    [groupId, profileId],
  );
  return rows as { id: string; joined_via: string }[];
}

async function notices(groupId: string) {
  const { rows } = await client.query(
    `SELECT profile_id, deep_link, payload FROM notifications
      WHERE group_id = $1 AND kind = 'group_invite_accepted'`,
    [groupId],
  );
  return rows as { profile_id: string; deep_link: string; payload: Record<string, unknown> }[];
}

function must(value: string | undefined): string {
  if (!value) throw new Error('seed produced nothing');
  return value;
}

describe('the placeholder added with your own address', () => {
  it('is taken by the join: no second person, the history and totals unchanged', async () => {
    const { groupId, memberIds } = await seedGroup(client, { memberCount: 2 });
    const admin = must(memberIds[0]);
    const sam = await account('Samuel');
    const ghost = await placeholder(groupId, 'Sam', { email: sam.email });
    await addEqualSplitExpense(client, {
      groupId,
      payers: { [admin]: 900n },
      participants: [admin, ghost, must(memberIds[1])],
      amount: 900n,
    });
    const before = await readBalances(client, groupId);

    const verdict = await join(await invite(groupId), sam.id);

    expect(verdict).toMatchObject({ ok: true, member_id: ghost, claimed: true });
    expect(await rowsFor(groupId, sam.id)).toEqual([
      { id: ghost, joined_via: 'invite_link_claim' },
    ]);
    expect(await readBalances(client, groupId)).toEqual(before);
    expect(await readTruth(client, groupId)).toEqual(before);
  });

  it('matches a confirmed number too', async () => {
    const { groupId } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    const ghost = await placeholder(groupId, 'Sam', { phone: `+${sam.phone}` });

    expect(await join(await invite(groupId), sam.id)).toMatchObject({
      member_id: ghost,
      claimed: true,
    });
  });

  it('declines anybody else still waiting on that place', async () => {
    const { groupId, profileIds } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    const stranger = await account('Stranger');
    const ghost = await placeholder(groupId, 'Sam', { email: sam.email });
    const { rows } = await client.query(
      `INSERT INTO member_claims (group_id, member_id, requester_id) VALUES ($1, $2, $3) RETURNING id`,
      [groupId, ghost, stranger.id],
    );

    await join(await invite(groupId), sam.id);

    const { rows: after } = await client.query(`SELECT status FROM member_claims WHERE id = $1`, [
      rows[0].id,
    ]);
    expect(after[0].status).toBe('declined');
    expect(profileIds).toHaveLength(1);
  });

  for (const [what, options, contact] of [
    ['an unconfirmed address', { emailConfirmed: false }, 'email'],
    ['an unconfirmed number', { phoneConfirmed: false }, 'phone'],
    ['somebody who is not findable by it', { findable: false }, 'email'],
  ] as const) {
    it(`is not taken for ${what}: they join as themselves`, async () => {
      const { groupId } = await seedGroup(client, { memberCount: 1 });
      const sam = await account('Sam', options);
      const ghost = await placeholder(
        groupId,
        'Sam',
        contact === 'email' ? { email: sam.email } : { phone: `+${sam.phone}` },
      );

      const verdict = await join(await invite(groupId), sam.id);

      expect(verdict).toMatchObject({ ok: true, claimed: false });
      expect(verdict.member_id).not.toBe(ghost);
    });
  }

  it('is not guessed when two placeholders match', async () => {
    const { groupId } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    await placeholder(groupId, 'Sam', { email: sam.email });
    await placeholder(groupId, 'Sammy', { phone: `+${sam.phone}` });

    expect(await join(await invite(groupId), sam.id)).toMatchObject({ ok: true, claimed: false });
  });

  it('a placeholder with a different address stays a placeholder', async () => {
    const { groupId } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    const ghost = await placeholder(groupId, 'Sam', { email: 'someone.else@example.com' });

    const verdict = await join(await invite(groupId), sam.id);
    expect(verdict.member_id).not.toBe(ghost);
  });
});

describe('picking your own name on the join screen', () => {
  const ask = (groupId: string, memberId: string, profileId: string, inviteId: string) =>
    client
      .query(`SELECT waves_request_member_claim($1, $2, $3, NULL, $4) AS v`, [
        groupId,
        memberId,
        profileId,
        inviteId,
      ])
      .then((r) => r.rows[0].v as Verdict & { claim_id?: string });

  it('takes the place at once when it was added with your address', async () => {
    const { groupId } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    const ghost = await placeholder(groupId, 'Sam', { email: sam.email });
    const inviteId = await invite(groupId);

    expect(await ask(groupId, ghost, sam.id, inviteId)).toMatchObject({
      ok: true,
      claimed: true,
      member_id: ghost,
    });
    expect(await rowsFor(groupId, sam.id)).toEqual([
      { id: ghost, joined_via: 'invite_link_claim' },
    ]);
    const { rows } = await client.query(`SELECT use_count FROM invites WHERE id = $1`, [inviteId]);
    expect(Number(rows[0].use_count)).toBe(1);
    expect(await notices(groupId)).toHaveLength(1);
  });

  it("still only asks for somebody else's place", async () => {
    const { groupId } = await seedGroup(client, { memberCount: 1 });
    const sam = await account('Sam');
    const stranger = await account('Stranger');
    const ghost = await placeholder(groupId, 'Sam', { email: sam.email });

    const verdict = await ask(groupId, ghost, stranger.id, await invite(groupId));

    expect(verdict).toMatchObject({ ok: true, already_pending: false });
    expect(verdict.claimed).toBeUndefined();
    expect(await rowsFor(groupId, stranger.id)).toEqual([]);
  });
});

describe('the group hears that somebody joined', () => {
  it('tells every other member once, and not the newcomer', async () => {
    const { groupId, profileIds } = await seedGroup(client, { memberCount: 3 });
    const newcomer = await account('Priya');

    await join(await invite(groupId), newcomer.id);

    const sent = await notices(groupId);
    expect(sent.map((n) => n.profile_id).sort()).toEqual([...profileIds].sort());
    expect(sent[0]?.payload).toMatchObject({ counterparty: 'Priya', group: 'Goa trip' });
    expect(sent.every((n) => n.deep_link === `/group/${groupId}`)).toBe(true);
  });

  it('takes an admin straight to "Who is Sam?" when Samuel joins next to one Sam', async () => {
    const { groupId, profileIds } = await seedGroup(client, { memberCount: 2 });
    const ghost = await placeholder(groupId, 'Sam');
    await placeholder(groupId, 'Priya');
    const samuel = await account('Samuel K');

    await join(await invite(groupId), samuel.id);

    const sent = await notices(groupId);
    const admin = sent.find((n) => n.profile_id === profileIds[0]);
    const member = sent.find((n) => n.profile_id === profileIds[1]);
    expect(admin?.deep_link).toBe(`/group/${groupId}/member/${ghost}?link=1`);
    expect(member?.deep_link).toBe(`/group/${groupId}`);
  });

  it('says nothing when somebody already in taps the link again', async () => {
    const { groupId, profileIds } = await seedGroup(client, { memberCount: 2 });

    expect(await join(await invite(groupId), must(profileIds[1]))).toMatchObject({
      already_member: true,
    });
    expect(await notices(groupId)).toEqual([]);
  });
});

describe('the other door: Samuel joins as himself, the admin merges Sam into him', () => {
  it('keeps every total, leaves one person, and records the merge', async () => {
    const { groupId, memberIds, profileIds } = await seedGroup(client, { memberCount: 2 });
    const admin = must(memberIds[0]);
    const ghost = await placeholder(groupId, 'Sam');
    await addEqualSplitExpense(client, {
      groupId,
      payers: { [admin]: 1200n },
      participants: [admin, ghost, must(memberIds[1])],
      amount: 1200n,
    });
    const samuel = await account('Samuel');
    const joined = await join(await invite(groupId), samuel.id);
    const samuelMember = must(joined.member_id);
    await addEqualSplitExpense(client, {
      groupId,
      payers: { [samuelMember]: 300n },
      participants: [admin, samuelMember],
      amount: 300n,
    });
    const before = await readBalances(client, groupId);

    await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
      JSON.stringify({ sub: profileIds[0], role: 'authenticated' }),
    ]);
    try {
      const { rows } = await client.query(`SELECT waves_merge_member_into($1, $2) AS v`, [
        ghost,
        samuelMember,
      ]);
      expect(rows[0].v).toMatchObject({ ok: true, bills: 1 });
      // Two real people are never merged.
      const { rows: refused } = await client.query(`SELECT waves_merge_member_into($1, $2) AS v`, [
        samuelMember,
        admin,
      ]);
      expect(refused[0].v).toMatchObject({ ok: false });
    } finally {
      await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
    }

    const after = await readBalances(client, groupId);
    expect(after.get(samuelMember) ?? 0n).toBe(
      (before.get(samuelMember) ?? 0n) + (before.get(ghost) ?? 0n),
    );
    expect(after.get(admin)).toBe(before.get(admin));
    expect(after.get(ghost) ?? 0n).toBe(0n);
    expect(await readTruth(client, groupId)).toEqual(after);
    const { rows: live } = await client.query(
      `SELECT count(*)::int AS n FROM group_members WHERE group_id = $1 AND left_at IS NULL`,
      [groupId],
    );
    expect(live[0].n).toBe(3);
  });
});
