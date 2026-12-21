import { isValidElement, type ReactNode } from 'react';
import { vi } from 'vitest';

/**
 * A recording Supabase double with per-table, per-operation answers, plus the
 * GoTrue admin and edge-function surfaces the data layer reaches. Unlike
 * `adminMocks`, every query is recorded with its method chain, so a test can
 * assert what was written and how it was filtered.
 */
export type DbError = { code?: string; message: string };
export type Res = { data?: unknown; error?: DbError | null; count?: number | null };
export type Query = { table: string; op: string; calls: [string, unknown[]][] };
type Answer = Res | Res[] | ((q: Query) => Res);

export const db = {
  /** Keyed by `table.op` (op: select | insert | update | upsert | delete) or by `table`. */
  tables: {} as Record<string, Answer>,
  rpc: {} as Record<string, Res | ((args: Record<string, unknown>) => Res)>,
  queries: [] as Query[],
  rpcCalls: [] as { fn: string; args: Record<string, unknown> }[],
  users: [] as Record<string, unknown>[],
  listUsersError: null as DbError | null,
  updateUserError: null as DbError | null,
  updatedUsers: [] as { id: string; attrs: unknown }[],
  invoke: { data: null, error: null } as { data: unknown; error: unknown },
  invokes: [] as { name: string; options: unknown }[],
  headers: {} as Record<string, string>,
  cookiesSet: [] as unknown[],
  revalidated: [] as string[],
  fetch: null as null | ((url: string, init?: RequestInit) => Promise<Response>),
  guard: null as null | (() => void),
};

export function resetDb(): void {
  db.tables = {};
  db.rpc = {};
  db.queries = [];
  db.rpcCalls = [];
  db.users = [];
  db.listUsersError = null;
  db.updateUserError = null;
  db.updatedUsers = [];
  db.invoke = { data: null, error: null };
  db.invokes = [];
  db.headers = { host: 'admin.test', origin: 'https://admin.test' };
  db.cookiesSet = [];
  db.revalidated = [];
  db.fetch = null;
  db.guard = null;
}

const OPS = ['insert', 'update', 'upsert', 'delete'];

function answer(q: Query): Res {
  const a = db.tables[`${q.table}.${q.op}`] ?? db.tables[q.table];
  if (!a) return { data: [], error: null };
  if (typeof a === 'function') return a(q);
  if (Array.isArray(a)) return (a.length > 1 ? a.shift() : a[0]) as Res;
  return a;
}

function chain(table: string): unknown {
  const q: Query = { table, op: 'select', calls: [] };
  db.queries.push(q);
  const proxy: unknown = new Proxy(function () {}, {
    get: (_t, k) => {
      if (k === 'then') {
        return (res: (v: unknown) => void, rej: (e: unknown) => void) => {
          try {
            const r = answer(q);
            res({ data: r.data ?? null, error: r.error ?? null, count: r.count ?? null });
          } catch (e) {
            rej(e);
          }
        };
      }
      return (...args: unknown[]) => {
        const name = String(k);
        if (OPS.includes(name)) q.op = name;
        q.calls.push([name, args]);
        return proxy;
      };
    },
  });
  return proxy;
}

/** The recorded queries for a table (and optionally an op). */
export const queriesOf = (table: string, op?: string) =>
  db.queries.filter((q) => q.table === table && (!op || q.op === op));

/** The first argument of the named method in a query, e.g. the row an insert wrote. */
export const arg = (q: Query | undefined, method: string, i = 0) =>
  q?.calls.find(([m]) => m === method)?.[1][i];

export function installSupa(): void {
  for (const k of [
    'ASC_KEY_ID',
    'ASC_ISSUER_ID',
    'ASC_PRIVATE_KEY',
    'ASC_APP_ID',
    'PLAY_REPORTS_SA_JSON',
    'GSC_SITE_URL',
    'PSI_API_KEY',
    'IMPORT_REPORT_ADMIN_SECRET',
    'ADMIN_ALLOWED_ORIGIN',
  ])
    delete process.env[k];
  resetDb();
  vi.stubGlobal('fetch', async (url: unknown, init?: RequestInit) => {
    if (db.fetch) return db.fetch(String(url), init);
    throw new Error(`unexpected network call in a test: ${String(url)}`);
  });
  process.env.SUPABASE_URL = 'http://localhost/';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-key';
  process.env.ADMIN_SESSION_SECRET = 'a-test-secret-that-is-long-enough-for-hmac-0123456789';
  vi.doMock('server-only', () => ({}));
  vi.doMock('next/headers', () => ({
    cookies: async () => ({
      get: () => ({ value: 'ok' }),
      set: (...a: unknown[]) => db.cookiesSet.push(a),
    }),
    headers: async () => new Headers(db.headers),
  }));
  vi.doMock('next/navigation', () => ({
    redirect: (to: string) => {
      throw new Error(`redirect:${to}`);
    },
    notFound: () => {
      throw new Error('notFound');
    },
    usePathname: () => '/',
    useRouter: () => ({ push() {}, replace() {}, refresh() {} }),
    useSearchParams: () => new URLSearchParams(),
  }));
  vi.doMock('next/server', async (orig) => ({ ...(await orig<object>()), after: () => {} }));
  vi.doMock('next/cache', () => ({
    revalidatePath: (p: string) => db.revalidated.push(p),
    revalidateTag() {},
  }));
  vi.doMock('@/lib/session', async (orig) => ({
    ...(await orig<object>()),
    isValidToken: async () => true,
  }));
  vi.doMock('@/lib/csrf', async (orig) => ({
    ...(await orig<object>()),
    guardMutation: async () => db.guard?.(),
    csrfToken: async () => 'csrf-token',
  }));
  vi.doMock('@supabase/supabase-js', () => ({
    createClient: () => ({
      rpc: async (fn: string, args: Record<string, unknown> = {}) => {
        db.rpcCalls.push({ fn, args });
        const r = db.rpc[fn];
        const out = typeof r === 'function' ? r(args) : r;
        return { data: out?.data ?? null, error: out?.error ?? null };
      },
      from: (t: string) => chain(t),
      auth: {
        admin: {
          listUsers: async ({ page, perPage }: { page: number; perPage: number }) => {
            if (db.listUsersError) return { data: null, error: db.listUsersError };
            const users = db.users.slice((page - 1) * perPage, page * perPage);
            return { data: { users }, error: null };
          },
          getUserById: async (id: string) => {
            const user = db.users.find((u) => u.id === id);
            return { data: { user: user ?? null }, error: null };
          },
          updateUserById: async (id: string, attrs: unknown) => {
            db.updatedUsers.push({ id, attrs });
            return { data: null, error: db.updateUserError };
          },
        },
      },
      functions: {
        invoke: async (name: string, options: unknown) => {
          db.invokes.push({ name, options });
          return db.invoke;
        },
      },
    }),
  }));
}

export const UID = '11111111-1111-4111-8111-111111111111';

/* ── server actions ─────────────────────────────────────────────────────── */

type Fn = (fd: FormData) => Promise<unknown>;

/**
 * Every form action reachable from a server-rendered tree, by function name.
 * Walks elements and their props, expanding function components where that is
 * possible outside a render (server components; client ones with hooks are skipped).
 */
export async function actionsOf(node: unknown): Promise<Record<string, Fn>> {
  const found: Record<string, Fn> = {};
  const seen = new Set<unknown>();
  async function walk(n: unknown, depth: number): Promise<void> {
    if (depth > 40 || n == null || typeof n !== 'object' || seen.has(n)) return;
    seen.add(n);
    if (Array.isArray(n)) {
      for (const c of n) await walk(c, depth + 1);
      return;
    }
    if (n instanceof Promise) {
      await walk(await n.catch(() => null), depth + 1);
      return;
    }
    if (!isValidElement(n)) return;
    const props = (n.props ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(props)) {
      if (typeof v === 'function' && /action/i.test(k) && v.name) found[v.name] = v as Fn;
      else if (typeof v === 'object') await walk(v, depth + 1);
    }
    if (typeof n.type === 'function') {
      try {
        await walk(await (n.type as (p: unknown) => ReactNode)(props), depth + 1);
      } catch {
        // a client component calling hooks outside a render: its props were already walked
      }
    }
  }
  await walk(node, 0);
  return found;
}

/** Run an action with these fields; returns where it redirected to (or the error message). */
export async function submit(
  fn: Fn | undefined,
  fields: Record<string, string | string[]> = {},
): Promise<string> {
  if (!fn) throw new Error('no such action');
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    for (const one of Array.isArray(v) ? v : [v]) fd.append(k, one);
  }
  try {
    await fn(fd);
    return 'returned';
  } catch (e) {
    const m = (e as Error).message;
    return m.startsWith('redirect:') ? decodeURIComponent(m.slice(9)) : `threw:${m}`;
  }
}

/** Load a page module and call it with these search params and route params. */
export async function pageTree(
  load: () => Promise<unknown>,
  searchParams: Record<string, string> = {},
  params: Record<string, string> = { id: UID },
): Promise<unknown> {
  const mod = (await load()) as { default: (p: unknown) => unknown };
  return mod.default({
    searchParams: Promise.resolve(searchParams),
    params: Promise.resolve(params),
  });
}
