/**
 * Joining a group is consented to (owner decision 2026-12-04): somebody who is
 * already on Waves is ASKED, never linked.
 *
 * What is pinned:
 *   - adding a Waves user by phone/email/profile makes a placeholder + a pending
 *     invite, sends `group_invite`, and makes no membership;
 *   - while pending the invitee cannot read the group or its bills;
 *   - accepting links that same placeholder, so bills already split with it are
 *     theirs, and the inviter hears "joined";
 *   - declining leaves the placeholder alone, tells nobody, and re-adding the
 *     same person does not ask again;
 *   - only the invitee can answer; members see Invited/Declined;
 *   - one person typed once is one row, whatever order the name and contact
 *     arrive in;
 *   - at most 30 invites per inviter per day; past it a plain placeholder;
 *   - invite links never create an invite.
 */
import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { addEqualSplitExpense, connect } from './helpers.js';

let client: Client;

beforeAll(async () => {
  client = await connect();
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(
    `CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz)`,
  );
  await client.query(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS phone text`);
  await client.query(`ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS deleted_at timestamptz`);
});

afterAll(async () => {
  await client?.end();
});

afterEach(async () => {
  await client.query(`RESET ROLE`);
  await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
});

async function asUser<T>(profileId: string, run: () => Promise<T>): Promise<T> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  await client.query(`SET ROLE authenticated`);
  try {
    return await run();
  } finally {
    await client.query(`RESET ROLE`);
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

interface Person {
  id: string;
  email: string;
  phone: string;
}

async function person(name: string): Promise<Person> {
  const id = randomUUID();
  const email = `${name.toLowerCase()}.${randomUUID().slice(0, 8)}@example.com`;
  const phone = `91${Math.floor(Math.random() * 1e10)
    .toString()
    .padStart(10, '0')}`;
  await client.query(`INSERT INTO profiles (id, display_name) VALUES ($1, $2)`, [id, name]);
  await client.query(
    `INSERT INTO auth.users (id, email, phone, email_confirmed_at) VALUES ($1, $2, $3, now())`,
    [id, email, phone],
  );
  return { id, email, phone };
}

async function group(owner: string, type = 'trip'): Promise<string> {
  return asUser(owner, async () => {
    const { rows } = await client.query(
      `SELECT waves_create_group('Goa', $1, 'INR', NULL, true, NULL, NULL) AS id`,
      [type],
    );
    return String(rows[0].id);
  });
}

async function add(
  caller: string,
  groupId: string,
  f: { name?: string | null; email?: string | null; phone?: string | null; profileId?: string },
): Promise<string> {
  return asUser(caller, async () => {
    const { rows } = await client.query(
      `SELECT waves_add_ghost_member(p_group_id => $1::uuid, p_name => $2::text, p_email => $3::text,
                                     p_phone => $4::text, p_profile_id => $5::uuid) AS id`,
      [groupId, f.name ?? null, f.email ?? null, f.phone ?? null, f.profileId ?? null],
    );
    return String(rows[0].id);
  });
}

async function member(id: string): Promise<{
  profile_id: string | null;
  ghost_name: string | null;
  invite_phone: string | null;
  left_at: Date | null;
}> {
  const { rows } = await client.query(
    `SELECT profile_id, ghost_name, invite_phone, left_at FROM group_members WHERE id = $1`,
    [id],
  );
  return rows[0];
}

async function invite(memberId: string): Promise<{ id: string; status: string; kind: string }> {
  const { rows } = await client.query(
    `SELECT id, status, kind FROM member_link_requests WHERE member_id = $1`,
    [memberId],
  );
  return rows[0];
}

async function kinds(profileId: string, groupId: string): Promise<string[]> {
  const { rows } = await client.query(
    `SELECT kind FROM notifications WHERE profile_id = $1 AND group_id = $2 ORDER BY created_at`,
    [profileId, groupId],
  );
  return rows.map((r) => String(r.kind));
}

async function answer(
  who: string,
  fn: 'accept' | 'decline',
  id: string,
): Promise<{ ok: boolean; reason?: string }> {
  return asUser(who, async () => {
    const { rows } = await client.query(`SELECT waves_${fn}_group_invite($1) AS r`, [id]);
    return rows[0].r;
  });
}

async function myMemberId(groupId: string, profileId: string): Promise<string> {
  const { rows } = await client.query(
    `SELECT id FROM group_members WHERE group_id = $1 AND profile_id = $2`,
    [groupId, profileId],
  );
  return String(rows[0].id);
}

describe('adding a Waves user is an ask', () => {
  it('makes a placeholder and a pending invite, no membership, and sends group_invite', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id, 'friends');

    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });

    expect(await member(id)).toMatchObject({
      profile_id: null,
      ghost_name: 'Mira',
      invite_phone: `+${mira.phone}`,
    });
    expect(await invite(id)).toMatchObject({ status: 'pending', kind: 'invite' });
    expect(await kinds(mira.id, g)).toEqual(['group_invite']);
    const { rows } = await client.query(
      `SELECT payload FROM notifications WHERE profile_id = $1 AND kind = 'group_invite'`,
      [mira.id],
    );
    expect(rows[0].payload).toMatchObject({
      counterparty: 'Asha',
      group: 'Goa',
      group_type: 'friends',
    });
    const { rows: mem } = await client.query(
      `SELECT 1 FROM group_members WHERE group_id = $1 AND profile_id = $2`,
      [g, mira.id],
    );
    expect(mem).toHaveLength(0);
  });

  it('keeps the group, its bills and its balances away from the invitee while pending', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const me = await myMemberId(g, asha.id);
    await addEqualSplitExpense(client, {
      groupId: g,
      payers: { [me]: 1000n },
      participants: [me, id],
      amount: 1000n,
    });

    const seen = await asUser(mira.id, async () => {
      const groups = await client.query(`SELECT id FROM groups WHERE id = $1`, [g]);
      const members = await client.query(`SELECT id FROM group_members WHERE group_id = $1`, [g]);
      const exp = await client.query(`SELECT id FROM expenses WHERE group_id = $1`, [g]);
      const mine = await client.query(`SELECT * FROM waves_my_member_links()`);
      return { g: groups.rows.length, m: members.rows.length, e: exp.rows.length, mine: mine.rows };
    });
    expect(seen).toMatchObject({ g: 0, m: 0, e: 0 });
    expect(seen.mine).toHaveLength(1);
    expect(seen.mine[0]).toMatchObject({
      group_id: g,
      group_name: 'Goa',
      group_type: 'trip',
      requester_name: 'Asha',
      kind: 'invite',
    });
  });

  it('the clone path (p_profile_id) asks too, never links', async () => {
    const asha = await person('Asha');
    const matt = await person('Matt');
    const source = await group(asha.id);
    await client.query(
      `INSERT INTO group_members (group_id, profile_id, joined_via) VALUES ($1, $2, 'invite_link')`,
      [source, matt.id],
    );
    const copy = await group(asha.id);

    const id = await add(asha.id, copy, { name: 'Matt', profileId: matt.id });

    expect((await member(id)).profile_id).toBeNull();
    expect((await invite(id)).status).toBe('pending');
    expect(await kinds(matt.id, copy)).toEqual(['group_invite']);
  });

  it('leaves adding yourself unchanged', async () => {
    const asha = await person('Asha');
    const g = await group(asha.id);

    expect(await add(asha.id, g, { name: 'Me', phone: `+${asha.phone}` })).toBe(
      await myMemberId(g, asha.id),
    );
    expect(await kinds(asha.id, g)).toEqual([]);
  });
});

describe('accepting', () => {
  it('links the same placeholder: bills split with it are theirs, the inviter hears', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const me = await myMemberId(g, asha.id);
    await addEqualSplitExpense(client, {
      groupId: g,
      payers: { [me]: 1000n },
      participants: [me, id],
      amount: 1000n,
    });

    const res = await answer(mira.id, 'accept', (await invite(id)).id);

    expect(res.ok).toBe(true);
    expect(await member(id)).toMatchObject({ profile_id: mira.id, ghost_name: null });
    expect((await invite(id)).status).toBe('accepted');
    const { rows: shares } = await client.query(
      `SELECT s.amount FROM expense_shares s JOIN expenses e ON e.current_version_id = s.expense_version_id
        WHERE e.group_id = $1 AND s.member_id = $2`,
      [g, id],
    );
    expect(shares).toHaveLength(1);
    const canRead = await asUser(mira.id, async () => {
      const { rows } = await client.query(`SELECT id FROM expenses WHERE group_id = $1`, [g]);
      return rows.length;
    });
    expect(canRead).toBe(1);
    const { rows: joined } = await client.query(
      `SELECT title FROM notifications WHERE profile_id = $1 AND kind = 'group_invite_accepted'`,
      [asha.id],
    );
    expect(joined).toEqual([{ title: 'Mira joined Goa' }]);
  });

  it('only the invitee can answer', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const eve = await person('Eve');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const req = (await invite(id)).id;

    expect(await answer(eve.id, 'accept', req)).toMatchObject({
      ok: false,
      reason: 'NO_SUCH_REQUEST',
    });
    expect(await answer(asha.id, 'accept', req)).toMatchObject({ ok: false });
    expect((await member(id)).profile_id).toBeNull();
  });
});

describe('declining', () => {
  it('leaves a plain placeholder, tells nobody, and is never asked again', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const before = await kinds(asha.id, g);

    const res = await answer(mira.id, 'decline', (await invite(id)).id);

    expect(res.ok).toBe(true);
    expect((await invite(id)).status).toBe('declined');
    expect((await member(id)).profile_id).toBeNull();
    expect(await kinds(asha.id, g)).toEqual(before);
    expect(await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` })).toBe(id);
    expect(await add(asha.id, g, { name: 'Mira', email: mira.email })).toBe(id);
    expect(await kinds(mira.id, g)).toEqual(['group_invite']);
    const mine = await asUser(mira.id, async () => {
      const { rows } = await client.query(`SELECT * FROM waves_my_member_links()`);
      return rows.length;
    });
    expect(mine).toBe(0);
    const { rows: onAccount } = await client.query(
      `SELECT 1 FROM group_members WHERE profile_id = $1 AND group_id = $2`,
      [mira.id, g],
    );
    expect(onAccount).toHaveLength(0);
  });

  it('shows members who is invited and who declined, and nobody else', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const ravi = await person('Ravi');
    const stranger = await person('Stranger');
    const g = await group(asha.id);
    const a = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const b = await add(asha.id, g, { name: 'Ravi', email: ravi.email });
    await answer(mira.id, 'decline', (await invite(a)).id);

    const rows = await asUser(asha.id, async () => {
      const r = await client.query(`SELECT member_id, status FROM waves_group_invites($1)`, [g]);
      return r.rows;
    });
    expect(Object.fromEntries(rows.map((r) => [r.member_id, r.status]))).toEqual({
      [a]: 'declined',
      [b]: 'pending',
    });
    const outsider = await asUser(stranger.id, async () => {
      const r = await client.query(`SELECT * FROM waves_group_invites($1)`, [g]);
      return r.rows.length;
    });
    expect(outsider).toBe(0);
  });
});

describe('one person entered once is one row', () => {
  it('a name, then the same name with a Waves number: one placeholder, one invite', async () => {
    const asha = await person('Asha');
    const renny = await person('Renny');
    const g = await group(asha.id, 'friends');

    const first = await add(asha.id, g, { name: 'Renny' });
    const second = await add(asha.id, g, { name: 'Renny', phone: `+${renny.phone}` });

    expect(second).toBe(first);
    const { rows } = await client.query(
      `SELECT id, invite_phone FROM group_members WHERE group_id = $1 AND profile_id IS DISTINCT FROM $2`,
      [g, asha.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].invite_phone).toBe(`+${renny.phone}`);
    expect((await invite(first)).status).toBe('pending');
    expect(await kinds(renny.id, g)).toEqual(['group_invite']);
  });

  it('never hands a placeholder somebody was already asked about to a second person', async () => {
    const asha = await person('Asha');
    const matt = await person('Matt');
    const other = await person('Other');
    const source = await group(asha.id);
    await client.query(
      `INSERT INTO group_members (group_id, profile_id, joined_via) VALUES ($1, $2, 'invite_link')`,
      [source, matt.id],
    );
    const g = await group(asha.id);

    const first = await add(asha.id, g, { name: 'Matt', profileId: matt.id });
    const second = await add(asha.id, g, { name: 'Matt', phone: `+${other.phone}` });

    expect(second).not.toBe(first);
    expect((await invite(first)).status).toBe('pending');
    expect(await kinds(matt.id, g)).toEqual(['group_invite']);
  });

  it('also holds for a contact that is not on Waves, and keeps different names apart', async () => {
    const asha = await person('Asha');
    const g = await group(asha.id);

    const first = await add(asha.id, g, { name: 'Sam' });
    const second = await add(asha.id, g, { name: 'sam ', phone: '+919000000123' });
    const other = await add(asha.id, g, { name: 'Tia', phone: '+919000000124' });

    expect(second).toBe(first);
    expect(other).not.toBe(first);
    expect((await member(first)).invite_phone).toBe('+919000000123');
  });
});

describe('the daily cap', () => {
  it('asks at most 30 people a day; past that the add still works, quietly', async () => {
    const asha = await person('Asha');
    const g = await group(asha.id);
    for (let i = 0; i < 30; i += 1) {
      const p = await person(`Cap${i}`);
      await add(asha.id, g, { name: `Cap${i}`, email: p.email });
    }
    const late = await person('Late');

    const id = await add(asha.id, g, { name: 'Late', email: late.email });

    expect((await member(id)).profile_id).toBeNull();
    const { rows } = await client.query(`SELECT 1 FROM member_link_requests WHERE member_id = $1`, [
      id,
    ]);
    expect(rows).toHaveLength(0);
    expect(await kinds(late.id, g)).toEqual([]);
  });
});

describe('company spaces keep their own onboarding', () => {
  it('an admin adding staff who are on Waves still links them, with no invite', async () => {
    const asha = await person('Asha');
    const ravi = await person('Ravi');
    const g = await group(asha.id, 'company');

    const id = await add(asha.id, g, { name: 'Ravi', phone: `+${ravi.phone}` });

    expect((await member(id)).profile_id).toBe(ravi.id);
    expect(await invite(id)).toBeUndefined();
  });
});

describe('invite links stay consent by action', () => {
  it('the join helper never creates or needs an invite row', async () => {
    const { rows } = await client.query(
      `SELECT prosrc FROM pg_proc WHERE proname = 'waves_join_via_invite_base'`,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(String(rows[0].prosrc)).not.toContain('member_link_requests');
  });
});

async function requests(memberId: string): Promise<string[]> {
  const { rows } = await client.query(
    `SELECT status FROM member_link_requests WHERE member_id = $1 ORDER BY created_at, status`,
    [memberId],
  );
  return rows.map((r) => String(r.status));
}

async function joinAs(groupId: string, profileId: string): Promise<string> {
  const { rows } = await client.query(
    `INSERT INTO group_members (group_id, profile_id, joined_via) VALUES ($1, $2, 'invite_link') RETURNING id`,
    [groupId, profileId],
  );
  return String(rows[0].id);
}

describe('review fixes', () => {
  it('re-adding after a cancelled invite asks again', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    const cancelled = await asUser(asha.id, async () => {
      const { rows } = await client.query(`SELECT waves_cancel_member_link($1) AS r`, [
        (await invite(id)).id,
      ]);
      return rows[0].r;
    });
    expect(cancelled.ok).toBe(true);

    expect(await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` })).toBe(id);

    expect(await requests(id)).toEqual(['cancelled', 'pending']);
  });

  it('a placeholder made past the daily cap is asked once the cap has room', async () => {
    const asha = await person('Asha');
    const g = await group(asha.id);
    for (let i = 0; i < 30; i += 1) {
      const p = await person(`Cap${i}`);
      await add(asha.id, g, { name: `Cap${i}`, email: p.email });
    }
    const late = await person('Late');
    const id = await add(asha.id, g, { name: 'Late', email: late.email });
    expect(await requests(id)).toEqual([]);
    await client.query(
      `UPDATE member_link_requests SET created_at = now() - interval '25 hours' WHERE requested_by = $1`,
      [asha.id],
    );

    expect(await add(asha.id, g, { name: 'Late', email: late.email })).toBe(id);

    expect(await requests(id)).toEqual(['pending']);
    expect(await kinds(late.id, g)).toEqual(['group_invite']);
  });

  it('admins never see an invite in the pending link asks', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });

    const rows = await asUser(asha.id, async () => {
      const r = await client.query(`SELECT * FROM waves_group_member_links($1)`, [g]);
      return r.rows;
    });
    expect(rows).toEqual([]);
  });

  it('accepting an invite to a deleted group is refused and cancels it', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    await client.query(`UPDATE groups SET deleted_at = now() WHERE id = $1`, [g]);

    expect(await answer(mira.id, 'accept', (await invite(id)).id)).toMatchObject({
      ok: false,
      reason: 'NOT_CLAIMABLE',
    });
    expect((await invite(id)).status).toBe('cancelled');
    expect((await member(id)).profile_id).toBeNull();
  });

  it('accepting after being removed from the group is refused and cancels it', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });
    await client.query(
      `INSERT INTO group_members (group_id, profile_id, joined_via, left_at, removed_at)
       VALUES ($1, $2, 'invite_link', now(), now())`,
      [g, mira.id],
    );

    expect(await answer(mira.id, 'accept', (await invite(id)).id)).toMatchObject({
      ok: false,
      reason: 'NOT_CLAIMABLE',
    });
    expect((await invite(id)).status).toBe('cancelled');
    expect((await member(id)).profile_id).toBeNull();
  });

  it('a name typed for somebody already in folds into their row', async () => {
    const asha = await person('Asha');
    const mira = await person('Mira');
    const g = await group(asha.id);
    const miraRow = await joinAs(g, mira.id);

    const typed = await add(asha.id, g, { name: 'Mira' });
    expect(await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` })).toBe(miraRow);

    const { rows } = await client.query(
      `SELECT left_at, merged_into_member_id FROM group_members WHERE id = $1`,
      [typed],
    );
    expect(rows[0].left_at).not.toBeNull();
    expect(rows[0].merged_into_member_id).toBe(miraRow);
  });

  it("never takes another member's same-named placeholder", async () => {
    const asha = await person('Asha');
    const ravi = await person('Ravi');
    const g = await group(asha.id);
    await joinAs(g, ravi.id);

    const ravis = await add(ravi.id, g, { name: 'Sam' });
    const ashas = await add(asha.id, g, { name: 'Sam', phone: '+919000000125' });

    expect(ashas).not.toBe(ravis);
    expect((await member(ravis)).invite_phone).toBeNull();
  });

  it('accepting tells every other member, the inviter once', async () => {
    const asha = await person('Asha');
    const ravi = await person('Ravi');
    const mira = await person('Mira');
    const g = await group(asha.id);
    await joinAs(g, ravi.id);
    const id = await add(asha.id, g, { name: 'Mira', phone: `+${mira.phone}` });

    await answer(mira.id, 'accept', (await invite(id)).id);

    expect((await kinds(ravi.id, g)).filter((k) => k === 'group_invite_accepted')).toHaveLength(1);
    expect((await kinds(asha.id, g)).filter((k) => k === 'group_invite_accepted')).toHaveLength(1);
    expect(await kinds(mira.id, g)).not.toContain('group_invite_accepted');
  });
});
