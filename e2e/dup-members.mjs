#!/usr/bin/env node
/**
 * Backend steps between the per-user Maestro flows of the duplicate-members
 * scenario (duplicate-member-voice-join*.yaml, duplicate-member-merge-card*.yaml).
 *
 * Maestro drives one app session, and every flow starts with `clearState`, so
 * one flow cannot be two people. The scenario is therefore split per user and
 * chained by e2e/run-maestro.sh, with these two steps in between:
 *
 *   node e2e/dup-members.mjs prepare   make sure user B ("Salath Joseph") exists
 *   node e2e/dup-members.mjs invite    mint an invite link for A's group "testing 1";
 *                                      prints `JOIN_TOKEN=<token>` and `GROUP_ID=<id>`
 *
 * Needs the same env as seed-e2e.mjs: E2E_SUPABASE_URL, E2E_SERVICE_KEY,
 * E2E_EMAIL (A), E2E_PASSWORD (both users share it). Refuses production.
 */

import { createHash, randomBytes } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

const URL = process.env.E2E_SUPABASE_URL;
const KEY = process.env.E2E_SERVICE_KEY;
const EMAIL = process.env.E2E_EMAIL ?? 'e2e@waves.test';
const PASSWORD = process.env.E2E_PASSWORD;
const B_EMAIL = process.env.E2E_B_EMAIL ?? 'e2e-salath@waves.test';
const B_NAME = 'Salath Joseph';
const PROD_REF = 'ywojpnfyxxltvihqmcni';

if (!URL || !KEY || !PASSWORD) {
  console.error('Set E2E_SUPABASE_URL, E2E_SERVICE_KEY and E2E_PASSWORD.');
  process.exit(1);
}
if (URL.includes(PROD_REF)) {
  console.error('Refusing to touch the production project.');
  process.exit(1);
}

const db = createClient(URL, KEY, { auth: { persistSession: false } });
const die = (msg, error) => {
  console.error(msg, error?.message ?? error ?? '');
  process.exit(1);
};

async function userByEmail(email) {
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) die('listUsers failed', error);
    const hit = data.users.find((u) => (u.email ?? '').toLowerCase() === email.toLowerCase());
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

const command = process.argv[2];

if (command === 'prepare') {
  // Fresh every run: the account (and so its memberships) is recreated.
  const old = await userByEmail(B_EMAIL);
  if (old) {
    const { error } = await db.auth.admin.deleteUser(old.id);
    if (error) die('deleteUser failed', error);
  }
  const { data, error } = await db.auth.admin.createUser({
    email: B_EMAIL,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: B_NAME },
  });
  if (error || !data.user) die('createUser failed', error);
  const { error: profileError } = await db
    .from('profiles')
    .upsert({ id: data.user.id, display_name: B_NAME, default_currency: 'INR' });
  if (profileError) die('profile upsert failed', profileError);
  console.log(`B_EMAIL=${B_EMAIL}`);
} else if (command === 'invite') {
  const a = await userByEmail(EMAIL);
  if (!a) die('user A does not exist');
  const { data: groups, error } = await db
    .from('groups')
    .select('id')
    .eq('created_by', a.id)
    .eq('name', 'testing 1')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error || !groups?.[0])
    die('A has no group "testing 1" (did the voice flow create it?)', error);
  const token = randomBytes(24).toString('hex');
  const { error: inviteError } = await db.from('invites').insert({
    group_id: groups[0].id,
    token_hash: createHash('sha256').update(token).digest('hex'),
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    max_uses: 10,
    use_count: 0,
    created_by: a.id,
  });
  if (inviteError) die('minting the invite failed', inviteError);
  console.log(`JOIN_TOKEN=${token}`);
  console.log(`GROUP_ID=${groups[0].id}`);
} else {
  die('usage: dup-members.mjs prepare|invite');
}
