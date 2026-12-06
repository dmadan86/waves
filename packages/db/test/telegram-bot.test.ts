/**
 * What the Telegram bot relies on in the database: the two mapping tables are
 * service-role only, and a service-level writer can build an all-ghost group and
 * write an expense through the same `waves_apply_expense` RPC the app uses,
 * authored by a ghost member.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { buildApplyExpenseArgs, computeShares } from '@waves/core';

import { asRole, connect } from './helpers.js';

let client: Client;
const chatId = -(Math.floor(Math.random() * 1e9) + 1);
const groupId = randomUUID();
const ana = randomUUID();
const raj = randomUUID();

beforeAll(async () => {
  client = await connect();
  // Exactly what the function's store does, as the service role.
  await client.query(
    `INSERT INTO groups (id, name, type, default_currency) VALUES ($1, 'Goa trip', 'friends', 'USD')`,
    [groupId],
  );
  await client.query(
    `INSERT INTO telegram_chats (chat_id, group_id, title) VALUES ($1, $2, 'Goa')`,
    [chatId, groupId],
  );
  for (const [id, name, tg] of [
    [ana, 'Ana', 11],
    [raj, 'Raj', 12],
  ] as const) {
    await client.query(
      `INSERT INTO group_members (id, group_id, ghost_name, role, joined_via) VALUES ($1, $2, $3, 'member', 'ghost')`,
      [id, groupId, name],
    );
    await client.query(
      `INSERT INTO telegram_links (chat_id, tg_user_id, member_id) VALUES ($1, $2, $3)`,
      [chatId, tg, id],
    );
  }
});

afterAll(async () => {
  // Rows stay: activity_log is append-only, so a group cannot be deleted. Own throwaway DB.
  await client?.end();
});

describe('telegram tables', () => {
  it('are invisible and unwritable to the app and to anonymous callers', async () => {
    for (const role of ['authenticated', 'anon'] as const) {
      await expect(
        asRole(client, role, { sub: randomUUID(), role }, () =>
          client.query(`SELECT * FROM telegram_chats`),
        ),
      ).rejects.toThrow(/permission denied/);
      await expect(
        asRole(client, role, { sub: randomUUID(), role }, () =>
          client.query(`SELECT * FROM telegram_links`),
        ),
      ).rejects.toThrow(/permission denied/);
    }
  });

  it('are readable by the service role', async () => {
    const rows = await asRole(
      client,
      'service_role',
      { role: 'service_role' },
      async () =>
        (await client.query(`SELECT chat_id FROM telegram_chats WHERE chat_id = $1`, [chatId]))
          .rows,
    );
    expect(rows).toHaveLength(1);
  });

  it('map one sender to one member per chat, and one member to one sender', async () => {
    await expect(
      client.query(
        `INSERT INTO telegram_links (chat_id, tg_user_id, member_id) VALUES ($1, 11, $2)`,
        [chatId, raj],
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe('writing for the chat', () => {
  it('records a ghost-authored expense through waves_apply_expense and balances it', async () => {
    const expenseId = randomUUID();
    const amount = 30000n;
    const shares = computeShares({
      amount,
      currency: 'USD',
      params: { kind: 'equal' },
      participants: [ana, raj],
      seed: expenseId,
    });
    const args = buildApplyExpenseArgs({
      groupId,
      expenseId,
      authorMemberId: ana,
      description: 'Airbnb',
      expenseDate: '2027-03-09',
      currency: 'USD',
      amount,
      splitParams: { kind: 'equal' },
      payers: [[ana, amount]],
      shares,
      clientMutationId: randomUUID(),
    });
    const names = Object.keys(args);
    const sql = `SELECT waves_apply_expense(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) AS r`;
    const values = names.map((n) => {
      const v = (args as unknown as Record<string, unknown>)[n];
      return v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
    });
    await client.query(sql, values);
    // Telegram retrying the same update changes nothing.
    await client.query(sql, values);

    const balances = await client.query(
      `SELECT member_id, balance FROM group_balances WHERE group_id = $1`,
      [groupId],
    );
    const byMember = Object.fromEntries(balances.rows.map((r) => [r.member_id, BigInt(r.balance)]));
    expect(byMember[ana]).toBe(15000n);
    expect(byMember[raj]).toBe(-15000n);

    // /undo: the soft delete the store performs.
    await client.query(`UPDATE expenses SET deleted_at = now(), deleted_by = $2 WHERE id = $1`, [
      expenseId,
      ana,
    ]);
    const after = await client.query(
      `SELECT member_id, balance FROM group_balances WHERE group_id = $1 AND balance <> 0`,
      [groupId],
    );
    expect(after.rows).toEqual([]);
  });
});

describe('telegram events', () => {
  const insertEvent = (name: string, props: unknown = {}) =>
    client.query(`INSERT INTO app_events (install_id, name, props) VALUES ($1, $2, $3)`, [
      randomUUID(),
      name,
      JSON.stringify(props),
    ]);

  it.each([
    'bot_chat_created',
    'bot_member_joined',
    'bot_expense_recorded',
    'bot_claim_opened',
    'bot_claim_completed',
  ])('app_events accepts %s from the service writer', async (name) => {
    await insertEvent(name, { source: 'hn' });
    const { rows } = await client.query(
      `SELECT props FROM app_events WHERE name = $1 ORDER BY id DESC LIMIT 1`,
      [name],
    );
    expect(rows[0].props).toEqual({ source: 'hn' });
  });

  it('still refuses an unknown name, and clients cannot send bot events', async () => {
    await expect(insertEvent('bot_unknown')).rejects.toThrow(/app_events_name_known/);
    await expect(
      client.query(`SELECT public.waves_track_event($1, 'bot_chat_created')`, [randomUUID()]),
    ).rejects.toThrow(/UNKNOWN_EVENT/);
  });

  it('telegram_chats.source is nullable and capped at 64 characters', async () => {
    const insert = async (source: string | null) => {
      const id = randomUUID();
      await client.query(`INSERT INTO groups (id, name, type) VALUES ($1, 'g', 'friends')`, [id]);
      return client.query(
        `INSERT INTO telegram_chats (chat_id, group_id, source) VALUES ($1, $2, $3)`,
        [-(Math.floor(Math.random() * 1e9) + 1e9), id, source],
      );
    };
    await insert(null);
    await insert('a'.repeat(64));
    await expect(insert('a'.repeat(65))).rejects.toThrow(/telegram_chats_source_check/);
  });
});
