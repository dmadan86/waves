/**
 * Build (or rebuild) the public Show HN demo account on production.
 *
 *   DEMO_SUPABASE_URL, DEMO_ANON_KEY, DEMO_SERVICE_KEY, DEMO_PASSWORD
 *   pnpm --filter @waves/agent-mcp exec tsx scripts/demo-hn.ts [--allow-unguarded]
 *
 * Reset = delete the account through the app's own account-delete function, make it again, seed it again
 * through the MCP server signed in as it. No raw SQL. The service key only creates the login, flags it
 * (public_demo_accounts, see the 20270309090000 guard migration) and lifts the flag for the delete.
 * Without the guard migration deployed the run refuses, unless --allow-unguarded.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { createClient } from '@supabase/supabase-js';

const need = (k: string): string => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} is not set`);
  return v;
};
const URL_ = need('DEMO_SUPABASE_URL');
const ANON = need('DEMO_ANON_KEY');
const SERVICE = need('DEMO_SERVICE_KEY');
const PASSWORD = need('DEMO_PASSWORD');
const EMAIL = process.env.DEMO_EMAIL ?? 'wavesapp.hq+demo-hn@gmail.com';
const allowUnguarded = process.argv.includes('--allow-unguarded');
// Only ever a +demo- alias: the script deletes this account, so it must not be pointable at a real one.
if (!/^wavesapp\.hq\+demo-[a-z0-9-]+@gmail\.com$/i.test(EMAIL))
  throw new Error(`refusing: ${EMAIL} is not a demo address`);

const svc = createClient(URL_, SERVICE, { auth: { persistSession: false } });
const anon = createClient(URL_, ANON, { auth: { persistSession: false } });

async function findUser(): Promise<string | null> {
  for (let page = 1; page < 50; page += 1) {
    const { data, error } = await svc.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find((u) => u.email?.toLowerCase() === EMAIL.toLowerCase());
    if (hit) return hit.id;
    if (data.users.length < 200) return null;
  }
  return null;
}

/** true when the guard table exists. */
async function setFlag(id: string, on: boolean): Promise<boolean> {
  const q = svc.from('public_demo_accounts');
  const { error } = on
    ? await q.upsert({ profile_id: id, note: 'Show HN demo' })
    : await q.delete().eq('profile_id', id);
  if (!error) return true;
  if (/public_demo_accounts|schema cache|does not exist/i.test(error.message)) return false;
  throw error;
}

async function signIn() {
  const { data, error } = await anon.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (error || !data.session) throw new Error(`demo sign-in failed: ${error?.message}`);
  return data.session;
}

async function wipe(): Promise<void> {
  const id = await findUser();
  if (!id) return;
  // The target must be the flagged demo user (or, before the guard exists, only with --allow-unguarded).
  const { data: flag, error: flagError } = await svc
    .from('public_demo_accounts')
    .select('profile_id')
    .eq('profile_id', id)
    .maybeSingle();
  if (flagError ? !allowUnguarded : !flag && !allowUnguarded) {
    throw new Error('refusing to delete: the account is not flagged as the public demo');
  }
  await setFlag(id, false);
  const session = await signIn();
  if (session.user.id !== id || session.user.email?.toLowerCase() !== EMAIL.toLowerCase()) {
    throw new Error('refusing to delete: signed-in user is not the demo user');
  }
  const res = await fetch(`${URL_}/functions/v1/account-delete`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${session.access_token}`,
      apikey: ANON,
      'content-type': 'application/json',
    },
    // No reason: a reason is saved as "left" feedback, and this reset is not a person leaving.
    body: JSON.stringify({}),
  });
  if (!res.ok) throw new Error(`account-delete ${res.status}: ${await res.text()}`);
}

async function create(): Promise<string> {
  const { data, error } = await svc.auth.admin.createUser({
    email: EMAIL,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { display_name: 'Waves demo' },
  });
  if (error || !data.user) throw new Error(`create user: ${error?.message}`);
  const flagged = await setFlag(data.user.id, true);
  if (!flagged && !allowUnguarded) {
    await svc.auth.admin.deleteUser(data.user.id);
    throw new Error(
      'guard migration not deployed (no public_demo_accounts table): refusing to leave a public login unguarded',
    );
  }
  if (!flagged)
    console.warn('WARNING: demo account is NOT guarded yet. Do not publish the password.');
  return data.user.id;
}

type Json = Record<string, unknown>;

async function seed(): Promise<void> {
  const session = await signIn();
  const mcp = new Client({ name: 'demo-hn-seed', version: '1.0.0' });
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
    if (r.isError) throw new Error(`${name}: ${text}`);
    return JSON.parse(text) as Json;
  };
  const key = (s: string) => `demo-hn-${s}-${Date.now()}`.slice(0, 64);
  const date = (daysAgo: number) =>
    new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 10);
  const group = async (name: string, type: string, emoji: string, people: string[]) => {
    const { groupId } = (await call('create_group', {
      idempotencyKey: key(name),
      name,
      type,
      currency: 'INR',
      emoji,
    })) as { groupId: string };
    await call('add_people', { groupId, names: people });
    const members = (await call('list_members', { groupId })) as unknown as {
      memberId?: string;
      id?: string;
      name: string;
    }[];
    const id = (n: string) => {
      const m = members.find((x) => x.name === n);
      return (m?.memberId ?? m?.id) as string;
    };
    return { groupId, id, members };
  };
  const spend = (groupId: string, description: string, rupees: number, extra: Json = {}) =>
    call('add_expense', {
      idempotencyKey: key(description),
      groupId,
      description,
      amount: String(rupees * 100),
      ...extra,
    });

  // 1. A trip.
  const trip = await group('Goa trip', 'trip', '🏖️', ['Asha', 'Ravi', 'Meera']);
  await spend(trip.groupId, 'Beach shack dinner', 4800, {
    people: ['Asha', 'Ravi', 'Meera'],
    category: 'food',
    expenseDate: date(6),
  });
  await spend(trip.groupId, 'Scooter rental', 2400, {
    paidBy: trip.id('Ravi'),
    people: ['Asha', 'Ravi', 'Meera'],
    expenseDate: date(5),
  });
  await spend(trip.groupId, 'Villa, 3 nights', 18000, {
    paidBy: trip.id('Asha'),
    people: ['Asha', 'Ravi', 'Meera'],
    category: 'stay',
    expenseDate: date(7),
  });
  await spend(trip.groupId, 'Cab from the airport', 1500, {
    paidBy: trip.id('Meera'),
    people: ['Asha', 'Ravi', 'Meera'],
    expenseDate: date(7),
  });

  // 2. A flat.
  const flat = await group('Flat 4B', 'home', '🏠', ['Karan', 'Isha']);
  await spend(flat.groupId, 'Electricity bill', 1840, {
    people: ['Karan', 'Isha'],
    category: 'bills',
    expenseDate: date(10),
  });
  await spend(flat.groupId, 'Wi-Fi', 799, {
    paidBy: flat.id('Karan'),
    people: ['Karan', 'Isha'],
    category: 'bills',
    expenseDate: date(9),
  });
  await spend(flat.groupId, 'Groceries', 2350, {
    paidBy: flat.id('Isha'),
    people: ['Karan', 'Isha'],
    category: 'groceries',
    expenseDate: date(2),
  });

  // 3. Two families on one weekend away: the family split.
  const farm = await group('Farmhouse weekend', 'event', '🌳', ['Pooja', 'Aman', 'Sana']);
  const me = farm.members.find((m) => !['Pooja', 'Aman', 'Sana'].includes(m.name));
  const meId = (me?.memberId ?? me?.id) as string;
  const sharmas = [meId, farm.id('Pooja')];
  const vermas = [farm.id('Aman'), farm.id('Sana')];
  const { error } = await createClient(URL_, ANON, {
    auth: { persistSession: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  })
    .from('groups')
    .update({
      units: {
        sharma: { name: 'The Sharmas', members: sharmas, head: meId },
        verma: { name: 'The Vermas', members: vermas, head: vermas[0] },
      },
    })
    .eq('id', farm.groupId);
  if (error) throw new Error(`families: ${error.message}`);
  await spend(farm.groupId, 'Farmhouse rental', 12000, {
    participants: [...sharmas, ...vermas],
    split: { kind: 'units', units: { sharma: sharmas, verma: vermas } },
    expenseDate: date(3),
  });
  await spend(farm.groupId, 'Barbecue and drinks', 3600, {
    paidBy: farm.id('Aman'),
    participants: [...sharmas, ...vermas],
    split: { kind: 'units', units: { sharma: sharmas, verma: vermas } },
    expenseDate: date(3),
  });

  // 4. A few one-to-one expenses.
  for (const [person, description, rupees] of [
    ['Ravi', 'Coffee', 240],
    ['Asha', 'Auto to the station', 180],
    ['Karan', 'Movie tickets', 700],
  ] as const) {
    await call('add_expense_with_person', {
      idempotencyKey: key(description),
      person,
      description,
      amount: String(rupees * 100),
      expenseDate: date(1),
    });
  }
  await mcp.close();
}

async function main(): Promise<void> {
  await wipe();
  await create();
  await seed();
  console.log(`demo ready: ${EMAIL}`);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
