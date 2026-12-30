/**
 * Production health probe. Run by .github/workflows/prod-health.yml every 15 minutes and after each edge deploy.
 *
 *   DEMO_SUPABASE_URL, DEMO_ANON_KEY, DEMO_SERVICE_KEY, DEMO_PASSWORD
 *   pnpm --filter @waves/agent-mcp exec tsx scripts/health-probe.ts [--boot-only]
 *
 * 1. Boot: POST `{}` to every deployed edge function with the publishable key. A function that answers at all
 *    (even 400/401) has booted; BOOT_ERROR, WORKER_ERROR or a 502/503/504/546 means it is down.
 *    While none of the business-* functions is deployed, Waves Business is not released and they are skipped.
 *    Once one of them answers, a missing one fails like any other.
 *    business-receipt-parse and business-voice-stream are not listed: they are not deployed for launch.
 * 2. Read: /sync pull signed in as a dedicated health account.
 * 3. Write: through the MCP server (the same path as the assistant connector and expense-write), add an expense
 *    to the health account's own group, then delete it.
 *
 * The health account is a +demo- alias flagged in public_demo_accounts, so the demo guard applies to it: it can
 * never invite or reach a real person. It is created on first run. It is NOT the Show HN demo account, so the
 * probe never adds noise to what visitors see.
 *
 * Exit code 1 when anything fails; the failing lines are printed and written to $GITHUB_STEP_SUMMARY.
 */
import { appendFileSync } from 'node:fs';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createClient } from '@supabase/supabase-js';

const need = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set`);
  return v;
};
const URL_ = need('DEMO_SUPABASE_URL').replace(/\/$/, '');
const ANON = need('DEMO_ANON_KEY');
const bootOnly = process.argv.includes('--boot-only');
const EMAIL = process.env.HEALTH_EMAIL ?? 'wavesapp.hq+demo-health@gmail.com';
if (!/^wavesapp\.hq\+demo-[a-z0-9-]+@gmail\.com$/i.test(EMAIL))
  throw new Error(`refusing: ${EMAIL} is not a demo address`);

// Keep in step with the `edge:deploy` list in the root package.json
// (supabase/functions/_shared/deployList.test.ts fails when they differ).
const FUNCTIONS = [
  'expense-write',
  'sync',
  'invite-mint',
  'invite-accept',
  'export-data',
  'receipt-parse',
  'fx-rate',
  'notify-fanout',
  'email-events',
  'email-unsubscribe',
  'account-delete',
  'campaign-broadcast',
  'r2-sign',
  'ota',
  'storage-sweep',
  'storage-recount',
  'otp-send',
  'auth-email-send',
  'phone-verify',
  'contact-unlink',
  'switcher-bonus',
  'voice-agent',
  'voice-stream',
  'voice-stream-token',
  'import-screenshot',
  'parse-statement',
  'spending-ask',
  'two-step-trust',
  'two-step-verify',
  'two-step-authenticator',
  'telegram-bot',
  'import-report',
  'revenuecat-webhook',
  'admob-ssv',
  'market',
  'business-export-data',
  'business-invite-accept',
  'business-invite-mint',
  'business-market',
  'business-notify-fanout',
  'business-r2-sign',
  'business-revenuecat-webhook',
  'business-storage-recount',
  'business-storage-sweep',
  'business-sync',
  'business-two-step-authenticator',
  'business-two-step-trust',
  'business-ota',
];
const DOWN_STATUS = new Set([502, 503, 504, 546]);
const DOWN_CODE = /BOOT_ERROR|WORKER_ERROR|WORKER_LIMIT|Function failed to start/i;

const failures: string[] = [];
/**
 * One printable line. Failure lines carry response bodies and error messages
 * from the endpoints under test; a newline in one could start a forged log
 * line or a `::workflow-command::` in the Actions log and step summary.
 */
// eslint-disable-next-line no-control-regex
const oneLine = (text: string): string => text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ');
const log = (line: string) => console.log(oneLine(line));
const fail = (line: string) => {
  const safe = oneLine(line);
  failures.push(safe);
  console.error(`FAIL ${safe}`);
};

async function bootCheck(): Promise<void> {
  const missing: string[] = [];
  await Promise.all(
    FUNCTIONS.map(async (fn) => {
      try {
        const res = await fetch(`${URL_}/functions/v1/${fn}`, {
          method: 'POST',
          headers: {
            apikey: ANON,
            Authorization: `Bearer ${ANON}`,
            'content-type': 'application/json',
          },
          body: '{}',
          signal: AbortSignal.timeout(30_000),
        });
        const text = (await res.text()).slice(0, 200);
        if (res.status === 404 && /not found/i.test(text)) missing.push(fn);
        else if (DOWN_STATUS.has(res.status) || DOWN_CODE.test(text))
          fail(`${fn}: down (${res.status}) ${text}`);
        else log(`ok   ${fn} (${res.status})`);
      } catch (e) {
        fail(`${fn}: no answer (${(e as Error).message})`);
      }
    }),
  );
  const business = FUNCTIONS.filter((fn) => fn.startsWith('business-'));
  const released = business.some((fn) => !missing.includes(fn));
  if (!released)
    log(`skip ${business.length} business-* functions (Waves Business is not deployed)`);
  for (const fn of missing)
    if (released || !business.includes(fn)) fail(`${fn}: not deployed (404)`);
}

async function ensureHealthAccount(): Promise<void> {
  const svc = createClient(URL_, need('DEMO_SERVICE_KEY'), { auth: { persistSession: false } });
  const { error } = await svc.auth.admin.createUser({
    email: EMAIL,
    password: need('DEMO_PASSWORD'),
    email_confirm: true,
    user_metadata: { display_name: 'Health probe' },
  });
  if (error && !/already|registered|exists/i.test(error.message))
    throw new Error(`create health account: ${error.message}`);
  if (!error) {
    const { data } = await svc.auth.admin.listUsers({ page: 1, perPage: 200 });
    const id = data?.users.find((u) => u.email?.toLowerCase() === EMAIL.toLowerCase())?.id;
    if (id) await svc.from('public_demo_accounts').upsert({ profile_id: id, note: 'health probe' });
  }
}

type Json = Record<string, unknown>;

async function writeCheck(): Promise<void> {
  await ensureHealthAccount();
  const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
  const { data, error } = await anon.auth.signInWithPassword({
    email: EMAIL,
    password: need('DEMO_PASSWORD'),
  });
  if (error || !data.session) return fail(`sign-in: ${error?.message ?? 'no session'}`);
  const session = data.session;

  // Read path the phones use.
  const pull = await fetch(`${URL_}/functions/v1/sync`, {
    method: 'POST',
    headers: {
      apikey: ANON,
      Authorization: `Bearer ${session.access_token}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ deviceId: 'health-probe', mutations: [], cursors: {} }),
    signal: AbortSignal.timeout(30_000),
  });
  if (pull.ok) log(`ok   sync pull (${pull.status})`);
  else fail(`sync pull: ${pull.status} ${(await pull.text()).slice(0, 200)}`);

  // Write path: MCP -> expense-write -> waves_apply_expense, then delete.
  const mcp = new Client({ name: 'waves-health-probe', version: '1.0.0' });
  await mcp.connect(
    new StdioClientTransport({
      command: 'npx',
      args: ['tsx', 'src/index.ts'],
      env: {
        ...(process.env as Record<string, string>),
        WAVES_SUPABASE_URL: URL_,
        WAVES_SUPABASE_ANON_KEY: ANON,
        WAVES_SUPABASE_ACCESS_TOKEN: session.access_token,
        WAVES_SUPABASE_REFRESH_TOKEN: session.refresh_token,
      },
    }),
  );
  const call = async (name: string, args: Json): Promise<Json> => {
    const r = (await mcp.callTool({ name, arguments: args })) as {
      isError?: boolean;
      content: { text: string }[];
    };
    const text = r.content?.[0]?.text ?? '{}';
    if (r.isError) throw new Error(`${name}: ${text.slice(0, 300)}`);
    return JSON.parse(text) as Json;
  };
  try {
    // Same idempotency key every run: one group, made once.
    const { groupId } = (await call('create_group', {
      idempotencyKey: 'health-probe-group-v1',
      name: 'Health probe',
      type: 'other',
      currency: 'INR',
    })) as { groupId: string };
    const stamp = new Date().toISOString();
    const added = (await call('add_expense', {
      idempotencyKey: `health-${stamp}`.slice(0, 64),
      groupId,
      description: `Health probe ${stamp}`,
      amount: '100',
      people: ['Probe partner'],
    })) as { expenseId?: string };
    if (!added.expenseId) throw new Error('add_expense returned no expenseId');
    log('ok   add_expense (expense-write)');
    await call('delete_expense', { expenseId: added.expenseId });
    log('ok   delete_expense');
  } catch (e) {
    fail(`write path: ${(e as Error).message}`);
  } finally {
    await mcp.close().catch(() => undefined);
  }
}

await bootCheck();
if (!bootOnly) {
  try {
    await writeCheck();
  } catch (e) {
    fail(`write check crashed: ${(e as Error).message}`);
  }
}

const summary = failures.length
  ? `### Production health: ${failures.length} failing\n\n${failures.map((f) => `- ${f}`).join('\n')}\n`
  : '### Production health: all green\n';
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
console.log(summary);
process.exit(failures.length ? 1 : 0);
