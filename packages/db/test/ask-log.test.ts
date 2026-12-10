/**
 * ask_log (20270325090000): the Ask chat's masked conversation log.
 *
 * The grants are the boundary: a signed-in app may write and thumb a turn, nobody
 * but the service role may read, and nothing that identifies the person is stored.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { asRole, connect, expectDenied } from './helpers.js';

let client: Client;
beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client?.end();
});

const WRITE = `SELECT public.waves_ask_log_write($1, $2, $3, NULL, $4, $5, NULL, NULL, 'free', 'en', '9.9.9')`;
const user = () => ({ sub: randomUUID(), role: 'authenticated' });

describe('ask_log', () => {
  it('has no column that could name the person', async () => {
    const { rows } = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'ask_log'`,
    );
    const cols = rows.map((r) => r.column_name);
    expect(cols).toContain('chat_id');
    for (const c of cols) expect(c).not.toMatch(/profile|user|device|member|email|phone_?no/);
  });

  it.each(['anon', 'authenticated'])('%s cannot read the table or the admin RPCs', async (role) => {
    for (const sql of [
      `SELECT * FROM public.ask_log`,
      `SELECT public.waves_admin_ask_log(7, NULL, NULL, NULL, 100, 0)`,
      `SELECT public.waves_admin_ask_log_summary(7)`,
      `SELECT public.waves_ask_log_prune()`,
    ]) {
      await client.query('BEGIN');
      try {
        await client.query(`SET LOCAL ROLE ${role}`);
        await expectDenied(client.query(sql));
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });

  it('anon cannot write or give feedback', async () => {
    for (const sql of [
      `SELECT public.waves_ask_log_write('${randomUUID()}', 0, 'q', NULL, NULL, 'ai', NULL, NULL, NULL, NULL, NULL)`,
      `SELECT public.waves_ask_log_feedback('${randomUUID()}', 0, 'up')`,
    ]) {
      await client.query('BEGIN');
      try {
        await client.query('SET LOCAL ROLE anon');
        await expectDenied(client.query(sql));
      } finally {
        await client.query('ROLLBACK');
      }
    }
  });

  it('a signed-in write upserts by (chat, turn), keeps feedback, and the admin reads it', async () => {
    const chat = randomUUID();
    await client.query('BEGIN');
    try {
      await client.query(`SELECT set_config('request.jwt.claims', $1, true)`, [
        JSON.stringify(user()),
      ]);
      await client.query('SET LOCAL ROLE authenticated');
      await client.query(WRITE, [chat, 0, 'how much do I owe [person]?', 'owe_person', 'phone']);
      await client.query(`SELECT public.waves_ask_log_feedback($1, 0, 'down')`, [chat]);
      await client.query(WRITE, [chat, 0, 'How much do I owe [person]?', 'owe_person', 'phone']);
      await client.query(WRITE, [chat, 1, 'what is my tax on [amount]', null, 'no_match']);
      await client.query('SAVEPOINT bad_source');
      expect(await expectDenied(client.query(WRITE, [chat, 2, 'x', null, 'bogus']))).toMatch(
        /unknown source/,
      );
      await client.query('ROLLBACK TO SAVEPOINT bad_source');
      await client.query('RESET ROLE');
      await client.query('SET LOCAL ROLE service_role');

      const { rows } = await client.query(
        `SELECT public.waves_admin_ask_log(1, NULL, NULL, NULL, 500, 0) AS r`,
      );
      const mine = rows[0].r.rows.filter((r: { chat_id: string }) => r.chat_id === chat);
      expect(mine.map((r: { turn: number }) => r.turn)).toEqual([0, 1]);
      expect(mine[0].question).toBe('How much do I owe [person]?');
      expect(mine[0].feedback).toBe('down');

      const { rows: s } = await client.query(`SELECT public.waves_admin_ask_log_summary(1) AS s`);
      expect(s[0].s.top_unanswered.map((u: { question: string }) => u.question)).toContain(
        'what is my tax on [amount]',
      );
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('refuses a signed-out caller even with the role', async () => {
    const message = await asRole(client, 'authenticated', {}, () =>
      expectDenied(client.query(WRITE, [randomUUID(), 0, 'q', null, 'ai'])),
    );
    expect(message).toMatch(/not signed in/);
  });

  it('caps new turns per chat per minute', async () => {
    const chat = randomUUID();
    const message = await asRole(client, 'authenticated', user(), async () => {
      for (let turn = 0; turn < 20; turn += 1) {
        await client.query(WRITE, [chat, turn, `q${turn}`, null, 'phone']);
      }
      return expectDenied(client.query(WRITE, [chat, 20, 'q20', null, 'phone']));
    });
    expect(message).toMatch(/slow down/);
  });
});
