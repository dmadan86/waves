/**
 * Family ('home') and Couple groups hold real people only: every member is a
 * Waves account with a phone number proved by a code, nobody is added by name
 * alone, and joining is by an invite to a number that the holder accepts.
 * Also: swapping a confirmed number for another waits the same week as
 * taking it off. Fails before 20270408090000_family_verified_members.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
  await standUpAuth();
  await setFlag(true);
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

/** The family_verified_members switch; shipped off for apps older than 1.4.0. */
async function setFlag(on: boolean): Promise<void> {
  await client.query(
    `UPDATE feature_flags SET enabled = $1 WHERE key = 'family_verified_members'`,
    [on],
  );
}

/** The GoTrue columns these functions read, inside the rolled-back transaction. */
async function standUpAuth(): Promise<void> {
  await client.query(`CREATE SCHEMA IF NOT EXISTS auth`);
  await client.query(`CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY)`);
  await client.query(`
    ALTER TABLE auth.users
      ADD COLUMN IF NOT EXISTS email text,
      ADD COLUMN IF NOT EXISTS email_confirmed_at timestamptz,
      ADD COLUMN IF NOT EXISTS phone text,
      ADD COLUMN IF NOT EXISTS phone_confirmed_at timestamptz,
      ADD COLUMN IF NOT EXISTS phone_change text DEFAULT '',
      ADD COLUMN IF NOT EXISTS email_change text DEFAULT '',
      ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
      ADD COLUMN IF NOT EXISTS is_anonymous boolean NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now()
  `);
}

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

const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();

let seq = 0;
/** A distinct E.164 number per call, so nothing leaks between tests. */
function aNumber(): string {
  seq += 1;
  return `+4477009${String(seq).padStart(5, '0')}`;
}

interface Account {
  id: string;
  phone: string | null;
}

/**
 * A Waves account. `phone` is E.164; GoTrue keeps it without the '+'.
 * `confirmed: false` leaves the number on the account unproved.
 */
async function account(
  options: {
    phone?: string | null;
    confirmed?: boolean;
    confirmedAt?: string;
    findable?: boolean;
  } = {},
): Promise<Account> {
  const id = randomUUID();
  const phone = options.phone === undefined ? aNumber() : options.phone;
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency, discoverable_by_phone)
     VALUES ($1, 'Person', 'INR', $2)`,
    [id, options.findable ?? true],
  );
  await client.query(`INSERT INTO auth.users (id, phone, phone_confirmed_at) VALUES ($1, $2, $3)`, [
    id,
    phone ? phone.slice(1) : null,
    phone && options.confirmed !== false ? (options.confirmedAt ?? daysAgo(30)) : null,
  ]);
  return { id, phone };
}

async function group(type: string, creator: Account | null): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency, created_by) VALUES ($1, 'Ours', $2, 'INR', $3)`,
    [id, type, creator?.id ?? null],
  );
  if (creator) await member(id, creator.id, 'admin');
  return id;
}

async function member(groupId: string, profileId: string, role = 'member'): Promise<string> {
  const { rows } = await client.query<{ id: string }>(
    `INSERT INTO group_members (group_id, profile_id, role, joined_via)
     VALUES ($1, $2, $3, 'creator') RETURNING id`,
    [groupId, profileId, role],
  );
  return rows[0]!.id;
}

const addMember = (groupId: string, profileId: string) =>
  raises(`INSERT INTO group_members (group_id, profile_id, role) VALUES ($1, $2, 'member')`, [
    groupId,
    profileId,
  ]);

const addPlaceholder = (groupId: string, name = 'Amma') =>
  raises(`INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, $2, 'ghost')`, [
    groupId,
    name,
  ]);

/** Every call after this runs as `who`, the way PostgREST hands over the JWT. */
async function as(who: Account): Promise<void> {
  await client.query(`SELECT set_config('request.jwt.claim.sub', $1, true)`, [who.id]);
}

interface Verdict {
  ok: boolean;
  reason?: string;
  invite_id?: string | null;
  on_waves?: boolean;
  already_member?: boolean;
  already_invited?: boolean;
  group_id?: string;
  member_id?: string;
}

async function invite(by: Account, groupId: string, phone: string | null): Promise<Verdict> {
  await as(by);
  const { rows } = await client.query<{ v: Verdict }>(
    `SELECT public.waves_invite_family_by_phone($1, $2) AS v`,
    [groupId, phone],
  );
  return rows[0]!.v;
}

async function answer(who: Account, inviteId: string, accept: boolean): Promise<Verdict> {
  await as(who);
  const { rows } = await client.query<{ v: Verdict }>(
    `SELECT public.waves_answer_family_invite($1, $2) AS v`,
    [inviteId, accept],
  );
  return rows[0]!.v;
}

async function myInvites(who: Account): Promise<{ id: string; group_id: string }[]> {
  await as(who);
  const { rows } = await client.query(`SELECT * FROM public.waves_my_family_invites()`);
  return rows as { id: string; group_id: string }[];
}

async function isLiveMember(groupId: string, profileId: string): Promise<boolean> {
  const { rows } = await client.query(
    `SELECT 1 FROM group_members WHERE group_id = $1 AND profile_id = $2
       AND left_at IS NULL AND removed_at IS NULL`,
    [groupId, profileId],
  );
  return rows.length > 0;
}

describe('older apps while the flag is off', () => {
  it('ships off', async () => {
    const { rows } = await client.query(
      `SELECT enabled FROM feature_flags WHERE key = 'family_verified_members'`,
    );
    expect(rows).toHaveLength(1);
    await client.query('ROLLBACK');
    await client.query('BEGIN');
    const fresh = await client.query(
      `SELECT enabled FROM feature_flags WHERE key = 'family_verified_members'`,
    );
    expect(fresh.rows[0].enabled).toBe(false);
  });

  it('still takes name-only members and unverified accounts into a family and a couple', async () => {
    await setFlag(false);
    const me = await account();
    const ghost = `INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, 'Amma', 'ghost')`;
    await client.query(ghost, [await group('home', me)]);
    await client.query(ghost, [await group('couple', me)]);
    const unproved = await account({ confirmed: false });
    const noNumber = await account({ phone: null });
    const g = await group('home', me);
    for (const who of [unproved, noNumber]) {
      await client.query(
        `INSERT INTO group_members (group_id, profile_id, role) VALUES ($1, $2, 'member')`,
        [g, who.id],
      );
    }
  });

  it('still lets a trip with placeholders become a family', async () => {
    await setFlag(false);
    const me = await account();
    const g = await group('trip', me);
    await client.query(
      `INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, 'Amma', 'ghost')`,
      [g],
    );
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [g]);
  });
});

describe('who may be a member of a family or a couple', () => {
  it('refuses a name-only placeholder in a family and a couple, not in a trip', async () => {
    const me = await account();
    expect(await addPlaceholder(await group('home', me))).toMatch(/FAMILY_NEEDS_ACCOUNT/);
    expect(await addPlaceholder(await group('couple', me))).toMatch(/FAMILY_NEEDS_ACCOUNT/);
    await client.query(
      `INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, 'Ravi', 'ghost')`,
      [await group('trip', me)],
    );
  });

  it('refuses an account with no verified number, and lets a verified one in', async () => {
    const me = await account();
    const g = await group('home', me);
    const unproved = await account({ confirmed: false });
    const noNumber = await account({ phone: null });
    expect(await addMember(g, unproved.id)).toMatch(/FAMILY_NEEDS_PHONE/);
    expect(await addMember(g, noNumber.id)).toMatch(/FAMILY_NEEDS_PHONE/);
    const proved = await account();
    await member(g, proved.id);
    expect(await isLiveMember(g, proved.id)).toBe(true);
  });

  it('refuses a profile with no account behind it', async () => {
    const me = await account();
    const g = await group('home', me);
    const orphan = randomUUID();
    await client.query(
      `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'Nobody', 'INR')`,
      [orphan],
    );
    expect(await addMember(g, orphan)).toMatch(/FAMILY_NEEDS_PHONE/);
  });

  it('needs the creator to have a verified number too', async () => {
    const unproved = await account({ confirmed: false });
    const g = randomUUID();
    await client.query(
      `INSERT INTO groups (id, name, type, default_currency, created_by) VALUES ($1, 'Us', 'couple', 'INR', $2)`,
      [g, unproved.id],
    );
    expect(await addMember(g, unproved.id)).toMatch(/FAMILY_NEEDS_PHONE/);
  });

  it('does not touch other group types', async () => {
    const me = await account();
    const g = await group('trip', me);
    await member(g, (await account({ confirmed: false })).id);
  });

  it('leaves an existing placeholder alone, but it cannot come back or be claimed unverified', async () => {
    const me = await account();
    const g = await group('home', me);
    // Made before this rule: written with the guard off, as old data is.
    await client.query(`ALTER TABLE group_members DISABLE TRIGGER group_members_family_verified`);
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, 'Paati', 'ghost') RETURNING id`,
      [g],
    );
    await client.query(`ALTER TABLE group_members ENABLE TRIGGER group_members_family_verified`);
    const ghost = rows[0]!.id;

    // Still editable.
    await client.query(`UPDATE group_members SET ghost_name = 'Paati amma' WHERE id = $1`, [ghost]);

    // Claimed: only by somebody with a verified number.
    expect(
      await raises(`UPDATE group_members SET profile_id = $1, ghost_name = NULL WHERE id = $2`, [
        (await account({ confirmed: false })).id,
        ghost,
      ]),
    ).toMatch(/FAMILY_NEEDS_PHONE/);
    const claimer = await account();
    await client.query(`SAVEPOINT claim`);
    await client.query(
      `UPDATE group_members SET profile_id = $1, ghost_name = NULL WHERE id = $2`,
      [claimer.id, ghost],
    );
    await client.query(`ROLLBACK TO SAVEPOINT claim`);

    // Removed, then brought back: that is a new placeholder.
    await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [ghost]);
    expect(await raises(`UPDATE group_members SET left_at = NULL WHERE id = $1`, [ghost])).toMatch(
      /FAMILY_NEEDS_ACCOUNT/,
    );
  });

  it('refuses an unverified member coming back after leaving', async () => {
    const me = await account();
    const g = await group('home', me);
    const later = await account({ confirmed: false });
    await client.query(`ALTER TABLE group_members DISABLE TRIGGER group_members_family_verified`);
    const id = await member(g, later.id);
    await client.query(`ALTER TABLE group_members ENABLE TRIGGER group_members_family_verified`);
    await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [id]);
    expect(await raises(`UPDATE group_members SET left_at = NULL WHERE id = $1`, [id])).toMatch(
      /FAMILY_NEEDS_PHONE/,
    );
  });
});

describe('turning a group into a family or a couple', () => {
  it('is refused while it holds a placeholder', async () => {
    const me = await account();
    const g = await group('trip', me);
    await client.query(
      `INSERT INTO group_members (group_id, ghost_name, joined_via) VALUES ($1, 'Ravi', 'ghost')`,
      [g],
    );
    expect(await raises(`UPDATE groups SET type = 'home' WHERE id = $1`, [g])).toMatch(
      /FAMILY_NEEDS_ACCOUNT/,
    );
  });

  it('is refused while a member has no verified number', async () => {
    const me = await account();
    const g = await group('trip', me);
    await member(g, (await account({ confirmed: false })).id);
    expect(await raises(`UPDATE groups SET type = 'couple' WHERE id = $1`, [g])).toMatch(
      /FAMILY_NEEDS_PHONE/,
    );
  });

  it('is allowed when everyone is verified, and family to couple changes nothing', async () => {
    const me = await account();
    const g = await group('trip', me);
    await member(g, (await account()).id);
    await client.query(`UPDATE groups SET type = 'home' WHERE id = $1`, [g]);
    await client.query(`UPDATE groups SET type = 'couple' WHERE id = $1`, [g]);
  });
});

describe('inviting a number', () => {
  it('refuses a non-member, a non-family group, a number without a country code, and yourself', async () => {
    const me = await account();
    const g = await group('home', me);
    const stranger = await account();
    expect((await invite(stranger, g, aNumber())).reason).toBe('NOT_A_MEMBER');
    expect((await invite(me, await group('trip', me), aNumber())).reason).toBe('NOT_FAMILY');
    expect((await invite(me, g, '98765 43210')).reason).toBe('PHONE_NEEDS_COUNTRY_CODE');
    expect((await invite(me, g, null)).reason).toBe('PHONE_NEEDS_COUNTRY_CODE');
    expect((await invite(me, g, me.phone)).reason).toBe('SELF');
  });

  it('makes one waiting invite for a number nobody holds, and says nothing more', async () => {
    const me = await account();
    const g = await group('home', me);
    const number = aNumber();
    const first = await invite(me, g, number);
    expect(first).toMatchObject({ ok: true, on_waves: false, already_invited: false });
    expect(first.invite_id).toBeTruthy();
    const again = await invite(me, g, number.replace('+44', '+44 '));
    expect(again).toMatchObject({ ok: true, already_invited: true, invite_id: first.invite_id });
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM family_invites WHERE group_id = $1`,
      [g],
    );
    expect(rows[0].n).toBe(1);
  });

  it('tells the holder of a verified number, and says they are on Waves only if findable', async () => {
    const me = await account();
    const g = await group('home', me);
    const findable = await account();
    const hidden = await account({ findable: false });

    expect(await invite(me, g, findable.phone)).toMatchObject({ ok: true, on_waves: true });
    expect(await invite(me, g, hidden.phone)).toMatchObject({ ok: true, on_waves: false });

    for (const who of [findable, hidden]) {
      const { rows } = await client.query(
        `SELECT 1 FROM notifications WHERE profile_id = $1 AND group_id = $2`,
        [who.id, g],
      );
      expect(rows).toHaveLength(1);
      expect(await myInvites(who)).toHaveLength(1);
    }
  });

  it('never notifies or lists an invite for an unproved number', async () => {
    const me = await account();
    const g = await group('home', me);
    const unproved = await account({ confirmed: false });
    expect(await invite(me, g, unproved.phone)).toMatchObject({ ok: true, on_waves: false });
    expect(await myInvites(unproved)).toHaveLength(0);
    const { rows } = await client.query(`SELECT 1 FROM notifications WHERE profile_id = $1`, [
      unproved.id,
    ]);
    expect(rows).toHaveLength(0);
  });

  it('answers already_member for somebody already in the family', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    await member(g, them.id);
    expect(await invite(me, g, them.phone)).toMatchObject({ ok: true, already_member: true });
  });

  it('holds a couple to two people, counting a waiting invite', async () => {
    const me = await account();
    const g = await group('couple', me);
    expect(await invite(me, g, aNumber())).toMatchObject({ ok: true });
    expect((await invite(me, g, aNumber())).reason).toBe('COUPLE_FULL');
  });

  it('limits how many numbers a group can be waiting on', async () => {
    const me = await account();
    const g = await group('home', me);
    for (let i = 0; i < 20; i += 1) expect((await invite(me, g, aNumber())).ok).toBe(true);
    expect((await invite(me, g, aNumber())).reason).toBe('TOO_MANY_PENDING');
  });
});

describe('answering an invite', () => {
  it('joins the holder of the number, once', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    const { invite_id } = await invite(me, g, them.phone);

    expect(await answer(them, invite_id!, true)).toMatchObject({ ok: true, group_id: g });
    expect(await isLiveMember(g, them.id)).toBe(true);
    expect((await answer(them, invite_id!, true)).reason).toBe('NOT_PENDING');
    expect(await myInvites(them)).toHaveLength(0);
  });

  it('is only for the holder of that verified number', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    const { invite_id } = await invite(me, g, them.phone);
    expect((await answer(await account(), invite_id!, true)).reason).toBe('NOT_YOURS');
    expect((await answer(await account({ confirmed: false }), invite_id!, true)).reason).toBe(
      'PHONE_REQUIRED',
    );
    expect(await isLiveMember(g, them.id)).toBe(false);
  });

  it('lets somebody who signs up later on that number join', async () => {
    const me = await account();
    const g = await group('home', me);
    const number = aNumber();
    const { invite_id } = await invite(me, g, number);
    const newcomer = await account({ phone: number });
    expect((await myInvites(newcomer)).map((row) => row.id)).toEqual([invite_id]);
    expect(await answer(newcomer, invite_id!, true)).toMatchObject({ ok: true });
    expect(await isLiveMember(g, newcomer.id)).toBe(true);
  });

  it('declines without joining', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    const { invite_id } = await invite(me, g, them.phone);
    expect(await answer(them, invite_id!, false)).toMatchObject({ ok: true });
    expect(await isLiveMember(g, them.id)).toBe(false);
    const { rows } = await client.query(`SELECT status FROM family_invites WHERE id = $1`, [
      invite_id,
    ]);
    expect(rows[0].status).toBe('declined');
  });

  it('keeps the couple cap', async () => {
    const me = await account();
    const g = await group('couple', me);
    const partner = await account();
    const { invite_id } = await invite(me, g, partner.phone);
    // Somebody else took the second place by another door meanwhile.
    await member(g, (await account()).id);
    expect((await answer(partner, invite_id!, true)).reason).toBe('COUPLE_FULL');
    expect(await isLiveMember(g, partner.id)).toBe(false);
  });

  it('does not undo a removal made after the invite', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    const row = await member(g, them.id);
    const { invite_id } = await invite(me, g, aNumber());
    await client.query(`UPDATE family_invites SET phone = $1 WHERE id = $2`, [
      them.phone,
      invite_id,
    ]);
    await client.query(
      `UPDATE group_members SET left_at = now() + interval '1 second', removed_at = now() + interval '1 second' WHERE id = $1`,
      [row],
    );
    expect((await answer(them, invite_id!, true)).reason).toBe('REMOVED');
  });
});

describe('a group’s waiting invites', () => {
  it('are listed to members only, and any member may take one back', async () => {
    const me = await account();
    const g = await group('home', me);
    const them = await account();
    const { invite_id } = await invite(me, g, them.phone);

    await as(me);
    const listed = await client.query(`SELECT * FROM public.waves_group_family_invites($1)`, [g]);
    expect(listed.rows.map((row) => row.phone)).toEqual([them.phone]);

    const outsider = await account();
    await as(outsider);
    expect(
      (await client.query(`SELECT * FROM public.waves_group_family_invites($1)`, [g])).rows,
    ).toHaveLength(0);
    const refused = await client.query(`SELECT public.waves_cancel_family_invite($1) AS v`, [
      invite_id,
    ]);
    expect(refused.rows[0].v.reason).toBe('NOT_A_MEMBER');

    await as(me);
    const cancelled = await client.query(`SELECT public.waves_cancel_family_invite($1) AS v`, [
      invite_id,
    ]);
    expect(cancelled.rows[0].v.ok).toBe(true);
    expect((await answer(them, invite_id!, true)).reason).toBe('NOT_PENDING');
  });

  it('are not reachable by the anon or authenticated roles directly', async () => {
    const { rows } = await client.query(
      `SELECT has_table_privilege('authenticated', 'public.family_invites', 'SELECT') AS a,
              has_table_privilege('anon', 'public.family_invites', 'SELECT') AS b,
              has_function_privilege('anon', 'public.waves_invite_family_by_phone(uuid, text)', 'EXECUTE') AS c,
              has_function_privilege('authenticated', 'public.waves_has_verified_phone(uuid)', 'EXECUTE') AS d`,
    );
    expect(rows[0]).toEqual({ a: false, b: false, c: false, d: false });
  });
});

describe('changing a number waits a week', () => {
  async function withGuard(): Promise<void> {
    await client.query(`DROP TRIGGER IF EXISTS waves_contact_relink_guard ON auth.users`);
    await client.query(`
      CREATE TRIGGER waves_contact_relink_guard
        BEFORE UPDATE ON auth.users
        FOR EACH ROW
        WHEN (NEW.phone IS DISTINCT FROM OLD.phone
           OR NEW.email IS DISTINCT FROM OLD.email
           OR NEW.phone_change IS DISTINCT FROM OLD.phone_change
           OR NEW.email_change IS DISTINCT FROM OLD.email_change)
        EXECUTE FUNCTION public.waves_contact_relink_guard()
    `);
  }

  it('refuses swapping a number confirmed less than a week ago, either way it is written', async () => {
    await withGuard();
    const fresh = await account({ confirmedAt: daysAgo(2) });
    const other = aNumber().slice(1);
    expect(
      await raises(`UPDATE auth.users SET phone = $1 WHERE id = $2`, [other, fresh.id]),
    ).toMatch(/CONTACT_CHANGE_TOO_SOON/);
    expect(
      await raises(`UPDATE auth.users SET phone_change = $1 WHERE id = $2`, [other, fresh.id]),
    ).toMatch(/CONTACT_CHANGE_TOO_SOON/);
  });

  it('allows it after the week, and never stops the same number or a first number', async () => {
    await withGuard();
    const settled = await account({ confirmedAt: daysAgo(8) });
    await client.query(`UPDATE auth.users SET phone = $1 WHERE id = $2`, [
      aNumber().slice(1),
      settled.id,
    ]);
    const fresh = await account({ confirmedAt: daysAgo(1) });
    await client.query(`UPDATE auth.users SET phone = $1 WHERE id = $2`, [
      fresh.phone!.slice(1),
      fresh.id,
    ]);
    const none = await account({ phone: null });
    await client.query(`UPDATE auth.users SET phone = $1 WHERE id = $2`, [
      aNumber().slice(1),
      none.id,
    ]);
  });
});
