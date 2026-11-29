/**
 * An assistant's token cannot mint credentials or erase the account.
 *
 * Security audit 2026-11-29 (H1, M1). A token Supabase's OAuth server mints for
 * a connected assistant carries `client_id`. Before 20270120120000 these RPCs
 * ignored it, so a write-mode assistant could mint a personal API token (no
 * `client_id`, so no caps, no audit, no view-only) or erase the account.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Client } from 'pg';

import { addEqualSplitExpense, asRole, connect, seedGroup } from './helpers.js';

let client: Client;
let profileId: string;
let groupId: string;

beforeAll(async () => {
  client = await connect();
  const seeded = await seedGroup(client, { memberCount: 2, name: 'Agent guard' });
  profileId = seeded.profileIds[0] as string;
  groupId = seeded.groupId;
  const [a, b] = seeded.memberIds as [string, string];
  await addEqualSplitExpense(client, {
    groupId,
    amount: 1000n,
    participants: [a, b],
    payers: { [a]: 1000n },
  });
});

afterAll(async () => {
  await client?.end();
});

const asApp = (sub: string) => ({ role: 'authenticated', sub });
const asAgent = (sub: string) => ({ role: 'authenticated', sub, client_id: 'desktop-assistant' });

const hash = () => randomUUID().replace(/-/g, '').repeat(2);

const CALLS: Array<[string, string, () => unknown[]]> = [
  [
    'mint a personal API token',
    `SELECT waves_api_create_token($1, 'x', $2, 'wavs_pat_abcd', ARRAY['expenses.write'], 30)`,
    () => [randomUUID(), hash()],
  ],
  [
    'register an API app',
    `SELECT waves_api_register_app(NULL, 'App', NULL, NULL, ARRAY['https://example.com/cb'], ARRAY['expenses.read'], NULL, NULL)`,
    () => [],
  ],
  ['delete the account', `SELECT waves_delete_my_account(NULL)`, () => []],
  ['delete a group that has a ledger', `SELECT waves_delete_group($1)`, () => [groupId]],
  [
    'sign out the other devices',
    `SELECT waves_sign_out_other_devices('this-phone', true)`,
    () => [],
  ],
];

describe('an assistant token', () => {
  for (const [what, sql, params] of CALLS) {
    it(`cannot ${what}`, async () => {
      await asRole(client, 'authenticated', asAgent(profileId), async () => {
        await expect(client.query(sql, params())).rejects.toThrow(/NOT_ALLOWED: an assistant/);
      });
    });
  }
});

describe('an assistant cleaning up', () => {
  it('may still delete an empty group (the MCP one-to-one flow does this)', async () => {
    const empty = await seedGroup(client, { memberCount: 1, name: 'Empty' });
    await asRole(client, 'authenticated', asAgent(empty.profileIds[0] as string), async () => {
      await expect(
        client.query(`SELECT waves_delete_group($1)`, [empty.groupId]),
      ).resolves.toBeTruthy();
    });
  });
});

describe('the app itself', () => {
  it('still mints a personal API token', async () => {
    const row = await asRole(client, 'authenticated', asApp(profileId), async () => {
      const result = await client.query(
        `SELECT waves_api_create_token($1, 'x', $2, 'wavs_pat_abcd', ARRAY['expenses.read'], 30) AS r`,
        [randomUUID(), hash()],
      );
      return result.rows[0].r;
    });
    expect(row.id).toBeTruthy();
  });

  it('still erases its own account', async () => {
    const row = await asRole(client, 'authenticated', asApp(profileId), async () => {
      const result = await client.query(`SELECT waves_delete_my_account(NULL) AS r`);
      return result.rows[0].r;
    });
    expect(row.ok).toBe(true);
  });
});
