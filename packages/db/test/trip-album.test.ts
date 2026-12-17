/**
 * Group Photos (docs/group-photos.md), built on the revived trip album.
 *
 * Anybody in the group adds a photo or a PDF and links or unlinks it to any
 * number of the group's bills; only whoever added it, or a group admin, edits
 * the caption, replaces the image or deletes it. Company groups are refused.
 * Never money: the same boundaries as the plan, one table over.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import {
  addEqualSplitExpense,
  connect,
  expectDenied,
  seedGroup,
  type SeededGroup,
} from './helpers';

let client: Client;
/** profileIds[0] is the admin, [1] and [2] plain members. */
let group: SeededGroup;
let other: SeededGroup;
let company: SeededGroup;
let billA: string;
let billB: string;
let foreignBill: string;

const ADMIN = () => group.profileIds[0] as string;
const ADDER = () => group.profileIds[1] as string;
const BYSTANDER = () => group.profileIds[2] as string;

beforeAll(async () => {
  client = await connect();
  group = await seedGroup(client, { memberCount: 3, name: 'Goa' });
  other = await seedGroup(client, { memberCount: 1, name: 'Elsewhere' });
  // A group's type is fixed once made, so the company is made as one.
  company = await seedGroup(client, { memberCount: 1, name: 'Acme' });
  await client.query('DELETE FROM groups WHERE id = $1', [company.groupId]);
  company.groupId = randomUUID();
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency, country_code, created_by)
     VALUES ($1, 'Acme', 'company', 'INR', 'IN', $2)`,
    [company.groupId, company.profileIds[0]],
  );
  await client.query(
    `INSERT INTO group_members (id, group_id, profile_id, role) VALUES ($1, $2, $3, 'admin')`,
    [company.memberIds[0], company.groupId, company.profileIds[0]],
  );

  const members = group.memberIds as [string, string, string];
  billA = (
    await addEqualSplitExpense(client, {
      groupId: group.groupId,
      payers: { [members[0]]: 1000n },
      participants: members,
      amount: 1000n,
      description: 'Dinner at Ramiro',
    })
  ).expenseId;
  billB = (
    await addEqualSplitExpense(client, {
      groupId: group.groupId,
      payers: { [members[1]]: 600n },
      participants: members,
      amount: 600n,
      description: 'Tram passes',
    })
  ).expenseId;
  foreignBill = (
    await addEqualSplitExpense(client, {
      groupId: other.groupId,
      payers: { [other.memberIds[0] as string]: 500n },
      participants: [other.memberIds[0] as string],
      amount: 500n,
      description: 'Theirs',
    })
  ).expenseId;
});

afterAll(async () => {
  await client.end();
});

beforeEach(async () => {
  await client.query(`DELETE FROM trip_photo_links WHERE group_id = $1`, [group.groupId]);
  await client.query(`DELETE FROM trip_photos WHERE group_id = $1`, [group.groupId]);
});

/** Run as somebody, and commit — half these tests assert on what is still there. */
async function as<T>(profileId: string, run: () => Promise<T>): Promise<T> {
  await client.query(`SELECT set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify({ sub: profileId, role: 'authenticated' }),
  ]);
  await client.query('SET ROLE authenticated');
  try {
    return await run();
  } finally {
    await client.query('RESET ROLE');
  }
}

async function newOutsider(): Promise<string> {
  const id = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'Mallory', 'INR')`,
    [id],
  );
  return id;
}

/** group, path, then optional photo_id / expense_id / content type. */
const add = (
  path: string,
  options: {
    photoId?: string | null;
    expenseId?: string | null;
    type?: string;
    groupId?: string;
  } = {},
) =>
  client.query(`SELECT waves_add_trip_photo($1, $2, $3, $4, NULL, NULL, $5) AS id`, [
    options.groupId ?? group.groupId,
    path,
    options.photoId ?? null,
    options.expenseId ?? null,
    options.type ?? 'image/webp',
  ]);

/** A photo added by `profileId` (default: a plain member), its id. */
async function seedPhoto(profileId = ADDER(), name = 'keep.webp'): Promise<string> {
  return as(profileId, async () => {
    const { rows } = await add(`${group.groupId}/${name}`);
    return String(rows[0].id);
  });
}

async function liveLinks(photoId: string): Promise<string[]> {
  const { rows } = await client.query(
    `SELECT expense_id FROM trip_photo_links WHERE photo_id = $1 AND deleted_at IS NULL ORDER BY expense_id`,
    [photoId],
  );
  return rows.map((r) => String(r.expense_id));
}

describe('adding to the Photos tab', () => {
  it('records who added it, from the session rather than an argument', async () => {
    const id = await seedPhoto(ADDER(), 'a.webp');
    const { rows } = await client.query(
      `SELECT created_by, storage_path, content_type FROM trip_photos WHERE id = $1`,
      [id],
    );
    expect(rows[0].created_by).toBe(group.memberIds[1]);
    expect(rows[0].storage_path).toBe(`${group.groupId}/a.webp`);
    expect(rows[0].content_type).toBe('image/webp');
  });

  it('takes a PDF bill as a document', async () => {
    const id = await as(ADDER(), async () => {
      const { rows } = await add(`${group.groupId}/bill.pdf`, { type: 'application/pdf' });
      return String(rows[0].id);
    });
    const { rows } = await client.query(`SELECT content_type FROM trip_photos WHERE id = $1`, [id]);
    expect(rows[0].content_type).toBe('application/pdf');
  });

  it.each(['video/mp4', 'image/svg+xml', 'text/html'])('refuses %s', async (type) => {
    await as(ADDER(), async () => {
      const message = await expectDenied(add(`${group.groupId}/clip`, { type }));
      expect(message).toMatch(/BAD_CONTENT_TYPE/);
    });
  });

  it('refuses a photo with no stored image', async () => {
    await as(ADDER(), async () => {
      expect(await expectDenied(add('   '))).toMatch(/INVALID_PATH/);
    });
  });

  it('refuses a path outside the group, so a row cannot point at bytes its members cannot read', async () => {
    await as(ADDER(), async () => {
      expect(await expectDenied(add(`${other.groupId}/x.webp`))).toMatch(/INVALID_PATH/);
      expect(await expectDenied(add(`${group.groupId}/../${other.groupId}/x.webp`))).toMatch(
        /INVALID_PATH/,
      );
    });
  });

  it('refuses somebody who is not in the group', async () => {
    const outsider = await newOutsider();
    await as(outsider, async () => {
      expect(await expectDenied(add(`${group.groupId}/sneak.webp`))).toMatch(/NOT_A_MEMBER/);
    });
  });

  it('refuses a company group, which keeps its pictures in Files', async () => {
    await as(company.profileIds[0] as string, async () => {
      const message = await expectDenied(
        add(`${company.groupId}/x.webp`, { groupId: company.groupId }),
      );
      expect(message).toMatch(/COMPANY_GROUP/);
    });
  });

  it('returns the same row when a create is replayed', async () => {
    const photoId = randomUUID();
    await as(ADDER(), async () => {
      const first = await add(`${group.groupId}/b.webp`, { photoId });
      const second = await add(`${group.groupId}/b.webp`, { photoId });
      expect(String(second.rows[0].id)).toBe(String(first.rows[0].id));
    });
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM trip_photos WHERE id = $1`,
      [photoId],
    );
    expect(rows[0].n).toBe(1);
  });

  it('lands already linked when added from a bill', async () => {
    const id = await as(ADDER(), async () => {
      const { rows } = await add(`${group.groupId}/c.webp`, { expenseId: billA });
      return String(rows[0].id);
    });
    expect(await liveLinks(id)).toEqual([billA]);
  });

  it('refuses to pin a photo to an expense from another group', async () => {
    // Otherwise a photo could pin to a stranger's bill and leak its description
    // through the join the app makes.
    await as(ADDER(), async () => {
      const message = await expectDenied(
        add(`${group.groupId}/c.webp`, { expenseId: foreignBill }),
      );
      expect(message).toMatch(/UNKNOWN_EXPENSE/);
    });
  });
});

describe('linking a photo to bills', () => {
  const link = (photoId: string, expenseId: string) =>
    client.query(`SELECT waves_link_trip_photo($1, $2)`, [photoId, expenseId]);
  const unlink = (photoId: string, expenseId: string) =>
    client.query(`SELECT waves_unlink_trip_photo($1, $2)`, [photoId, expenseId]);

  it('lets any member put one photo on several bills, without copying it', async () => {
    const id = await seedPhoto(ADDER());
    await as(BYSTANDER(), async () => {
      await link(id, billA);
      await link(id, billB);
      await link(id, billA); // twice is a no-op
    });
    expect(await liveLinks(id)).toEqual([billA, billB].sort());
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM trip_photos WHERE group_id = $1`,
      [group.groupId],
    );
    expect(rows[0].n).toBe(1);
  });

  it('unlinks as a tombstone, keeps the photo, and re-links the same row', async () => {
    const id = await seedPhoto(ADDER());
    await as(BYSTANDER(), async () => {
      await link(id, billA);
      await unlink(id, billA);
      await unlink(id, billA); // twice is a no-op
    });
    expect(await liveLinks(id)).toEqual([]);
    const { rows: photo } = await client.query(`SELECT deleted_at FROM trip_photos WHERE id = $1`, [
      id,
    ]);
    expect(photo[0].deleted_at).toBeNull();

    await as(BYSTANDER(), () => link(id, billA));
    const { rows } = await client.query(
      `SELECT count(*)::int AS n FROM trip_photo_links WHERE photo_id = $1`,
      [id],
    );
    expect(rows[0].n).toBe(1);
    expect(await liveLinks(id)).toEqual([billA]);
  });

  it('refuses a bill from another group', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADDER(), async () => {
      expect(await expectDenied(link(id, foreignBill))).toMatch(/UNKNOWN_EXPENSE/);
    });
  });

  it('refuses a member of another group linking this group’s photo', async () => {
    const id = await seedPhoto(ADDER());
    await as(other.profileIds[0] as string, async () => {
      expect(await expectDenied(link(id, foreignBill))).toMatch(/NOT_A_MEMBER/);
      expect(await expectDenied(unlink(id, billA))).toMatch(/NOT_A_MEMBER/);
    });
  });

  it('refuses linking a deleted photo', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADDER(), () => client.query(`SELECT waves_remove_trip_photo($1)`, [id]));
    await as(BYSTANDER(), async () => {
      expect(await expectDenied(link(id, billA))).toMatch(/UNKNOWN_PHOTO/);
    });
  });
});

describe('caption, replace and delete: the uploader or an admin', () => {
  const caption = (id: string, text: string | null) =>
    client.query(`SELECT waves_set_trip_photo_caption($1, $2)`, [id, text]);
  const replace = (id: string, path: string, type = 'image/webp') =>
    client.query(`SELECT waves_replace_trip_photo_image($1, $2, $3) AS old`, [id, path, type]);
  const remove = (id: string) => client.query(`SELECT waves_remove_trip_photo($1)`, [id]);

  it('lets the uploader caption, replace and delete', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADDER(), async () => {
      await caption(id, '  The view  ');
      const { rows } = await replace(id, `${group.groupId}/better.pdf`, 'application/pdf');
      expect(rows[0].old).toBe(`${group.groupId}/keep.webp`);
    });
    const { rows } = await client.query(
      `SELECT caption, storage_path, content_type FROM trip_photos WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toMatchObject({
      caption: 'The view',
      storage_path: `${group.groupId}/better.pdf`,
      content_type: 'application/pdf',
    });
    await as(ADDER(), () => remove(id));
    const { rows: gone } = await client.query(`SELECT deleted_at FROM trip_photos WHERE id = $1`, [
      id,
    ]);
    expect(gone[0].deleted_at).not.toBeNull();
  });

  it('refuses another plain member caption, replace or delete', async () => {
    const id = await seedPhoto(ADDER());
    await as(BYSTANDER(), async () => {
      expect(await expectDenied(caption(id, 'mine now'))).toMatch(/NOT_ALLOWED/);
      expect(await expectDenied(replace(id, `${group.groupId}/swap.webp`))).toMatch(/NOT_ALLOWED/);
      expect(await expectDenied(remove(id))).toMatch(/NOT_ALLOWED/);
    });
    const { rows } = await client.query(
      `SELECT caption, storage_path, deleted_at FROM trip_photos WHERE id = $1`,
      [id],
    );
    expect(rows[0]).toMatchObject({
      caption: null,
      storage_path: `${group.groupId}/keep.webp`,
      deleted_at: null,
    });
  });

  it('lets a group admin caption, replace and delete a member’s photo', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADMIN(), async () => {
      await caption(id, 'Admin note');
      await replace(id, `${group.groupId}/admin.webp`);
      await remove(id);
    });
    const { rows } = await client.query(
      `SELECT caption, storage_path, deleted_at, created_by FROM trip_photos WHERE id = $1`,
      [id],
    );
    expect(rows[0].caption).toBe('Admin note');
    expect(rows[0].storage_path).toBe(`${group.groupId}/admin.webp`);
    expect(rows[0].deleted_at).not.toBeNull();
    // The admin did not become the uploader.
    expect(rows[0].created_by).toBe(group.memberIds[1]);
  });

  it('refuses a replacement that is a video or lives outside the group', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADDER(), async () => {
      expect(await expectDenied(replace(id, `${group.groupId}/clip.mp4`, 'video/mp4'))).toMatch(
        /BAD_CONTENT_TYPE/,
      );
      expect(await expectDenied(replace(id, `${other.groupId}/x.webp`))).toMatch(/INVALID_PATH/);
    });
  });

  it('deletes everywhere: the photo and every bill link, as tombstones that sync', async () => {
    const id = await seedPhoto(ADDER());
    await as(BYSTANDER(), async () => {
      await client.query(`SELECT waves_link_trip_photo($1, $2)`, [id, billA]);
      await client.query(`SELECT waves_link_trip_photo($1, $2)`, [id, billB]);
    });
    const seqAfterFirst = await as(ADDER(), async () => {
      await remove(id);
      const { rows } = await client.query(`SELECT updated_seq FROM trip_photos WHERE id = $1`, [
        id,
      ]);
      const seq = Number(rows[0].updated_seq);
      await remove(id); // no-op
      return seq;
    });
    const { rows } = await client.query(
      `SELECT deleted_at, updated_seq FROM trip_photos WHERE id = $1`,
      [id],
    );
    expect(rows[0].deleted_at).not.toBeNull();
    expect(Number(rows[0].updated_seq)).toBe(seqAfterFirst);
    expect(await liveLinks(id)).toEqual([]);
    const { rows: links } = await client.query(
      `SELECT count(*)::int AS n FROM trip_photo_links WHERE photo_id = $1`,
      [id],
    );
    expect(links[0].n).toBe(2);
  });

  it('treats removing a photo that never existed as nothing', async () => {
    await as(ADDER(), () => remove(randomUUID()));
  });

  it('refuses an outsider removing', async () => {
    const id = await seedPhoto(ADDER());
    const outsider = await newOutsider();
    await as(outsider, async () => {
      expect(await expectDenied(remove(id))).toMatch(/NOT_A_MEMBER/);
    });
  });
});

describe('the Photos tab is not a ledger', () => {
  it('is not writable directly, so created_by cannot be forged', async () => {
    const id = await seedPhoto(ADDER());
    await as(BYSTANDER(), async () => {
      const photo = await expectDenied(
        client.query(
          `INSERT INTO trip_photos (group_id, storage_path, created_by) VALUES ($1, $2, $3)`,
          [group.groupId, `${group.groupId}/forged.webp`, group.memberIds[0]],
        ),
      );
      expect(photo).toMatch(/permission denied/i);
      const link = await expectDenied(
        client.query(
          `INSERT INTO trip_photo_links (photo_id, expense_id, group_id) VALUES ($1, $2, $3)`,
          [id, billA, group.groupId],
        ),
      );
      expect(link).toMatch(/permission denied/i);
    });
  });

  it('is readable by everybody in the group, links included, and by nobody else', async () => {
    const id = await seedPhoto(ADDER());
    await as(ADDER(), () => client.query(`SELECT waves_link_trip_photo($1, $2)`, [id, billA]));
    const count = (profileId: string) =>
      as(profileId, async () => {
        const { rows } = await client.query(
          `SELECT (SELECT count(*)::int FROM trip_photos WHERE group_id = $1) AS photos,
                  (SELECT count(*)::int FROM trip_photo_links WHERE group_id = $1) AS links`,
          [group.groupId],
        );
        return rows[0] as { photos: number; links: number };
      });
    expect(await count(BYSTANDER())).toEqual({ photos: 1, links: 1 });
    expect(await count(other.profileIds[0] as string)).toEqual({ photos: 0, links: 0 });
  });

  it('gives anon nothing to read', async () => {
    await client.query('BEGIN');
    try {
      await client.query(`SELECT set_config('request.jwt.claims', '{"role":"anon"}', true)`);
      await client.query('SET LOCAL ROLE anon');
      const message = await expectDenied(client.query(`SELECT 1 FROM trip_photo_links LIMIT 1`));
      expect(message).toMatch(/permission denied/i);
    } finally {
      await client.query('ROLLBACK');
    }
    await client.query('BEGIN');
    try {
      await client.query('SET LOCAL ROLE anon');
      const message = await expectDenied(client.query(`SELECT 1 FROM trip_photos LIMIT 1`));
      expect(message).toMatch(/permission denied/i);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('changes nobody’s balance', async () => {
    const before = await client.query(
      `SELECT coalesce(sum(balance), 0)::text AS total FROM group_balances WHERE group_id = $1`,
      [group.groupId],
    );
    const id = await seedPhoto(ADDER(), 'nomoney.webp');
    await as(ADDER(), () => client.query(`SELECT waves_link_trip_photo($1, $2)`, [id, billA]));
    const after = await client.query(
      `SELECT coalesce(sum(balance), 0)::text AS total FROM group_balances WHERE group_id = $1`,
      [group.groupId],
    );
    expect(after.rows[0].total).toBe(before.rows[0].total);
  });
});

describe('free storage cap', () => {
  it('is 25 MB, and holds a free account to it', async () => {
    const { rows } = await client.query(`SELECT waves_free_storage_cap()::bigint AS cap`);
    expect(Number(rows[0].cap)).toBe(25 * 1024 * 1024);

    const p = await newOutsider();
    const reserve = (path: string, bytes: number) =>
      client.query(`SELECT waves_storage_reserve($1, NULL, 'avatars', $2, $3, 'image/webp')`, [
        p,
        `${p}/${path}`,
        bytes,
      ]);
    try {
      await reserve('a.webp', 25 * 1024 * 1024);
      expect(await expectDenied(reserve('b.webp', 1))).toMatch(/STORAGE_CAP/);
    } finally {
      await client.query(`DELETE FROM storage_objects WHERE owner_profile_id = $1`, [p]);
    }
  });

  it('holds a paid account at 2 GB', async () => {
    const { rows } = await client.query(`SELECT waves_paid_storage_cap()::bigint AS cap`);
    expect(Number(rows[0].cap)).toBe(2 * 1024 * 1024 * 1024);
  });
});
