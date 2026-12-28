/**
 * A Supabase project in memory, behind `fetch`.
 *
 * The real supabase-js runs against it, so a test sees the filters, ordering,
 * error objects and headers the client really produces, not a mock's idea of
 * them. It has no RLS: put in `tables` only what the caller may see. A filter it
 * does not know throws, so a test cannot pass because a filter was ignored.
 */

import { testUuid } from './people.js';

type Row = Record<string, unknown>;
type Failure = { error: { code?: string; message: string }; status?: number };
type Answer = { data: unknown } | Failure;

export interface FakeCall {
  readonly kind: 'table' | 'rpc' | 'function' | 'auth';
  readonly name: string;
  readonly method: string;
  readonly body: unknown;
  readonly query: URLSearchParams;
  readonly authorization: string | null;
  /** The Postgres schema the client asked for. */
  readonly schema: string;
}

export interface FakeSupabase {
  readonly url: string;
  readonly fetch: typeof fetch;
  tables: Record<string, Row[]>;
  /** By name. Anything not listed answers PGRST202, like a missing function. */
  rpcs: Record<string, (args: Row, call: FakeCall) => Answer>;
  functions: Record<string, (body: Row, call: FakeCall) => { status?: number; body: unknown }>;
  /** Refuse any request to a table, as the database would. */
  refuse: Record<string, Failure>;
  /** Columns besides `id` that may not repeat, by table; a repeat answers 23505. */
  unique: Record<string, string>;
  /** Tables whose every write takes the next `updated_seq`, as the trigger does. */
  sequenced: string[];
  /** Who the bearer token belongs to, for `auth.getUser()`. */
  userOf: (token: string) => Row | null;
  calls: FakeCall[];
  callsTo(name: string): FakeCall[];
}

/** Commas at the top level only: `a.eq.1,and(b.eq.2,c.lt.3)`. */
function splitTop(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= list.length; i += 1) {
    const ch = list[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (i === list.length || (ch === ',' && depth === 0)) {
      out.push(list.slice(start, i));
      start = i + 1;
    }
  }
  return out;
}

function test(row: Row, column: string, condition: string): boolean {
  const value = column.split('.').reduce<unknown>((at, key) => (at as Row | null)?.[key], row);
  const dot = condition.indexOf('.');
  const op = condition.slice(0, dot);
  const operand = condition.slice(dot + 1);
  if (op === 'not') return !test(row, column, operand);
  if (op === 'is') {
    if (operand !== 'null') throw new Error(`fake supabase: is.${operand}`);
    return value === null || value === undefined;
  }
  if (value === null || value === undefined) return false;
  if (op === 'eq') return String(value) === operand;
  if (op === 'in') {
    return operand
      .slice(1, -1)
      .split(',')
      .map((v) => v.replace(/^"|"$/g, ''))
      .includes(String(value));
  }
  const order = typeof value === 'number' ? value - Number(operand) : compare(value, operand);
  if (op === 'lt') return order < 0;
  if (op === 'lte') return order <= 0;
  if (op === 'gt') return order > 0;
  if (op === 'gte') return order >= 0;
  throw new Error(`fake supabase: unknown operator "${op}"`);
}

const compare = (a: unknown, b: unknown): number =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a) < String(b)
      ? -1
      : String(a) > String(b)
        ? 1
        : 0;

function logic(row: Row, expression: string): boolean {
  if (expression.startsWith('and(')) {
    return splitTop(expression.slice(4, -1)).every((part) => logic(row, part));
  }
  const dot = expression.indexOf('.');
  return test(row, expression.slice(0, dot), expression.slice(dot + 1));
}

const RESERVED = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns']);

function filtered(rows: readonly Row[], query: URLSearchParams): Row[] {
  const filters: [string, string][] = [];
  query.forEach((value, key) => filters.push([key, value]));
  let out = rows.filter((row) =>
    filters.every(([key, value]) => {
      if (RESERVED.has(key)) return true;
      if (key === 'or') return splitTop(value.slice(1, -1)).some((part) => logic(row, part));
      return test(row, key, value);
    }),
  );
  const order = query.get('order');
  if (order) {
    const keys = order.split(',').map((entry) => entry.split('.'));
    out = [...out].sort((a, b) => {
      for (const [column, direction] of keys) {
        const by = compare(a[column!], b[column!]);
        if (by !== 0) return direction === 'desc' ? -by : by;
      }
      return 0;
    });
  }
  const from = Number(query.get('offset') ?? 0);
  const limit = query.get('limit');
  return out.slice(from, limit ? from + Number(limit) : undefined);
}

const reply = (body: unknown, status = 200): Response =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });

export function fakeSupabase(): FakeSupabase {
  const url = 'https://backend.example.test';
  let created = 0;

  const answer = async (request: Request): Promise<Response> => {
    const { pathname, searchParams: query } = new URL(request.url);
    const text = await request.text();
    const body: unknown = text ? JSON.parse(text) : null;
    const authorization = request.headers.get('authorization');
    const schema =
      request.headers.get('content-profile') ?? request.headers.get('accept-profile') ?? 'public';
    const wantsOne = request.headers.get('accept')?.includes('pgrst.object') ?? false;
    const log = (kind: FakeCall['kind'], name: string): FakeCall => {
      const call = { kind, name, method: request.method, body, query, authorization, schema };
      fake.calls.push(call);
      return call;
    };
    const rowsReply = (rows: Row[]): Response => {
      if (!wantsOne) return reply(rows);
      return rows.length === 1
        ? reply(rows[0])
        : reply({ code: 'PGRST116', message: `${rows.length} rows` }, 406);
    };

    if (pathname === '/auth/v1/user') {
      log('auth', 'user');
      const user = fake.userOf((authorization ?? '').replace(/^Bearer /, ''));
      return user ? reply(user) : reply({ code: 401, msg: 'invalid JWT' }, 401);
    }

    const fn = /^\/functions\/v1\/([^/]+)$/.exec(pathname)?.[1];
    if (fn) {
      const handler = fake.functions[fn];
      if (!handler) return reply({ message: 'no such function' }, 404);
      const out = handler((body ?? {}) as Row, log('function', fn));
      return reply(out.body, out.status ?? 200);
    }

    const rpc = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(pathname)?.[1];
    if (rpc) {
      const call = log('rpc', rpc);
      const out = fake.rpcs[rpc]?.((body ?? {}) as Row, call) ?? {
        error: { code: 'PGRST202', message: `no function ${rpc}` },
        status: 404,
      };
      if ('error' in out) return reply(out.error, out.status ?? 400);
      return Array.isArray(out.data) ? rowsReply(filtered(out.data, query)) : reply(out.data);
    }

    const table = /^\/rest\/v1\/([^/]+)$/.exec(pathname)?.[1];
    if (!table) throw new Error(`fake supabase: ${request.method} ${pathname}`);
    log('table', table);
    const refusal = fake.refuse[table];
    if (refusal) return reply(refusal.error, refusal.status ?? 400);
    const rows = (fake.tables[table] ??= []);
    if (request.method === 'GET') return rowsReply(filtered(rows, query));
    if (request.method === 'HEAD') {
      const count = filtered(rows, query).length;
      return new Response(null, { headers: { 'content-range': `*/${count}` } });
    }

    const returning = request.headers.get('prefer')?.includes('return=representation') ?? false;
    const sequence = fake.sequenced.includes(table)
      ? { updated_seq: 1 + Math.max(0, ...rows.map((row) => Number(row.updated_seq ?? 0))) }
      : {};
    let touched: Row[];
    if (request.method === 'PATCH') {
      touched = filtered(rows, query);
      for (const row of touched) Object.assign(row, body, sequence);
    } else if (request.method === 'POST') {
      const resolution = request.headers.get('prefer') ?? '';
      const upsert = resolution.includes('resolution=merge-duplicates');
      const ignore = resolution.includes('resolution=ignore-duplicates');
      const target = query.get('on_conflict')?.split(',') ?? ['id'];
      // What is stored, not what was sent: an upsert keeps columns it was not given.
      touched = [];
      const before = rows.length;
      const unique = fake.unique[table];
      for (const row of (Array.isArray(body) ? body : [body]) as Row[]) {
        row.id ??= testUuid(0xfff, (created += 1));
        const existing = rows.find(
          (r) =>
            target.every((key) => r[key] !== undefined && r[key] === row[key]) ||
            (unique !== undefined && r[unique] === row[unique]),
        );
        if (existing && ignore) continue;
        if (existing && !upsert) {
          rows.length = before; // one bad row refuses the whole insert
          return reply({ code: '23505', message: 'duplicate key' }, 409);
        }
        const stored = existing ?? {};
        Object.assign(stored, row, sequence);
        if (!existing) rows.push(stored);
        if (!touched.includes(stored)) touched.push(stored);
      }
    } else if (request.method === 'DELETE') {
      touched = filtered(rows, query);
      fake.tables[table] = rows.filter((row) => !touched.includes(row));
    } else {
      throw new Error(`fake supabase: ${request.method} on ${table}`);
    }
    return returning ? rowsReply(touched) : reply(null, 204);
  };

  const fake: FakeSupabase = {
    url,
    fetch: ((input: Request | URL | string, init?: RequestInit) =>
      answer(new Request(input as string, init))) as typeof fetch,
    tables: {},
    rpcs: {},
    functions: {},
    refuse: {},
    unique: {},
    sequenced: [],
    userOf: () => null,
    calls: [],
    callsTo: (name) => fake.calls.filter((call) => call.name === name),
  };
  return fake;
}
