// @ts-nocheck
/**
 * Two staging users who already form a Couple space ("Us"), for the iOS
 * two-simulator flows (e2e/ios/couple-a-*.yaml, couple-b-*.yaml).
 * Env: E2E_SUPABASE_URL, E2E_SERVICE_KEY, E2E_PASSWORD. Refuses production.
 */
import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

const { E2E_SUPABASE_URL: URL, E2E_SERVICE_KEY: KEY, E2E_PASSWORD: PASSWORD } = process.env;
if (!URL || !KEY || !PASSWORD)
  throw new Error('Set E2E_SUPABASE_URL, E2E_SERVICE_KEY, E2E_PASSWORD');
if (URL.includes('ywojpnfyxxltvihqmcni')) throw new Error('Refusing production');
const db = createClient(URL, KEY, { auth: { persistSession: false } });
const must = (what, { error }) => {
  if (error) throw new Error(`${what}: ${error.message}`);
};

async function user(email, name) {
  const { data } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const old = data.users.find((u) => u.email === email);
  if (old) must('deleteUser', await db.auth.admin.deleteUser(old.id));
  const res = await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  must('createUser', res);
  must(
    'profile',
    await db
      .from('profiles')
      .upsert({ id: res.data.user.id, display_name: name, default_currency: 'INR' }),
  );
  return res.data.user.id;
}

const a = await user('e2e-couple-ios-a@waves.test', 'Asha');
const b = await user('e2e-couple-ios-b@waves.test', 'Bala');
const groupId = randomUUID();
must(
  'group',
  await db
    .from('groups')
    .insert({ id: groupId, name: 'Us', type: 'couple', default_currency: 'INR', created_by: a }),
);
must(
  'member a',
  await db
    .from('group_members')
    .insert({
      id: randomUUID(),
      group_id: groupId,
      profile_id: a,
      role: 'admin',
      joined_via: 'creator',
    }),
);
must(
  'member b',
  await db
    .from('group_members')
    .insert({
      id: randomUUID(),
      group_id: groupId,
      profile_id: b,
      role: 'member',
      joined_via: 'invite',
    }),
);
console.log('seeded couple group', groupId);
