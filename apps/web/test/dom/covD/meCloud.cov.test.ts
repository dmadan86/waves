import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** A plain stub, not vi.fn: a vi.fn switched from resolving to throwing leaks the throw in vitest 4. */
let impl: (...a: unknown[]) => unknown = () => undefined;
const calls: unknown[][] = [];
const invoke = {
  mockResolvedValue: (v: unknown) => {
    impl = async () => v;
  },
  mockImplementation: (f: (...a: unknown[]) => unknown) => {
    impl = f;
  },
  mockReset: () => {
    impl = () => undefined;
    calls.length = 0;
  },
  mock: { calls },
};
vi.mock('@/lib/waves', () => ({
  supabase: {
    functions: {
      invoke: (...a: unknown[]) => {
        calls.push(a);
        return impl(...a);
      },
    },
  },
  waves: {},
}));

type Mod = typeof import('../../../src/lib/meCloud');
let m: Mod;
beforeAll(async () => {
  m = await import('../../../src/lib/meCloud');
});
beforeEach(() => invoke.mockReset());

const refusal = (status: number, body?: unknown) => ({
  data: null,
  error: Object.assign(new Error('x'), {
    context: new Response(body === undefined ? 'not json' : JSON.stringify(body), { status }),
  }),
});
const req = { importId: 'i1', pages: [], hints: {} } as unknown as Parameters<
  Mod['callParseStatement']
>[0];

describe('callParseStatement', () => {
  it('validates the rows the server sent and passes the quota through', async () => {
    invoke.mockResolvedValue({
      data: {
        currency: 'inr',
        openingBalance: null,
        rows: [
          { description: 'Coffee', amount: '1500', direction: 'debit', date: '2026-01-02' },
          { isTotalOrSummary: true },
        ],
        continuation: 'next',
        quota: { used: 2, limit: '5' },
      },
      error: null,
    });
    const out = await m.callParseStatement({ ...req, continuation: 'c0' } as typeof req);
    expect(out.kind).toBe('ok');
    if (out.kind !== 'ok') return;
    expect(out.rows).toHaveLength(1);
    expect(out.currency).toBe('INR');
    expect(out.continuation).toBe('next');
    expect(out.quota).toEqual({ used: 2, limit: 5 });
    expect((invoke.mock.calls[0]![1] as { body: Record<string, unknown> }).body.continuation).toBe(
      'c0',
    );
  });

  it('reads no continuation or quota when absent, and refuses malformed answers', async () => {
    invoke.mockResolvedValue({ data: { rows: [] }, error: null });
    const ok = await m.callParseStatement(req);
    expect(ok).toMatchObject({ kind: 'ok', continuation: null, quota: null });
    expect(
      'continuation' in (invoke.mock.calls[0]![1] as { body: Record<string, unknown> }).body,
    ).toBe(false);
    invoke.mockResolvedValue({ data: null, error: null });
    expect((await m.callParseStatement(req)).kind).toBe('error');
  });

  it.each([
    [402, {}, 'paid'],
    [400, { code: 'STATEMENT_IMPORT_PAID' }, 'paid'],
    [400, { code: 'STATEMENT_QUOTA_REACHED', used: 3, limit: 3 }, 'quota'],
    [400, { code: 'INVALID_CONTINUATION' }, 'expired'],
    [400, { code: 'TOO_MANY_ROWS_IN_PAGES' }, 'dense'],
    [400, { code: 'STATEMENT_SCAN_REFUSED' }, 'refused'],
    [429, undefined, 'rate'],
    [503, {}, 'unavailable'],
    [500, {}, 'error'],
  ])('maps a %i refusal to %s', async (status, body, kind) => {
    invoke.mockResolvedValue(refusal(status, body));
    const out = await m.callParseStatement(req);
    expect(out.kind).toBe(kind);
    if (out.kind === 'quota') expect(out).toMatchObject({ used: 3, limit: 3 });
  });

  it('treats an error without a response, or a throw, as an error', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('net') });
    expect((await m.callParseStatement(req)).kind).toBe('error');
    invoke.mockImplementation(() => {
      throw new Error('boom');
    });
    expect((await m.callParseStatement(req)).kind).toBe('error');
  });
});

describe('fetchFreeFirst', () => {
  it('is true only when the server says so', async () => {
    invoke.mockResolvedValue({ data: { freeFirst: true }, error: null });
    expect(await m.fetchFreeFirst()).toBe(true);
    expect(calls[0]![1]).toEqual({ body: { status: true } });
    invoke.mockResolvedValue({ data: { freeFirst: true }, error: new Error('x') });
    expect(await m.fetchFreeFirst()).toBe(false);
    invoke.mockResolvedValue({ data: null, error: null });
    expect(await m.fetchFreeFirst()).toBe(false);
    invoke.mockImplementation(() => {
      throw new Error('x');
    });
    expect(await m.fetchFreeFirst()).toBe(false);
  });
});

describe('askSpending', () => {
  const q = { question: 'food?', from: '2026-01-01', to: '2026-01-31' };
  it('returns a well-formed answer', async () => {
    invoke.mockResolvedValue({ data: { answer: 'Lots', facts: [] }, error: null });
    expect(await m.askSpending(q)).toEqual({ ok: true, answer: { answer: 'Lots', facts: [] } });
    expect(calls[0]).toEqual(['spending-ask', { body: q }]);
  });
  it.each([
    [402, 'paid'],
    [429, 'rate'],
    [422, 'invalid'],
    [500, 'error'],
  ])('maps %i to %s', async (status, reason) => {
    invoke.mockResolvedValue(refusal(status, {}));
    expect(await m.askSpending(q)).toEqual({ ok: false, reason });
  });
  it('refuses a malformed answer and survives a throw', async () => {
    invoke.mockResolvedValue({ data: { answer: 1 }, error: null });
    expect(await m.askSpending(q)).toEqual({ ok: false, reason: 'error' });
    invoke.mockImplementation(() => {
      throw new Error('x');
    });
    expect(await m.askSpending(q)).toEqual({ ok: false, reason: 'error' });
  });
});
