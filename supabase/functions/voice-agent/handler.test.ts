/**
 * The whole voice-agent flow with stubbed Supabase, Deepgram and Anthropic:
 * gating order, quota reserve/refund, escalation and the clarify fallback.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WAV_CLIP } from '../_shared/test/audio.ts';

import {
  breaker,
  DEEPSEEK_ESCALATION_MODEL,
  DEEPSEEK_PRIMARY_MODEL,
  ESCALATION_MODEL,
  clearContextCache,
  handleVoiceAgent,
  loadContext,
  llmChain,
  PRIMARY_MODEL,
  type Deps,
} from './handler.ts';

const ME = 'profile-me';

beforeEach(() => {
  clearContextCache();
  breaker.reset();
});

function table(rows: unknown[]) {
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const m of ['select', 'is', 'order', 'limit', 'in']) q[m] = chain;
  q.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null });
  return q;
}

function makeDeps(over: {
  enabled?: boolean;
  quota?: Record<string, unknown>;
  fetchImpl?: (url: string, init: RequestInit) => Response | Promise<Response>;
  env?: Record<string, string>;
  groups?: unknown[];
}) {
  const rpc = vi.fn(async (name: string) => {
    if (name === 'waves_voice_agent_enabled') return { data: over.enabled ?? true, error: null };
    if (name === 'waves_voice_agent_quota') {
      // Pro by default: the requests below send audio, which Free is refused
      // (cloud transcription is for Pro and the trial, like the live stream).
      return {
        data: over.quota ?? { used: 1, limit: 100, tier: 'pro', allowed: true },
        error: null,
      };
    }
    return { data: 0, error: null };
  });
  const tables: Record<string, unknown[]> = {
    groups: over.groups ?? [{ id: 'g1', name: 'Goa', type: 'trip', default_currency: 'INR' }],
    group_members: [
      {
        id: 'm-me',
        group_id: 'g1',
        profile_id: ME,
        ghost_name: null,
        profile: { display_name: 'Madan' },
      },
      { id: 'm-anu', group_id: 'g1', profile_id: null, ghost_name: 'Anu', profile: null },
    ],
    group_balances: [],
  };
  const fetchMock = vi.fn(over.fetchImpl ?? (async () => new Response('{}')));
  const deps: Deps = {
    env: (n) => ({ DEEPGRAM_API_KEY: 'dg', ANTHROPIC_API_KEY: 'an', ...over.env })[n],
    caller: {
      auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
      from: (t: string) => table(tables[t] ?? []),
    },
    service: { rpc },
    fetch: fetchMock as unknown as typeof fetch,
    now: () => 0,
    rateLimit: async () => undefined,
  };
  return { deps, rpc, fetchMock };
}

const request = (body: Record<string, unknown> = {}) =>
  new Request('https://x/voice-agent', {
    method: 'POST',
    body: JSON.stringify({
      schemaVersion: 1,
      audioBase64: WAV_CLIP,
      mimeType: 'audio/wav',
      durationMs: 4000,
      locale: 'en',
      today: '2026-10-07',
      groupId: 'g1',
      ...body,
    }),
  });

const deepgram = (transcript: string) =>
  new Response(JSON.stringify({ results: { channels: [{ alternatives: [{ transcript }] }] } }));
const claude = (...calls: { name: string; input: unknown }[]) =>
  new Response(
    JSON.stringify({ content: calls.map((c) => ({ type: 'tool_use', id: 't', ...c })) }),
  );

const goodExpense = {
  groupId: 'g1',
  description: 'Dinner',
  amountMinor: '120000',
  currency: 'INR',
  paidByMemberId: 'm-me',
  split: { mode: 'equal', shares: [{ memberId: 'm-me' }, { memberId: 'm-anu' }] },
};

const status = async (p: Promise<Response>) => {
  try {
    return (await p).status;
  } catch (e) {
    return (e as { status: number; code: string }).code;
  }
};

describe('handleVoiceAgent', () => {
  it('503s when the flag is off, before spending anything', async () => {
    const { deps, fetchMock, rpc } = makeDeps({ enabled: false });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({
      status: 503,
      code: 'VOICE_AGENT_UNAVAILABLE',
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_quota', expect.anything());
  });

  it('503s when a provider key is missing', async () => {
    const { deps } = makeDeps({ env: { DEEPGRAM_API_KEY: '' } });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({ status: 503 });
  });

  it('413s a clip that is too long, without reserving quota', async () => {
    const { deps, rpc } = makeDeps({});
    await expect(handleVoiceAgent(request({ durationMs: 60_001 }), deps)).rejects.toMatchObject({
      status: 413,
      code: 'VOICE_AGENT_CLIP_TOO_LONG',
    });
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_quota', expect.anything());
  });

  it('passes the per-tier limits (free 10, Pro 100) to the quota reservation', async () => {
    const { deps, rpc } = makeDeps({});
    await handleVoiceAgent(request({ meterOnly: true, transcript: 'dinner' }), deps);
    expect(rpc).toHaveBeenCalledWith('waves_voice_agent_quota', {
      p_profile: ME,
      p_free_limit: 10,
      p_pro_limit: 100,
      p_trial_limit: 20,
    });
  });

  it('402s a Pro subscriber at 100 commands, and answers one with 99 used', async () => {
    const spent = makeDeps({ quota: { used: 100, limit: 100, tier: 'pro', allowed: false } });
    await expect(handleVoiceAgent(request(), spent.deps)).rejects.toMatchObject({
      status: 402,
      code: 'VOICE_AGENT_QUOTA',
    });
    const ok = makeDeps({ quota: { used: 100, limit: 100, tier: 'pro', allowed: true } });
    const res = await handleVoiceAgent(request({ meterOnly: true, transcript: 'dinner' }), ok.deps);
    expect(res.status).toBe(200);
    expect((await res.json()).quota).toEqual({ used: 100, limit: 100, tier: 'pro' });
  });

  it('uses the trial pool (20, open for 30 days, even after Pro ends): trial and until are reported', async () => {
    const until = '2026-11-20T00:00:00.000Z';
    const trial = { used: 20, limit: 20, tier: 'free', trial: true, until };
    const spent = makeDeps({ quota: { ...trial, allowed: false } });
    await expect(handleVoiceAgent(request(), spent.deps)).rejects.toMatchObject({
      status: 402,
      code: 'VOICE_AGENT_QUOTA',
    });
    const ok = makeDeps({ quota: { ...trial, used: 19, allowed: true } });
    const res = await handleVoiceAgent(request({ meterOnly: true, transcript: 'dinner' }), ok.deps);
    expect((await res.json()).quota).toEqual({
      used: 19,
      limit: 20,
      tier: 'free',
      trial: true,
      until,
    });
  });

  it('refuses a free user while the entitlement gate says no (503), spending nothing', async () => {
    const { deps, fetchMock, rpc } = makeDeps({ enabled: false });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_quota', expect.anything());
  });

  it('402s when the allowance is used up', async () => {
    const { deps } = makeDeps({ quota: { used: 10, limit: 10, tier: 'free', allowed: false } });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({
      status: 402,
      code: 'VOICE_AGENT_QUOTA',
    });
  });

  it('400s a malformed body', async () => {
    const { deps } = makeDeps({});
    expect(await status(handleVoiceAgent(request({ today: 'yesterday' }), deps))).toBe(
      'BAD_REQUEST',
    );
  });

  it('returns validated actions from the primary model', async () => {
    const { deps, fetchMock, rpc } = makeDeps({
      fetchImpl: (url) =>
        url.includes('deepgram')
          ? deepgram('dinner 1200 with Anu')
          : claude({ name: 'add_expense', input: goodExpense }),
    });
    const res = await handleVoiceAgent(request(), deps);
    const body = await res.json();
    expect(body).toMatchObject({
      schemaVersion: 1,
      transcript: 'dinner 1200 with Anu',
      quota: { used: 1, limit: 100, tier: 'pro' },
    });
    expect(body.actions).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string).model).toBe(PRIMARY_MODEL);
    const [dgUrl, dgInit] = fetchMock.mock.calls[0]!;
    expect(dgUrl).toContain('keyterm=Goa');
    expect(dgInit.headers.Authorization).toBe('Token dg');
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_refund', expect.anything());
  });

  it('passes clarification options through, and omits them when absent', async () => {
    const options = [
      { label: '₹500', detail: 'Breakfast', answer: '500 rupees for Breakfast' },
      { label: '$3,030.30', detail: 'Goa (split in group)', answer: '3030.30 dollars' },
    ];
    const run = async (input: unknown) => {
      const { deps } = makeDeps({
        fetchImpl: (url) =>
          url.includes('deepgram')
            ? deepgram('I had 500 rupees for breakfast and Goa trip. Split, $3,030.30.')
            : claude({ name: 'ask_clarification', input }),
      });
      return (await handleVoiceAgent(request(), deps)).json();
    };
    const withOptions = await run({ question: 'Which amount?', options });
    expect(withOptions.clarify).toBe('Which amount?');
    expect(withOptions.clarifyOptions).toEqual(options);
    const plain = await run({ question: 'Which amount?' });
    expect(plain.clarify).toBe('Which amount?');
    expect('clarifyOptions' in plain).toBe(false);
  });

  it('escalates to the stronger model when the first answer is invalid', async () => {
    let claudeCalls = 0;
    const { deps, fetchMock } = makeDeps({
      fetchImpl: (url) => {
        if (url.includes('deepgram')) return deepgram('dinner');
        claudeCalls += 1;
        return claudeCalls === 1
          ? claude({ name: 'add_expense', input: { ...goodExpense, paidByMemberId: 'made-up' } })
          : claude({ name: 'add_expense', input: goodExpense });
      },
    });
    const body = await (await handleVoiceAgent(request(), deps)).json();
    expect(body.actions).toHaveLength(1);
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body as string).model).toBe(ESCALATION_MODEL);
  });

  it('asks again (no actions) when both models fail validation', async () => {
    const { deps } = makeDeps({
      fetchImpl: (url) =>
        url.includes('deepgram') ? deepgram('uh') : claude({ name: 'add_expense', input: {} }),
    });
    const body = await (await handleVoiceAgent(request(), deps)).json();
    expect(body.actions).toEqual([]);
    expect(body.clarify).toBeTruthy();
  });

  it('charges an "ask again": the models were asked, so there is no refund', async () => {
    const { deps, rpc } = makeDeps({
      fetchImpl: (url) =>
        url.includes('deepgram') ? deepgram('uh') : claude({ name: 'add_expense', input: {} }),
    });
    const body = await (await handleVoiceAgent(request(), deps)).json();
    expect(body.quota.used).toBe(1);
    expect(rpc.mock.calls.filter(([name]) => name === 'waves_voice_agent_refund')).toHaveLength(0);
  });

  it('422s on an empty transcript without a refund: Deepgram was asked', async () => {
    const { deps, rpc } = makeDeps({ fetchImpl: () => deepgram('  ') });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({
      status: 422,
      code: 'VOICE_AGENT_NOTHING_HEARD',
    });
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_refund', expect.anything());
  });

  it('does not refund when a provider fails after being asked', async () => {
    const { deps, rpc } = makeDeps({ fetchImpl: () => new Response('no', { status: 500 }) });
    await expect(handleVoiceAgent(request(), deps)).rejects.toMatchObject({
      status: 503,
      code: 'VOICE_AGENT_UNAVAILABLE',
    });
    expect(rpc).not.toHaveBeenCalledWith('waves_voice_agent_refund', expect.anything());
  });
});

describe('LLM provider chain', () => {
  const env = (e: Record<string, string>) => (n: string) => e[n];

  it('leads with OpenRouter (Flash-Lite 3.5, then 3.1) when its key is set', () => {
    const chain = llmChain(env({ OPENROUTER_API_KEY: 'or', GEMINI_API_KEY: 'ge' }));
    expect(chain.map((s) => s.model)).toEqual([
      'google/gemini-3.5-flash-lite',
      'google/gemini-3.1-flash-lite',
      'gemini-flash-lite-latest',
    ]);
    expect(
      llmChain(env({ OPENROUTER_API_KEY: 'or', OPENROUTER_MODELS: 'x/a, y/b' })).map(
        (s) => s.model,
      ),
    ).toEqual(['x/a', 'y/b']);
  });

  it('leads with Gemini when its key is set, then DeepSeek', () => {
    const chain = llmChain(env({ GEMINI_API_KEY: 'ge', DEEPSEEK_API_KEY: 'ds' }));
    expect(chain.map((s) => s.provider)).toEqual(['gemini', 'gemini', 'deepseek']);
  });

  it('leads with DeepSeek when its key is set, Claude after it', () => {
    const chain = llmChain(env({ DEEPSEEK_API_KEY: 'ds', ANTHROPIC_API_KEY: 'an' }));
    expect(chain.map((s) => s.model)).toEqual([
      DEEPSEEK_PRIMARY_MODEL,
      DEEPSEEK_ESCALATION_MODEL,
      PRIMARY_MODEL,
    ]);
  });

  it('lets VOICE_LLM_PROVIDER put Claude first, and works with one provider alone', () => {
    const lead = llmChain(
      env({ DEEPSEEK_API_KEY: 'ds', ANTHROPIC_API_KEY: 'an', VOICE_LLM_PROVIDER: 'anthropic' }),
    );
    expect(lead[0].model).toBe(PRIMARY_MODEL);
    expect(llmChain(env({ DEEPSEEK_API_KEY: 'ds' })).map((s) => s.provider)).toEqual([
      'deepseek',
      'deepseek',
    ]);
    expect(llmChain(env({}))).toEqual([]);
  });

  it('reads DeepSeek tool calls and falls through to Claude when DeepSeek errors', async () => {
    const urls: string[] = [];
    const { deps } = makeDeps({
      env: { DEEPSEEK_API_KEY: 'ds' },
      fetchImpl: async (url) => {
        urls.push(url);
        if (url.includes('deepgram')) return deepgram('I paid 1200 for dinner with Anu');
        if (url.includes('deepseek') && urls.filter((u) => u.includes('deepseek')).length === 1) {
          return new Response('busy', { status: 503 });
        }
        if (url.includes('deepseek')) {
          return new Response(
            JSON.stringify({
              choices: [
                {
                  message: {
                    tool_calls: [
                      { function: { name: 'add_expense', arguments: JSON.stringify(goodExpense) } },
                    ],
                  },
                },
              ],
            }),
          );
        }
        return claude({ name: 'add_expense', input: goodExpense });
      },
    });
    const response = await handleVoiceAgent(request(), deps);
    const body = (await response.json()) as { actions: { type: string }[] };
    expect(body.actions.map((a) => a.type)).toEqual(['add_expense']);
    expect(urls.filter((u) => u.includes('deepseek'))).toHaveLength(2);
  });
});

describe('opened inside a company', () => {
  it('503s before any provider is asked and gives the command back', async () => {
    clearContextCache();
    const { deps, fetchMock, rpc } = makeDeps({
      groups: [
        { id: 'g1', name: 'Goa', type: 'trip', default_currency: 'INR' },
        { id: 'c1', name: 'Sri Constructions', type: 'company', default_currency: 'INR' },
      ],
    });
    await expect(
      handleVoiceAgent(
        new Request('https://x/voice-agent', {
          method: 'POST',
          body: JSON.stringify({
            schemaVersion: 1,
            transcript: 'advance 5000 to Kumar',
            locale: 'en',
            today: '2026-10-07',
            groupId: 'c1',
          }),
        }),
        deps,
      ),
    ).rejects.toMatchObject({ status: 503, code: 'VOICE_AGENT_UNAVAILABLE' });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith('waves_voice_agent_refund', expect.anything());
    clearContextCache();
  });
});

describe('text mode (live stream transcript)', () => {
  it('skips Deepgram and asks the model with the given transcript', async () => {
    const urls: string[] = [];
    const { deps } = makeDeps({
      env: { DEEPGRAM_API_KEY: '' },
      fetchImpl: async (url) => {
        urls.push(url);
        return claude({ name: 'add_expense', input: goodExpense });
      },
    });
    const response = await handleVoiceAgent(
      new Request('https://x/voice-agent', {
        method: 'POST',
        body: JSON.stringify({
          schemaVersion: 1,
          transcript: 'I paid 1200 for dinner with Anu',
          locale: 'en',
          today: '2026-10-07',
          groupId: 'g1',
        }),
      }),
      deps,
    );
    const body = (await response.json()) as { transcript: string; actions: unknown[] };
    expect(body.transcript).toBe('I paid 1200 for dinner with Anu');
    expect(body.actions).toHaveLength(1);
    expect(urls.some((u) => u.includes('deepgram'))).toBe(false);
  });
});

describe('context cache', () => {
  it('reads the caller context once within the TTL, again after it', async () => {
    const reads = vi.fn();
    const caller = {
      from: (t: string) => {
        reads(t);
        return table([]);
      },
    } as never;
    const body = { schemaVersion: 1, locale: 'en', today: '2026-10-07', groupId: null } as never;
    await loadContext(caller, ME, body, 1_000);
    await loadContext(caller, ME, body, 20_000);
    const afterTwo = reads.mock.calls.length;
    await loadContext(caller, ME, body, 40_000);
    expect(reads.mock.calls.length).toBeGreaterThan(afterTwo);
    expect(afterTwo).toBeGreaterThan(0);
  });
});

describe('meter-only (instant on-phone path)', () => {
  it('counts a command and calls no provider', async () => {
    const { deps, fetchMock, rpc } = makeDeps({});
    const response = await handleVoiceAgent(
      new Request('https://x/voice-agent', {
        method: 'POST',
        body: JSON.stringify({
          schemaVersion: 1,
          transcript: 'I paid 1200 for dinner',
          meterOnly: true,
          locale: 'en',
          today: '2026-10-07',
        }),
      }),
      deps,
    );
    const body = (await response.json()) as { actions: unknown[]; quota: { used: number } };
    expect(body.actions).toEqual([]);
    expect(body.quota.used).toBe(1);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rpc).toHaveBeenCalledWith('waves_voice_agent_quota', expect.anything());
  });
});

describe('OpenRouter privacy', () => {
  it('asks OpenRouter for providers that do not collect data', async () => {
    const bodies: string[] = [];
    const { deps } = makeDeps({
      env: { DEEPGRAM_API_KEY: '', OPENROUTER_API_KEY: 'or' },
      fetchImpl: async (url, init) => {
        if (url.includes('openrouter')) bodies.push(String(init.body));
        return new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  tool_calls: [
                    { function: { name: 'add_expense', arguments: JSON.stringify(goodExpense) } },
                  ],
                },
              },
            ],
          }),
        );
      },
    });
    await handleVoiceAgent(
      new Request('https://x/voice-agent', {
        method: 'POST',
        body: JSON.stringify({
          schemaVersion: 1,
          transcript: 'dinner 1200 with Anu',
          locale: 'en',
          today: '2026-10-07',
          groupId: 'g1',
        }),
      }),
      deps,
    );
    expect(bodies.length).toBeGreaterThan(0);
    expect(JSON.parse(bodies[0]).provider).toEqual({ data_collection: 'deny' });
  });
});

it('selects family units when loading groups', async () => {
  const select = vi.fn(() => table([]));
  const caller = { from: () => ({ select }) } as never;
  await loadContext(
    caller,
    ME,
    {
      schemaVersion: 1,
      locale: 'en',
      today: '2026-10-07',
      groupId: null,
    } as never,
    1000,
  );
  expect(select).toHaveBeenCalledWith('id, name, type, default_currency, units');
});

describe('outcome counting', () => {
  const run = async (fetchImpl: (url: string) => Response, over: Partial<Deps> = {}) => {
    const { deps } = makeDeps({ fetchImpl });
    const recordOutcome = vi.fn();
    const p = handleVoiceAgent(request({ transcript: 'dinner 500' }), {
      ...deps,
      recordOutcome,
      ...over,
    });
    return { recordOutcome, p };
  };

  it('records ok once, with the platform from the user agent', async () => {
    const { deps } = makeDeps({
      fetchImpl: () => claude({ name: 'add_expense', input: goodExpense }),
    });
    const recordOutcome = vi.fn();
    const req = request({ transcript: 'dinner 500' });
    req.headers.set('user-agent', 'okhttp/4');
    await handleVoiceAgent(req, { ...deps, recordOutcome });
    expect(recordOutcome).toHaveBeenCalledExactlyOnceWith('android', 'ok');
  });

  it('records error when the model is unreachable, and still throws', async () => {
    const { recordOutcome, p } = await run(() => new Response('no', { status: 500 }));
    await expect(p).rejects.toMatchObject({ status: 503 });
    expect(recordOutcome).toHaveBeenCalledExactlyOnceWith('unknown', 'error');
  });

  it('records empty_transcript when nothing was heard', async () => {
    const { deps } = makeDeps({ fetchImpl: () => deepgram('') });
    const recordOutcome = vi.fn();
    await expect(handleVoiceAgent(request(), { ...deps, recordOutcome })).rejects.toMatchObject({
      status: 422,
    });
    expect(recordOutcome).toHaveBeenCalledExactlyOnceWith('unknown', 'empty_transcript');
  });

  it('does not count a refusal before the parser, and a throwing recorder changes nothing', async () => {
    const { deps } = makeDeps({ enabled: false });
    const recordOutcome = vi.fn();
    await expect(handleVoiceAgent(request(), { ...deps, recordOutcome })).rejects.toMatchObject({
      status: 503,
    });
    expect(recordOutcome).not.toHaveBeenCalled();
    const ok = makeDeps({ fetchImpl: () => claude({ name: 'add_expense', input: goodExpense }) });
    const res = await handleVoiceAgent(request({ transcript: 'dinner 500' }), {
      ...ok.deps,
      recordOutcome: () => {
        throw new Error('boom');
      },
    });
    expect(res.status).toBe(200);
  });

  it('records nothing for a 4xx refusal, and web for a browser', async () => {
    const { deps } = makeDeps({});
    const recordOutcome = vi.fn();
    await expect(
      handleVoiceAgent(request({ durationMs: 60_001 }), { ...deps, recordOutcome }),
    ).rejects.toMatchObject({ status: 413 });
    expect(recordOutcome).not.toHaveBeenCalled();
    const ok = makeDeps({ fetchImpl: () => claude({ name: 'add_expense', input: goodExpense }) });
    const req = request({ transcript: 'dinner 500' });
    req.headers.set('user-agent', 'Mozilla/5.0 (Windows NT 10.0) Chrome/120');
    await handleVoiceAgent(req, { ...ok.deps, recordOutcome });
    expect(recordOutcome).toHaveBeenCalledExactlyOnceWith('web', 'ok');
  });
});
