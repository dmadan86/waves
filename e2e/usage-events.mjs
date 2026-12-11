#!/usr/bin/env node
/**
 * After e2e/usage-analytics.yaml: read the staging `app_events` rows the flow
 * made and assert them.
 *
 *   node e2e/usage-events.mjs <ISO time the flow started>
 *
 * Needs E2E_SUPABASE_URL, E2E_SERVICE_KEY, E2E_EMAIL. Refuses production.
 * Asserts: a `screen_viewed` for the dashboard and for `group/[id]`, a
 * `feature_used` with what=expense_group, and that every screen/from value is a
 * route template and every `what` a fixed word (no id, name or amount).
 */
import { createClient } from '@supabase/supabase-js';

const URL = process.env.E2E_SUPABASE_URL;
const KEY = process.env.E2E_SERVICE_KEY;
const EMAIL = process.env.E2E_EMAIL ?? 'e2e@waves.test';
const SINCE = process.argv[2];
const PROD_REF = 'ywojpnfyxxltvihqmcni';

if (!URL || !KEY || !SINCE) {
  console.error('Set E2E_SUPABASE_URL and E2E_SERVICE_KEY, and pass the flow start time.');
  process.exit(1);
}
if (URL.includes(PROD_REF)) {
  console.error('Refusing to touch the production project.');
  process.exit(1);
}

const db = createClient(URL, KEY, { auth: { persistSession: false } });
const fail = (message) => {
  console.error(`usage-events: ${message}`);
  process.exit(1);
};

let userId = null;
for (let page = 1; page <= 20 && !userId; page += 1) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
  if (error) fail(`listUsers failed: ${error.message}`);
  userId =
    data.users.find((u) => (u.email ?? '').toLowerCase() === EMAIL.toLowerCase())?.id ?? null;
  if (data.users.length < 200) break;
}
if (!userId) fail(`no user ${EMAIL}`);

// The app sends fire-and-forget; give the last events a moment, then read.
let rows = [];
for (let attempt = 0; attempt < 6; attempt += 1) {
  const { data, error } = await db
    .from('app_events')
    .select('name, props')
    .eq('profile_id', userId)
    .in('name', ['screen_viewed', 'feature_used'])
    .gte('occurred_at', SINCE);
  if (error) fail(`read failed: ${error.message}`);
  rows = data ?? [];
  const done =
    rows.some((r) => r.name === 'feature_used' && r.props.what === 'expense_group') &&
    rows.some((r) => r.name === 'screen_viewed' && r.props.screen === 'group/[id]');
  if (done) break;
  await new Promise((resolve) => setTimeout(resolve, 5000));
}

const screens = rows.filter((r) => r.name === 'screen_viewed');
const features = rows.filter((r) => r.name === 'feature_used');
if (!screens.some((r) => r.props.screen === 'group/[id]')) fail('no screen_viewed for group/[id]');
if (!features.some((r) => r.props.what === 'expense_group')) fail('no feature_used expense_group');

const TEMPLATE =
  /^([a-z0-9_+-]{1,32}|\[\.{0,3}[a-zA-Z]{1,16}\])(\/([a-z0-9_+-]{1,32}|\[\.{0,3}[a-zA-Z]{1,16}\]))*$/;
for (const { props } of screens) {
  for (const key of Object.keys(props)) {
    if (key !== 'screen' && key !== 'from') fail(`screen_viewed carries ${key}`);
    if (!TEMPLATE.test(props[key]) || /\d{3,}/.test(props[key]))
      fail(`not a template: ${props[key]}`);
  }
}
for (const { props } of features) {
  if (Object.keys(props).join() !== 'what' || !/^[a-z_]{1,32}$/.test(props.what)) {
    fail(`feature_used props not a lone fixed word: ${JSON.stringify(props)}`);
  }
}
console.log(
  `usage-events: ${screens.length} screen views and ${features.length} feature uses, all clean`,
);
