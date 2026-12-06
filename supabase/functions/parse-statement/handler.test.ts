/**
 * The whole parse-statement flow with stubbed Supabase and model: gating order,
 * the file-level quota with continuation tokens, refunds, input validation,
 * redaction as a second line of defence and the shape of what comes back.
 */

import { describe, expect, it, vi } from 'vitest';

import { HttpError } from '../_shared/auth.ts';
import {
  CHUNK_FEATURE,
  DEFAULT_MODELS,
  FEATURE,
  FREE_FEATURE,
  handleParseStatement,
  MAX_CHUNKS_PER_IMPORT,
  MONTHLY_REQUEST_LIMIT,
  SYSTEM_PROMPT,
  type Deps,
} from './handler.ts';

const ME = 'profile-me';
const NOW = 1_760_000_000_000;

const JPEG = (() => {
  const bytes = new Uint8Array(64);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return btoa(String.fromCharCode(...bytes));
})();

const goodRow = {
  date: '2026-10-01',
  dateText: '01/10/26',
  description: 'UPI-SWIGGY-SWIGGY@ICICI-627412345678-ORDER',
  amount: '45000',
  direction: 'debit',
  ref: '627412345678',
  balance: '4955000',
  confidence: 0.95,
  isTotalOrSummary: false,
};

function modelReply(extraction?: unknown, over: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({
      choices: [
        {
          finish_reason: 'stop',
          message: {
            content: JSON.stringify(
              extraction ?? { currency: 'INR', openingBalance: '5000000', rows: [goodRow] },
            ),
          },
        },
      ],
      usage: { prompt_tokens: 1800, completion_tokens: 300 },
      ...over,
    }),
  );
}

function makeDeps(
  over: {
    enabled?: unknown;
    gateError?: boolean;
    quota?: Record<string, unknown> | null;
    chunkAllowed?: boolean;
    sessionAllowed?: boolean;
    fetchImpl?: (url: string, init: RequestInit) => Response | Promise<Response>;
    env?: Record<string, string>;
    rateLimit?: () => Promise<void>;
    signedIn?: boolean;
    /** The statement_import flag row, and the months the free one was used in. */
    flagOn?: boolean;
    freeUsedCounts?: number[];
    reserveFree?: Record<string, unknown>;
  } = {},
) {
  const rpc = vi.fn(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'waves_statement_import_enabled') {
      return over.gateError
        ? { data: null, error: { message: 'boom' } }
        : { data: over.enabled ?? true, error: null };
    }
    if (name === 'waves_statement_import_quota') {
      return {
        data:
          over.quota === undefined
            ? { used: 4, limit: 30, tier: 'pro', allowed: true }
            : over.quota,
        error: null,
      };
    }
    if (name === 'waves_ai_usage_reserve') {
      if (args?.p_feature === FREE_FEATURE) {
        return {
          data: over.reserveFree ?? { used: 1, limit: 1, allowed: true, month: '2026-10' },
          error: null,
        };
      }
      return {
        data: { used: 1, limit: MONTHLY_REQUEST_LIMIT, allowed: over.chunkAllowed ?? true },
        error: null,
      };
    }
    if (name === 'waves_statement_import_chunk') {
      return { data: { chunks: 1, limit: 24, allowed: over.sessionAllowed ?? true }, error: null };
    }
    return { data: 0, error: null };
  });
  // from('feature_flags' | 'ai_usage').select().eq()...: a thenable query stub.
  const from = vi.fn((table: string) => {
    const result =
      table === 'feature_flags'
        ? { data: over.flagOn ? { enabled: true } : null, error: null }
        : { data: (over.freeUsedCounts ?? []).map((count) => ({ count })), error: null };
    const q: Record<string, unknown> = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => result,
      then: (resolve: (r: unknown) => unknown) => resolve(result),
    };
    return q;
  });
  const fetchMock = vi.fn(over.fetchImpl ?? (async () => modelReply()));
  const rateLimit = vi.fn(over.rateLimit ?? (async () => undefined));
  const deps: Deps = {
    env: (n) =>
      ({ OPENROUTER_API_KEY: 'key', SUPABASE_SERVICE_ROLE_KEY: 'service-secret', ...over.env })[n],
    caller: {
      auth: {
        getUser: async () =>
          over.signedIn === false
            ? { data: { user: null }, error: { message: 'no' } }
            : { data: { user: { id: ME } }, error: null },
      },
    } as unknown as Deps['caller'],
    service: { rpc, from } as unknown as Deps['service'],
    fetch: fetchMock as unknown as typeof fetch,
    now: () => NOW,
    rateLimit,
  };
  return { deps, rpc, fetchMock, rateLimit };
}

function req(body: unknown, init: RequestInit = {}): Request {
  return new Request('https://x.test/parse-statement', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  });
}

const goodBody = (over: Record<string, unknown> = {}) => ({
  importId: 'import-0001-abcd',
  pages: [
    {
      kind: 'text',
      page: 1,
      text: 'Date Narration Withdrawal Deposit Balance\n01/10/26 UPI-X 450.00 49,550.00',
    },
  ],
  hints: {
    currency: 'INR',
    today: '2026-10-12',
    locale: 'en-IN',
    country: 'IN',
    bank: 'HDFC Bank',
  },
  ...over,
});

async function refusal(promise: Promise<Response>): Promise<HttpError> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(HttpError);
    return error as HttpError;
  }
  throw new Error('expected a refusal');
}

const rpcNames = (rpc: ReturnType<typeof makeDeps>['rpc']) => rpc.mock.calls.map((c) => c[0]);

describe('success', () => {
  it('returns validated rows, the quota, a continuation, and calls the model as the plan says', async () => {
    const { deps, rpc, fetchMock } = makeDeps();
    const res = await handleParseStatement(req(goodBody()), deps);
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0]).toMatchObject({
      amount: '45000',
      direction: 'debit',
      ref: '627412345678',
      balance: '4955000',
      date: '2026-10-01',
    });
    expect(out.currency).toBe('INR');
    expect(out.openingBalance).toBe('5000000');
    expect(out.balance).toEqual({ checked: 1, failed: 0 });
    expect(out.quota).toEqual({ used: 4, limit: 30 });
    expect(out.model).toBe(DEFAULT_MODELS[0]);
    expect(out.continuation).toMatch(/^\d+\.[0-9a-f]{64}$/);

    expect(rpcNames(rpc)).toEqual([
      'waves_statement_import_enabled',
      'waves_statement_import_chunk',
      'waves_statement_import_quota',
      'waves_ai_usage_reserve',
    ]);
    expect(rpc.mock.calls[1]![1]).toEqual({
      p_profile: ME,
      p_import_id: 'import-0001-abcd',
      p_max_chunks: MAX_CHUNKS_PER_IMPORT,
    });
    expect(rpc.mock.calls[2]![1]).toEqual({ p_profile: ME, p_pro_limit: 30 });
    expect(rpc.mock.calls[3]![1]).toEqual({
      p_profile: ME,
      p_feature: CHUNK_FEATURE,
      p_limit: MONTHLY_REQUEST_LIMIT,
    });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const sent = JSON.parse((init as RequestInit).body as string);
    expect(sent.model).toBe(DEFAULT_MODELS[0]);
    expect(sent.provider).toEqual({ data_collection: 'deny' });
    expect(sent.response_format.json_schema).toMatchObject({ name: 'statement', strict: true });
    expect(sent.messages[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    const userText = (sent.messages[1].content as { text: string }[]).map((p) => p.text).join('\n');
    expect(userText).toContain('<page number="1">');
    expect(userText).toContain('"today":"2026-10-12"');
    expect(userText).toContain('HDFC Bank');
  });

  it('uses the same model chain as the screenshot import, and the override when set', async () => {
    const a = makeDeps({ env: { IMPORT_VISION_MODEL: 'vendor/a' } });
    await handleParseStatement(req(goodBody()), a.deps);
    expect(JSON.parse((a.fetchMock.mock.calls[0]![1] as RequestInit).body as string).model).toBe(
      'vendor/a',
    );
    const b = makeDeps({
      env: { STATEMENT_IMPORT_MODEL: 'vendor/s', IMPORT_VISION_MODEL: 'vendor/a' },
    });
    await handleParseStatement(req(goodBody()), b.deps);
    expect(JSON.parse((b.fetchMock.mock.calls[0]![1] as RequestInit).body as string).model).toBe(
      'vendor/s',
    );
  });

  it('flags a row the statement’s own balance disproves, so it starts unticked', async () => {
    const bad = { ...goodRow, balance: '1' };
    const { deps } = makeDeps({
      fetchImpl: async () =>
        modelReply({ currency: 'INR', openingBalance: '5000000', rows: [bad] }),
    });
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.rows[0].warnings).toContain('balance_mismatch');
    expect(out.balance).toEqual({ checked: 1, failed: 1 });
  });

  it('sends image pages to the model as images', async () => {
    const { deps, fetchMock } = makeDeps();
    const body = goodBody({
      pages: [{ kind: 'image', page: 2, base64: JPEG, mimeType: 'image/jpeg' }],
    });
    expect((await handleParseStatement(req(body), deps)).status).toBe(200);
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(sent.messages[1].content.some((p: { type: string }) => p.type === 'image_url')).toBe(
      true,
    );
  });

  it('masks account numbers again on the server, in case the app forgot', async () => {
    const { deps, fetchMock } = makeDeps();
    const body = goodBody({
      pages: [
        {
          kind: 'text',
          page: 1,
          text: '01/10/26 NEFT TO A/C No. 50100123456789 RENT 5,000.00 9,000.00\n02/10/26 UPI-X-9876543210@ybl-627412345678 1.00 8.00',
        },
      ],
    });
    await handleParseStatement(req(body), deps);
    const sentText = (fetchMock.mock.calls[0]![1] as RequestInit).body as string;
    expect(sentText).not.toContain('50100123456789');
    expect(sentText).not.toContain('9876543210');
    expect(sentText).toContain('XXXXXXXXXX6789');
    expect(sentText).toContain('627412345678');
  });

  it('logs metadata only: no description, no amount, no text', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const { deps } = makeDeps();
    await handleParseStatement(req(goodBody()), deps);
    const line = String(info.mock.calls[0]![0]);
    info.mockRestore();
    expect(JSON.parse(line)).toMatchObject({ fn: 'parse-statement', rows: 1, pages: 1 });
    expect(line).not.toMatch(/SWIGGY|45000|UPI/);
  });
});

describe('other countries', () => {
  it('passes the country\u2019s day/month order as a default, and tells the model the statement wins', async () => {
    const { deps, fetchMock } = makeDeps();
    const body = goodBody({
      hints: {
        currency: 'USD',
        today: '2026-10-12',
        locale: 'en-US',
        country: 'US',
        dateOrder: 'mdy',
      },
    });
    await handleParseStatement(req(body), deps);
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    const userText = (sent.messages[1].content as { text: string }[]).map((p) => p.text).join('\n');
    expect(userText).toContain('"dateOrder":"mdy"');
    expect(userText).toContain('"defaultCurrency":"USD"');
    expect(sent.messages[0].content).toMatch(/MM\/DD\/YYYY/);
    expect(sent.messages[0].content).toMatch(/follow the statement over the hint/);
    expect(sent.messages[0].content).toMatch(/do not guess/);
  });

  it('ignores a dateOrder it does not know', async () => {
    const { deps, fetchMock } = makeDeps();
    await handleParseStatement(req(goodBody({ hints: { dateOrder: 'ymd' } })), deps);
    const sent = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(JSON.stringify(sent.messages[1].content)).toContain('dateOrder\\":null');
  });

  it('a row with a date the model could not settle comes back flagged, not guessed', async () => {
    const { deps } = makeDeps({
      fetchImpl: async () =>
        modelReply({
          currency: 'GBP',
          openingBalance: null,
          rows: [{ ...goodRow, date: null, dateText: '03/04/2026', balance: null }],
        }),
    });
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.currency).toBe('GBP');
    expect(out.rows[0].date).toBeNull();
    expect(out.rows[0].warnings).toContain('bad_date');
  });
});

describe('one file is one use', () => {
  async function firstContinuation() {
    const first = makeDeps();
    const out = await (await handleParseStatement(req(goodBody()), first.deps)).json();
    return out.continuation as string;
  }

  it('a follow-up request with the file’s continuation does not reserve the file again', async () => {
    const continuation = await firstContinuation();
    const { deps, rpc } = makeDeps();
    const out = await (await handleParseStatement(req(goodBody({ continuation })), deps)).json();
    expect(rpcNames(rpc)).toEqual([
      'waves_statement_import_enabled',
      'waves_statement_import_chunk',
      'waves_ai_usage_reserve',
    ]);
    expect(out.quota).toBeNull();
    expect(out.continuation).toBe(continuation);
  });

  it('refuses a continuation for another import, another person, a forged one and an expired one', async () => {
    const continuation = await firstContinuation();
    const { deps } = makeDeps();
    for (const bad of [
      { importId: 'another-import-id', continuation },
      { continuation: continuation.replace(/.$/, (c) => (c === '0' ? '1' : '0')) },
      { continuation: `${NOW - 1}.${continuation.split('.')[1]}` },
      { continuation: 'garbage' },
    ]) {
      const error = await refusal(handleParseStatement(req(goodBody(bad)), deps));
      expect(error.status).toBe(403);
      expect(error.code).toBe('INVALID_CONTINUATION');
    }
    const other = makeDeps({ env: { STATEMENT_IMPORT_SIGNING_KEY: 'a-different-key' } });
    expect(
      (await refusal(handleParseStatement(req(goodBody({ continuation })), other.deps))).status,
    ).toBe(403);
  });

  it('counts every request on the request counter, and refuses when it is spent', async () => {
    const continuation = await firstContinuation();
    const { deps, fetchMock } = makeDeps({ chunkAllowed: false });
    const error = await refusal(handleParseStatement(req(goodBody({ continuation })), deps));
    expect(error.status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps both meters when the model fails on a file’s first request: it was asked', async () => {
    const { deps, rpc } = makeDeps({ fetchImpl: async () => new Response('x', { status: 500 }) });
    const error = await refusal(handleParseStatement(req(goodBody()), deps));
    expect(error.status).toBe(502);
    expect(rpc.mock.calls.filter((c) => c[0] === 'waves_ai_usage_refund')).toHaveLength(0);
  });

  it('keeps the request counter when a follow-up request fails at the model', async () => {
    const continuation = await firstContinuation();
    const { deps, rpc } = makeDeps({ fetchImpl: async () => new Response('x', { status: 500 }) });
    await refusal(handleParseStatement(req(goodBody({ continuation })), deps));
    expect(rpc.mock.calls.filter((c) => c[0] === 'waves_ai_usage_refund')).toHaveLength(0);
  });

  it('refunds the file (naming its month) when the request meter refuses before any model call', async () => {
    const { deps, rpc } = makeDeps({ chunkAllowed: false });
    const error = await refusal(handleParseStatement(req(goodBody()), deps));
    expect(error.status).toBe(429);
    const refunds = rpc.mock.calls.filter((c) => c[0] === 'waves_ai_usage_refund').map((c) => c[1]);
    expect(refunds).toEqual([{ p_profile: ME, p_feature: FEATURE, p_month: null }]);
  });
});

describe('gating order', () => {
  it('405 for anything but POST, 503 when unconfigured', async () => {
    const { deps } = makeDeps();
    expect(
      (await refusal(handleParseStatement(new Request('https://x.test/', { method: 'GET' }), deps)))
        .status,
    ).toBe(405);
    const bare = makeDeps({ env: { OPENROUTER_API_KEY: '' } });
    expect((await refusal(handleParseStatement(req(goodBody()), bare.deps))).status).toBe(503);
  });

  it('401 when not signed in, before anything is spent', async () => {
    const { deps, rpc } = makeDeps({ signedIn: false });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('402 for someone who is not on Pro, before rate limit, quota or model', async () => {
    const { deps, rpc, rateLimit, fetchMock } = makeDeps({ enabled: false });
    const error = await refusal(handleParseStatement(req(goodBody()), deps));
    expect(error.status).toBe(402);
    expect(error.code).toBe('STATEMENT_IMPORT_PAID');
    expect(rpcNames(rpc)).toEqual(['waves_statement_import_enabled']);
    expect(rateLimit).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('503 when the gate itself errors (never a free pass)', async () => {
    const { deps } = makeDeps({ gateError: true });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(503);
  });

  it('429 from the rate limiter, before the quota is touched', async () => {
    const { deps, rpc } = makeDeps({
      rateLimit: async () => {
        throw new HttpError(429, 'RATE_LIMITED', 'Slow down');
      },
    });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(429);
    expect(rpcNames(rpc)).toEqual(['waves_statement_import_enabled']);
  });

  it('429 with the numbers when the month’s files are used up, and no model call', async () => {
    const { deps, fetchMock } = makeDeps({
      quota: { used: 30, limit: 30, tier: 'pro', allowed: false },
    });
    const res = await handleParseStatement(req(goodBody()), deps);
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({
      code: 'STATEMENT_QUOTA_REACHED',
      used: 30,
      limit: 30,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('input validation costs nothing', () => {
  it.each([
    ['no importId', goodBody({ importId: '' }), 400],
    ['no pages', goodBody({ pages: [] }), 400],
    [
      'too many pages',
      goodBody({
        pages: Array.from({ length: 6 }, (_, i) => ({ kind: 'text', page: i + 1, text: 'x' })),
      }),
      400,
    ],
    ['a page with no text', goodBody({ pages: [{ kind: 'text', page: 1, text: '  ' }] }), 400],
    ['a bad page number', goodBody({ pages: [{ kind: 'text', page: 0, text: 'x' }] }), 400],
    ['an unknown kind', goodBody({ pages: [{ kind: 'pdf', page: 1 }] }), 400],
    [
      'an unsupported image',
      goodBody({ pages: [{ kind: 'image', page: 1, base64: JPEG, mimeType: 'image/gif' }] }),
      415,
    ],
    [
      'an image whose bytes lie',
      goodBody({ pages: [{ kind: 'image', page: 1, base64: JPEG, mimeType: 'image/png' }] }),
      400,
    ],
    [
      'too much text',
      goodBody({ pages: [{ kind: 'text', page: 1, text: 'x'.repeat(60_001) }] }),
      413,
    ],
  ])('%s -> %i', async (_name, body, status) => {
    const { deps, rpc, fetchMock } = makeDeps();
    const error = await refusal(handleParseStatement(req(body), deps));
    expect(error.status).toBe(status);
    expect(rpcNames(rpc)).toEqual(['waves_statement_import_enabled']);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('400 for a body that is not JSON, 413 for one that is too large', async () => {
    const { deps } = makeDeps();
    expect((await refusal(handleParseStatement(req('nope'), deps))).status).toBe(400);
    expect(
      (
        await refusal(
          handleParseStatement(
            req(goodBody(), { headers: { 'content-length': String(13 * 1024 * 1024) } }),
            deps,
          ),
        )
      ).status,
    ).toBe(413);
  });
});

describe('the model', () => {
  it('tries the next model when the first fails, and stops at the first valid reading', async () => {
    let calls = 0;
    const { deps, fetchMock } = makeDeps({
      fetchImpl: async () => (calls++ === 0 ? new Response('x', { status: 500 }) : modelReply()),
    });
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.model).toBe(DEFAULT_MODELS[1]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retries without the effort knob on a 400', async () => {
    let calls = 0;
    const { deps, fetchMock } = makeDeps({
      fetchImpl: async () => (calls++ === 0 ? new Response('x', { status: 400 }) : modelReply()),
    });
    await handleParseStatement(req(goodBody()), deps);
    expect(
      JSON.parse((fetchMock.mock.calls[1]![1] as RequestInit).body as string).reasoning,
    ).toBeUndefined();
  });

  it('422 on a refusal and on a cut-off, without a refund', async () => {
    const refused = makeDeps({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ choices: [{ finish_reason: 'stop', message: { refusal: 'no' } }] }),
        ),
    });
    expect((await refusal(handleParseStatement(req(goodBody()), refused.deps))).status).toBe(422);
    const cut = makeDeps({
      fetchImpl: async () =>
        new Response(
          JSON.stringify({ choices: [{ finish_reason: 'length', message: { content: '{' } }] }),
        ),
    });
    const error = await refusal(handleParseStatement(req(goodBody()), cut.deps));
    expect(error.code).toBe('TOO_MANY_ROWS_IN_PAGES');
    expect(cut.rpc.mock.calls.some((c) => c[0] === 'waves_ai_usage_refund')).toBe(false);
  });

  it('502 when no model returns something usable', async () => {
    const { deps } = makeDeps({ fetchImpl: async () => modelReply({ nope: true }) });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(502);
  });

  it('drops rows the validator rejects and reports the count', async () => {
    const { deps } = makeDeps({
      fetchImpl: async () =>
        modelReply({
          currency: 'INR',
          openingBalance: null,
          rows: [
            goodRow,
            { ...goodRow, amount: '12.5' },
            { ...goodRow, description: 'Closing balance', isTotalOrSummary: true },
          ],
        }),
    });
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.rows).toHaveLength(1);
    expect(out.warnings).toEqual([
      { code: 'rows_dropped_invalid', count: 1 },
      { code: 'summary_rows_dropped', count: 1 },
    ]);
  });
});

describe('the first statement is free', () => {
  const free = { enabled: false, flagOn: true };
  const refunds = (rpc: ReturnType<typeof makeDeps>['rpc']) =>
    rpc.mock.calls.filter((c) => c[0] === 'waves_ai_usage_refund').map((c) => c[1]);

  it('lets a Free person who has not used it read the whole file, metered on the free feature', async () => {
    const { deps, rpc } = makeDeps(free);
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.rows).toHaveLength(1);
    expect(out.tier).toBe('free');
    expect(rpc).toHaveBeenCalledWith('waves_ai_usage_reserve', {
      p_profile: ME,
      p_feature: FREE_FEATURE,
      p_limit: 1,
    });
    expect(rpcNames(rpc)).not.toContain('waves_statement_import_quota');
  });

  it('blocks the second one, in any month, with the paywall code and no model call', async () => {
    const { deps, fetchMock } = makeDeps({ ...free, freeUsedCounts: [1] });
    const error = await refusal(handleParseStatement(req(goodBody()), deps));
    expect(error.status).toBe(402);
    expect(error.code).toBe('STATEMENT_IMPORT_PAID');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks a first request that loses the race for the one meter', async () => {
    const { deps, fetchMock } = makeDeps({
      ...free,
      reserveFree: { used: 1, limit: 1, allowed: false },
    });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(402);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('stays closed when the feature is switched off, and for a guest', async () => {
    const off = makeDeps({ enabled: false, flagOn: false });
    expect((await refusal(handleParseStatement(req(goodBody()), off.deps))).status).toBe(402);
    const guest = makeDeps(free);
    (guest.deps.caller as unknown as { auth: { getUser: unknown } }).auth.getUser = async () => ({
      data: { user: { id: ME, is_anonymous: true } },
      error: null,
    });
    expect((await refusal(handleParseStatement(req(goodBody()), guest.deps))).status).toBe(402);
  });

  it('gives the free one back when the read fails, even after the model was asked', async () => {
    const { deps, rpc } = makeDeps({
      ...free,
      fetchImpl: async () => new Response('x', { status: 500 }),
    });
    expect((await refusal(handleParseStatement(req(goodBody()), deps))).status).toBe(502);
    expect(refunds(rpc)).toEqual([{ p_profile: ME, p_feature: FREE_FEATURE, p_month: '2026-10' }]);
  });

  it('lets the file’s later requests through on its continuation, and never refunds from one', async () => {
    const first = makeDeps(free);
    const { continuation } = await (await handleParseStatement(req(goodBody()), first.deps)).json();
    // Rows were delivered by chunk 1: the free one is consumed, yet the same file may go on.
    const next = makeDeps({ ...free, freeUsedCounts: [1] });
    const out = await (
      await handleParseStatement(req(goodBody({ continuation })), next.deps)
    ).json();
    expect(out.continuation).toBe(continuation);
    const bad = makeDeps({
      ...free,
      freeUsedCounts: [1],
      fetchImpl: async () => new Response('x', { status: 500 }),
    });
    for (let i = 0; i < 2; i += 1) {
      // The same continuation replayed: still no refund, however often it fails.
      await refusal(handleParseStatement(req(goodBody({ continuation })), bad.deps));
    }
    expect(refunds(bad.rpc)).toHaveLength(0);
  });

  it('refunds when the first chunk fails with no rows delivered, once per reservation', async () => {
    const { deps, rpc } = makeDeps({
      ...free,
      fetchImpl: async () => new Response('x', { status: 500 }),
    });
    await refusal(handleParseStatement(req(goodBody()), deps));
    expect(refunds(rpc)).toHaveLength(1);
  });

  it('answers a status question without spending anything', async () => {
    const open = makeDeps(free);
    const a = await (await handleParseStatement(req({ status: true }), open.deps)).json();
    expect(a).toEqual({ paid: false, freeFirst: true, freeFirstUsed: false });
    const used = makeDeps({ ...free, freeUsedCounts: [1] });
    const b = await (await handleParseStatement(req({ status: true }), used.deps)).json();
    expect(b).toEqual({ paid: false, freeFirst: false, freeFirstUsed: true });
    const pro = makeDeps();
    const c = await (await handleParseStatement(req({ status: true }), pro.deps)).json();
    expect(c.paid).toBe(true);
    expect(rpcNames(open.rpc)).toEqual(['waves_statement_import_enabled']);
  });

  it('leaves Pro as it was: the paid meter, no free lookups', async () => {
    const { deps, rpc, from } = (() => {
      const m = makeDeps();
      return { ...m, from: (m.deps.service as unknown as { from: unknown }).from };
    })();
    const out = await (await handleParseStatement(req(goodBody()), deps)).json();
    expect(out.tier).toBe('pro');
    expect(rpcNames(rpc)).toContain('waves_statement_import_quota');
    expect(from).not.toHaveBeenCalled();
  });
});
