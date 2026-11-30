/**
 * PF-3: personal_records.data and the capture text columns are capped on write.
 * Fails before 20270120110000_personal_size_caps.
 */

import { randomUUID } from 'node:crypto';

import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Client } from 'pg';

import { connect, expectDenied } from './helpers';

let client: Client;
let owner: string;

beforeAll(async () => {
  client = await connect();
});
afterAll(async () => {
  await client.end();
});
beforeEach(async () => {
  await client.query('BEGIN');
  owner = randomUUID();
  await client.query(
    `INSERT INTO profiles (id, display_name, default_currency) VALUES ($1, 'P', 'INR')`,
    [owner],
  );
});
afterEach(async () => {
  await client.query('ROLLBACK');
});

async function attempt(sql: string, params: unknown[]) {
  await client.query(`SAVEPOINT a`);
  try {
    await client.query(sql, params);
  } catch (caught) {
    await client.query(`ROLLBACK TO SAVEPOINT a`);
    throw caught;
  }
}

const record = (data: unknown) =>
  attempt(
    `INSERT INTO personal_records (id, owner_user_id, record_kind, data) VALUES ($1, $2, 'txn', $3)`,
    [randomUUID(), owner, JSON.stringify(data)],
  );

const capture = (col: string, value: string) =>
  attempt(
    `INSERT INTO captures (id, owner_user_id, expense_date, currency, amount, ${col})
     VALUES ($1, $2, current_date, 'INR', 100, $3)`,
    [randomUUID(), owner, col === 'parsed' ? JSON.stringify({ x: value }) : value],
  );

it('accepts ordinary personal records and captures', async () => {
  await record({ note: 'coffee', amount: 120 });
  await capture('description', 'Coffee');
  await capture('notes', 'n'.repeat(5000));
  await capture('raw_text', 'r'.repeat(20000));
  await capture('parsed', 'p'.repeat(1000));
});

it('refuses an oversized personal record', async () => {
  expect(await expectDenied(record({ blob: 'x'.repeat(400_000) }))).toMatch(
    /personal_records_data_size/,
  );
});

it('refuses over-long capture text and an oversized parsed blob', async () => {
  expect(await expectDenied(capture('description', 'd'.repeat(501)))).toMatch(
    /captures_description_len/,
  );
  expect(await expectDenied(capture('notes', 'n'.repeat(5001)))).toMatch(/captures_notes_len/);
  expect(await expectDenied(capture('raw_text', 'r'.repeat(20001)))).toMatch(
    /captures_raw_text_len/,
  );
  expect(await expectDenied(capture('parsed', 'p'.repeat(200_000)))).toMatch(
    /captures_parsed_size/,
  );
});
