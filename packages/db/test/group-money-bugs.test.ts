/**
 * Three open group money bugs (docs/research/feature-gap-2026-12/groups-money-bugs.md):
 *
 *   B-242  the last admin leaves, or deletes their account: somebody takes over
 *   B-368  "paid 40 of 100" takes its total from the plan transfer the payer tapped
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { addEqualSplitExpense, connect, expectDenied, seedGroup } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client.end();
});

async function as<T>(profileId: string, run: () => Promise<T>): Promise<T> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  await client.query('SET ROLE authenticated');
  try {
    return await run();
  } finally {
    await client.query('RESET ROLE');
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

const roleOf = async (memberId: string): Promise<string> => {
  const { rows } = await client.query(
    `SELECT role::text AS role FROM group_members WHERE id = $1`,
    [memberId],
  );
  return rows[0].role as string;
};

describe('B-242: the last admin leaving hands the group to somebody', () => {
  it('promotes the longest-standing live member when the only admin leaves', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    // Member 2 has been here longest of the two who stay.
    await client.query(
      `UPDATE group_members SET created_at = now() - interval '2 days' WHERE id = $1`,
      [g.memberIds[2]],
    );
    await as(g.profileIds[0] as string, async () => {
      await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
        g.memberIds[0],
      ]);
    });
    expect(await roleOf(g.memberIds[2] as string)).toBe('admin');
    expect(await roleOf(g.memberIds[1] as string)).toBe('member');
  });

  it('promotes somebody when the only admin deletes their account', async () => {
    const g = await seedGroup(client, { memberCount: 2 });
    await as(g.profileIds[0] as string, async () => {
      await client.query(`SELECT waves_delete_my_account(NULL)`);
    });
    expect(await roleOf(g.memberIds[1] as string)).toBe('admin');
  });

  it('skips a member who already left and a ghost who has no account', async () => {
    const g = await seedGroup(client, { memberCount: 3, ghostCount: 1 });
    await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [g.memberIds[1]]);
    await as(g.profileIds[0] as string, async () => {
      await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
        g.memberIds[0],
      ]);
    });
    expect(await roleOf(g.memberIds[2] as string)).toBe('admin');
    expect(await roleOf(g.memberIds[3] as string)).toBe('member'); // the ghost
  });

  it('promotes nobody when another admin is still here', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await client.query(`UPDATE group_members SET role = 'admin' WHERE id = $1`, [g.memberIds[1]]);
    await as(g.profileIds[0] as string, async () => {
      await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
        g.memberIds[0],
      ]);
    });
    expect(await roleOf(g.memberIds[2] as string)).toBe('member');
  });

  it('lets the only member leave: nothing to promote, nothing refused', async () => {
    const g = await seedGroup(client, { memberCount: 1 });
    await as(g.profileIds[0] as string, async () => {
      await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
        g.memberIds[0],
      ]);
    });
    const { rows } = await client.query(`SELECT left_at FROM group_members WHERE id = $1`, [
      g.memberIds[0],
    ]);
    expect(rows[0].left_at).not.toBeNull();
  });

  it('two admins leaving at the same moment still leave one admin behind', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await client.query(`UPDATE group_members SET role = 'admin' WHERE id = $1`, [g.memberIds[1]]);
    const other = await connect();
    try {
      const leave = async (c: Client, profileId: string, memberId: string) => {
        await c.query('BEGIN');
        await c.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
          JSON.stringify({ sub: profileId, role: 'authenticated' }),
        ]);
        await c.query('SET LOCAL ROLE authenticated');
        await c.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [memberId]);
      };
      await leave(client, g.profileIds[0] as string, g.memberIds[0] as string);
      // The second exit starts while the first is uncommitted; its trigger waits on the group lock.
      const second = (async () => {
        await leave(other, g.profileIds[1] as string, g.memberIds[1] as string);
        await other.query('COMMIT');
      })();
      await new Promise((resolve) => setTimeout(resolve, 300));
      await client.query('COMMIT');
      await second;
    } finally {
      await other.end();
    }
    expect(await roleOf(g.memberIds[2] as string)).toBe('admin');
  });

  it('never hands a company to its longest-standing crew member', async () => {
    const g = await seedGroup(client, { memberCount: 2 });
    // The type is immutable by trigger; the test makes it a company the way a seed would.
    await client.query('BEGIN');
    await client.query(`SET LOCAL session_replication_role = replica`);
    await client.query(`UPDATE groups SET type = 'company' WHERE id = $1`, [g.groupId]);
    await client.query('COMMIT');
    // Deleting the account would erase the login; leaving is already refused for a company's last
    // owner, and so is erasing it while someone else is still in the company (LAST_OWNER_COMPANY).
    // Either way nobody is promoted: the crew member stays crew.
    const refused = await expectDenied(
      as(g.profileIds[0] as string, async () => {
        await client.query(`SELECT waves_delete_my_account(NULL)`);
      }),
    );
    expect(refused).toMatch(/LAST_OWNER_COMPANY/);
    expect(await roleOf(g.memberIds[1] as string)).toBe('member');
    expect(await roleOf(g.memberIds[0] as string)).toBe('admin');
  });

  it('does nothing when an ordinary member leaves', async () => {
    const g = await seedGroup(client, { memberCount: 3 });
    await as(g.profileIds[2] as string, async () => {
      await client.query(`UPDATE group_members SET left_at = now() WHERE id = $1`, [
        g.memberIds[2],
      ]);
    });
    expect(await roleOf(g.memberIds[1] as string)).toBe('member');
  });
});

async function recordAs(profileId: string, args: unknown[], owed?: number): Promise<string> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  try {
    const { rows } = await client.query(
      owed === undefined
        ? `SELECT waves_record_settlement($1, $2, $3, $4, 'upi', 'INR', NULL, '[]'::jsonb, $5, 'upi') AS id`
        : `SELECT waves_record_settlement($1, $2, $3, $4, 'upi', 'INR', NULL, '[]'::jsonb, $5, 'upi', NULL, $6) AS id`,
      owed === undefined ? args : [...args, owed],
    );
    return rows[0].id as string;
  } finally {
    await client.query(`SELECT set_config('request.jwt.claims', '', false)`);
  }
}

describe('B-368: the part-payment notice uses the transfer the payer tapped', () => {
  async function chain() {
    // a owes b 100 and b owes c 100; simplified, a pays c 100 with no direct debt a -> c.
    const g = await seedGroup(client, { memberCount: 3 });
    const [a, b, c] = g.memberIds as [string, string, string];
    await addEqualSplitExpense(client, {
      groupId: g.groupId,
      payers: { [b]: 20_000n },
      participants: [a, b],
      amount: 20_000n,
    });
    await addEqualSplitExpense(client, {
      groupId: g.groupId,
      payers: { [c]: 20_000n },
      participants: [b, c],
      amount: 20_000n,
    });
    return { g, a, c, payer: g.profileIds[0] as string };
  }
  const noticeOwed = async (groupId: string): Promise<string | undefined> => {
    const { rows } = await client.query(
      `SELECT payload FROM activity_log WHERE group_id = $1 AND verb = 'settled' ORDER BY created_at DESC LIMIT 1`,
      [groupId],
    );
    return rows[0].payload.owed as string | undefined;
  };

  it('says "of 10,000" for a 4,000 part of a simplified transfer with no direct debt', async () => {
    const { g, a, c, payer } = await chain();
    await recordAs(payer, [g.groupId, a, c, 4_000, randomUUID()], 10_000);
    expect(await noticeOwed(g.groupId)).toBe('10000');
  });

  it('without p_owed (an old app) the notice is the pairwise one, here none', async () => {
    const { g, a, c, payer } = await chain();
    await recordAs(payer, [g.groupId, a, c, 4_000, randomUUID()]);
    expect(await noticeOwed(g.groupId)).toBeUndefined();
  });

  it('a payment in full of the tapped transfer carries no owed', async () => {
    const { g, a, c, payer } = await chain();
    await recordAs(payer, [g.groupId, a, c, 10_000, randomUUID()], 10_000);
    expect(await noticeOwed(g.groupId)).toBeUndefined();
  });

  it('a forged figure is capped at what the payer owes in all, and never below the payment', async () => {
    const { g, a, c, payer } = await chain();
    await recordAs(payer, [g.groupId, a, c, 4_000, randomUUID()], 9_999_999_999);
    expect(await noticeOwed(g.groupId)).toBe('10000');
    await recordAs(payer, [g.groupId, a, c, 5_000, randomUUID()], 1);
    expect(await noticeOwed(g.groupId)).toBeUndefined();
  });

  it("somebody else's debts never inflate the notice: a payer who owes nothing gets none", async () => {
    const { g, a, c } = await chain();
    // c owes nobody, so a big p_owed from c has nothing to be bounded by.
    await recordAs(g.profileIds[2] as string, [g.groupId, c, a, 4_000, randomUUID()], 9_999_999);
    expect(await noticeOwed(g.groupId)).toBeUndefined();
  });

  it('only the 12-argument function exists, so no named call is ambiguous', async () => {
    const { rows } = await client.query(
      `SELECT pronargs FROM pg_proc WHERE proname = 'waves_record_settlement'`,
    );
    expect(rows.map((row) => row.pronargs)).toEqual([12]);
  });
});
