import { randomUUID } from 'node:crypto';

import type { Client } from 'pg';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { connect } from './helpers';

/** A crew may join from one address; guessing codes from one address stays as limited as it is in personal Waves. */

const LOAD = 600;
const MISSES = 30;
// Counted per clock window; this one ends in 2033, so no test runs across the end of it.
const WINDOW = 1_000_000_000;

let db: Client;
let address: string;
const [group, owner] = [randomUUID(), randomUUID()];
const [live, revoked, expired] = [randomUUID(), randomUUID(), randomUUID()];

beforeAll(async () => {
  db = await connect();
  await db.query("INSERT INTO business.groups(id,name,type) VALUES($1,'Ganesh','company')", [
    group,
  ]);
  await db.query(
    "INSERT INTO public.profiles(id,display_name,default_currency) VALUES($1,'Owner','INR')",
    [owner],
  );
  await db.query(
    "INSERT INTO business.group_members(id,group_id,profile_id,role) VALUES(gen_random_uuid(),$1,$2,'admin')",
    [group, owner],
  );
  await db.query(
    `INSERT INTO business.invites(id,group_id,created_by,token_hash,expires_at,revoked_at) VALUES
       (gen_random_uuid(),$1,$5,$2,now()+interval '1 day',NULL),
       (gen_random_uuid(),$1,$5,$3,now()+interval '1 day',now()),
       (gen_random_uuid(),$1,$5,$4,now()-interval '1 day',NULL)`,
    [group, live, revoked, expired, owner],
  );
});
afterAll(async () => {
  await db.query("DELETE FROM public.rate_limit_hits WHERE subject LIKE 'ip:test-%'");
  await db.query('DELETE FROM business.groups WHERE id=$1', [group]);
  await db.query('DELETE FROM public.profiles WHERE id=$1', [owner]);
  await db.end();
});
beforeEach(() => {
  address = `ip:test-${randomUUID()}`;
});

const open = async (hash: string, from = address, load = LOAD, on = db) =>
  (
    await on.query('SELECT business.waves_invite_attempt($1,$2,$3,$4,$5) AS r', [
      from,
      hash,
      load,
      MISSES,
      WINDOW,
    ])
  ).rows[0].r as { allowed: boolean; retryAfter: number };
const allowed = async (hash: string, times: number, from = address) => {
  let n = 0;
  for (let i = 0; i < times; i++) if ((await open(hash, from)).allowed) n++;
  return n;
};

it('fifty people open one link and join from one address, three requests each', async () => {
  expect(await allowed(live, 150)).toBe(150);
});

it('a revoked or expired link opened by the whole crew does not lock the address', async () => {
  expect(await allowed(revoked, 50)).toBe(50);
  expect(await allowed(expired, 50)).toBe(50);
  expect((await open(live)).allowed).toBe(true);
});

it('thirty unknown codes, then every code is refused from there, a right one too', async () => {
  for (let i = 0; i < MISSES; i++) expect((await open(randomUUID())).allowed).toBe(true);
  for (const code of [randomUUID(), live]) {
    const answer = await open(code);
    expect(answer.allowed).toBe(false);
    expect(answer.retryAfter).toBeGreaterThan(0);
  }
  expect((await open(live, `ip:test-${randomUUID()}`)).allowed).toBe(true);
});

it('guesses sent at the same moment are counted one by one', async () => {
  const lines = await Promise.all(Array.from({ length: 8 }, () => connect()));
  try {
    const answers = await Promise.all(
      Array.from({ length: 80 }, (_, i) => open(randomUUID(), address, LOAD, lines[i % 8])),
    );
    expect(answers.filter((a) => a.allowed)).toHaveLength(MISSES);
  } finally {
    await Promise.all(lines.map((line) => line.end()));
  }
});

it('real codes have a ceiling as well', async () => {
  for (let i = 0; i < 5; i++) expect((await open(live, address, 5)).allowed).toBe(true);
  expect((await open(live, address, 5)).allowed).toBe(false);
});

it('leaves the personal allowance of that address alone', async () => {
  await open(live);
  await open(randomUUID());
  const { rows } = await db.query(
    'SELECT bucket, hits FROM public.rate_limit_hits WHERE subject=$1 ORDER BY bucket',
    [address],
  );
  expect(rows).toEqual([
    { bucket: 'business-invite-accept', hits: 2 },
    { bucket: 'business-invite-miss', hits: 1 },
  ]);
});

it('only the server may call it', async () => {
  for (const role of ['anon', 'authenticated']) {
    const { rows } = await db.query(
      "SELECT has_function_privilege($1,'business.waves_invite_attempt(text,text,integer,integer,integer)','EXECUTE') AS may",
      [role],
    );
    expect([role, rows[0].may]).toEqual([role, false]);
  }
});
