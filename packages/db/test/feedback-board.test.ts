/**
 * The public feedback board: who may read, who may write, and that the counts
 * and the trending order come out right. Everything runs inside a rolled-back
 * transaction as the role the website would use.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { asRole, connect, expectDenied } from './helpers';

let client: Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client.end();
});

async function profile(name: string): Promise<string> {
  const id = randomUUID();
  await client.query(`INSERT INTO profiles (id, display_name) VALUES ($1, $2)`, [id, name]);
  return id;
}

const as = <T>(id: string | null, run: () => Promise<T>) =>
  id
    ? asRole(client, 'authenticated', { sub: id, role: 'authenticated' }, run)
    : asRole(client, 'anon', { role: 'anon' }, run);

async function create(title = 'Dark mode', category = 'feature'): Promise<string> {
  const { rows } = await client.query(`SELECT public.waves_feedback_create($1, 'body', $2) AS id`, [
    title,
    category,
  ]);
  return rows[0].id as string;
}

describe('feedback board', () => {
  it('lets anyone read but only a signed-in person write', async () => {
    const ann = await profile('Ann Lee');
    await as(ann, async () => {
      await create('Dark mode');
    });
    await as(null, async () => {
      const { rows } = await client.query(`SELECT public.waves_feedback_list('new') AS r`);
      expect(rows[0].r.items.length).toBeGreaterThanOrEqual(0);
      expect(await expectDenied(create())).toMatch(/permission denied/);
      await client.query('ROLLBACK').catch(() => undefined);
    });
  });

  it('refuses a guest session', async () => {
    const guest = await profile('Guest');
    await asRole(
      client,
      'authenticated',
      { sub: guest, role: 'authenticated', is_anonymous: true },
      async () => {
        expect(await expectDenied(create())).toMatch(/sign_in_required/);
      },
    );
  });

  it('counts votes (toggle) and comments, and shows first names only', async () => {
    const ann = await profile('Ann Lee');
    const bob = await profile('Bob Stone');
    await client.query('BEGIN');
    try {
      await client.query(`SET LOCAL ROLE authenticated`);
      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: ann }),
      ]);
      const id = await create('Offline export');
      let { rows } = await client.query(`SELECT public.waves_feedback_get($1) AS r`, [id]);
      expect(rows[0].r.post).toMatchObject({ vote_count: 1, author: 'Ann', mine: true });

      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify({ sub: bob }),
      ]);
      ({ rows } = await client.query(`SELECT public.waves_feedback_vote($1) AS r`, [id]));
      expect(rows[0].r).toEqual({ voted: true, vote_count: 2 });
      ({ rows } = await client.query(`SELECT public.waves_feedback_vote($1) AS r`, [id]));
      expect(rows[0].r).toEqual({ voted: false, vote_count: 1 });
      await client.query(`SELECT public.waves_feedback_comment($1, 'me too')`, [id]);
      ({ rows } = await client.query(`SELECT public.waves_feedback_get($1) AS r`, [id]));
      expect(rows[0].r.post).toMatchObject({ comment_count: 1, mine: false });
      expect(rows[0].r.comments[0]).toMatchObject({ author: 'Bob', mine: true });
      // Bob cannot delete Ann's post.
      ({ rows } = await client.query(`SELECT public.waves_feedback_delete_post($1) AS ok`, [id]));
      expect(rows[0].ok).toBe(false);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('rejects bad input and a sixth post in a day', async () => {
    const ann = await profile('Ann');
    await as(ann, async () => {
      for (const sql of [
        `SELECT public.waves_feedback_create('', 'x', 'feature')`,
        `SELECT public.waves_feedback_create(repeat('a', 121), 'x', 'feature')`,
        `SELECT public.waves_feedback_create('t', repeat('a', 4001), 'feature')`,
        `SELECT public.waves_feedback_create('t', 'x', 'nonsense')`,
      ]) {
        await client.query('SAVEPOINT s');
        expect(await expectDenied(client.query(sql))).toMatch(/invalid_input|check/);
        await client.query('ROLLBACK TO s');
      }
      for (let i = 0; i < 5; i += 1) await create(`Idea ${i}`);
      expect(await expectDenied(create('Sixth'))).toMatch(/rate_limited/);
    });
  });

  it('orders by top, new and trending', async () => {
    const ann = await profile('Ann');
    await client.query('BEGIN');
    try {
      const mk = async (title: string, votes: number, hoursOld: number) => {
        const { rows } = await client.query(
          `INSERT INTO feedback_posts (author_id, title, vote_count, created_at)
           VALUES ($1, $2, $3, now() - make_interval(hours => $4)) RETURNING id`,
          [ann, title, votes, hoursOld],
        );
        return rows[0].id as string;
      };
      await mk('old-popular', 40, 24 * 30);
      await mk('new-some', 6, 2);
      await mk('newest-none', 0, 0);
      await client.query(`SET LOCAL ROLE anon`);
      const titles = async (sort: string) => {
        const { rows } = await client.query(
          `SELECT public.waves_feedback_list($1, NULL, NULL, NULL, 50, 0) AS r`,
          [sort],
        );
        return (rows[0].r.items as { title: string }[]).map((i) => i.title);
      };
      expect(await titles('top')).toEqual(['old-popular', 'new-some', 'newest-none']);
      expect(await titles('new')).toEqual(['newest-none', 'new-some', 'old-popular']);
      expect((await titles('trending'))[0]).toBe('new-some');
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('keeps status and the changelog to the service role', async () => {
    const ann = await profile('Ann');
    await as(ann, async () => {
      const id = await create();
      expect(
        await expectDenied(
          client.query(`SELECT public.waves_admin_feedback_set_status($1, 'shipped')`, [id]),
        ),
      ).toMatch(/permission denied/);
    });
    await as(null, async () => {
      expect(
        await expectDenied(
          client.query(`SELECT public.waves_admin_changelog_delete($1)`, [randomUUID()]),
        ),
      ).toMatch(/permission denied/);
    });
    await asRole(client, 'service_role', {}, async () => {
      const { rows } = await client.query(
        `SELECT public.waves_admin_changelog_put(NULL, 'Voice fixes', '- faster', NULL, '{}') AS id`,
      );
      const { rows: list } = await client.query(`SELECT public.waves_changelog_list(10, 0) AS r`);
      expect(list[0].r.items.some((e: { id: string }) => e.id === rows[0].id)).toBe(true);
    });
  });

  it('has RLS on and no direct table access for anon or signed-in callers', async () => {
    const { rows } = await client.query(
      `SELECT relname, relrowsecurity FROM pg_class
        WHERE relname IN ('feedback_posts','feedback_votes','feedback_comments','changelog_entries') ORDER BY 1`,
    );
    expect(rows.every((r) => r.relrowsecurity)).toBe(true);
    await as(null, async () => {
      expect(await expectDenied(client.query(`SELECT * FROM public.feedback_posts`))).toMatch(
        /permission denied/,
      );
    });
  });
});
