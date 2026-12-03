/**
 * The "12 sentences" review: the gates that make the voice agent ask instead of
 * guess (a name that fits two members, people from an earlier expense) and the
 * rules the prompt carries for the rest. The live model is never called here;
 * evals/utterances.json (EV-95..EV-128) holds the sentences for the live run.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { breaker, clearContextCache, handleVoiceAgent, type Deps } from './handler.ts';
import {
  buildContext,
  contextText,
  nameClash,
  parseToolCalls,
  SAME_PEOPLE_RE,
  STATIC_SYSTEM_PROMPT,
} from './logic.ts';

const ME = 'profile-me';

beforeEach(() => {
  clearContextCache();
  breaker.reset();
});

const members = [
  {
    id: 'm-me',
    group_id: 'g1',
    profile_id: ME,
    ghost_name: null,
    profile: { display_name: 'Madan' },
  },
  { id: 'm-mk', group_id: 'g1', profile_id: null, ghost_name: 'Madan Kumar', profile: null },
  { id: 'm-ravi', group_id: 'g1', profile_id: null, ghost_name: 'Ravi', profile: null },
  { id: 'm-john', group_id: 'g1', profile_id: null, ghost_name: 'John', profile: null },
];
const group = { id: 'g1', name: 'Office', type: 'friends', default_currency: 'INR' };
const context = buildContext({
  groups: [group],
  members,
  balances: [],
  meProfileId: ME,
  currentGroupId: 'g1',
  today: '2026-10-21',
});
const sharedBy = (ids: string[]) => ({
  mode: 'equal',
  shares: ids.map((memberId) => ({ memberId })),
});
const expense = (paidByMemberId: string, ids = ['m-me', 'm-mk', 'm-ravi', 'm-john']) => ({
  groupId: 'g1',
  description: 'expense',
  amountMinor: '50000',
  currency: 'INR',
  paidByMemberId,
  split: sharedBy(ids),
});

describe('nameClash', () => {
  const actions = (paidBy: string) => {
    const parsed = parseToolCalls([{ name: 'add_expense', input: expense(paidBy) }], context);
    if (!parsed.ok) throw new Error(parsed.reason);
    return parsed.actions;
  };

  it('asks which Madan, with the speaker marked and an answer that names them', () => {
    const clash = nameClash('Madan paid 500 rupees.', actions('m-mk'), context);
    expect(clash?.question).toBe('Which Madan?');
    expect(clash?.options.map((o) => o.label)).toEqual(['Madan (me)', 'Madan Kumar']);
    expect(clash?.options.map((o) => o.answer)).toEqual([
      'me paid 500 rupees.',
      'Madan Kumar paid 500 rupees.',
    ]);
  });

  it('does not ask when the full name was said, or the name is unique', () => {
    expect(nameClash('Madan Kumar paid 500 rupees', actions('m-mk'), context)).toBeNull();
    expect(nameClash('Ravi paid 500 rupees', actions('m-ravi'), context)).toBeNull();
    expect(nameClash('lunch 500', actions('m-me'), context)).toBeNull();
  });

  it('does not ask for two members with the very same name (voice cannot tell them apart)', () => {
    const twins = buildContext({
      groups: [group],
      members: [members[0], { ...members[1], ghost_name: 'Madan' }],
      balances: [],
      meProfileId: ME,
      currentGroupId: 'g1',
      today: '2026-10-21',
    });
    const parsed = parseToolCalls(
      [{ name: 'add_expense', input: expense('m-me', ['m-me', 'm-mk']) }],
      twins,
    );
    if (!parsed.ok) throw new Error(parsed.reason);
    expect(nameClash('Madan paid 500', parsed.actions, twins)).toBeNull();
  });

  it('gives each option its own answer for a name with a non-ASCII edge (José)', () => {
    const joses = buildContext({
      groups: [group],
      members: [
        members[0],
        { ...members[1], id: 'm-j1', ghost_name: 'José' },
        { ...members[1], id: 'm-j2', ghost_name: 'José Rao' },
      ],
      balances: [],
      meProfileId: ME,
      currentGroupId: 'g1',
      today: '2026-10-21',
    });
    const parsed = parseToolCalls(
      [{ name: 'add_expense', input: expense('m-j1', ['m-me', 'm-j1', 'm-j2']) }],
      joses,
    );
    if (!parsed.ok) throw new Error(parsed.reason);
    const clash = nameClash('José paid 500', parsed.actions, joses);
    expect(clash?.options.map((o) => o.answer)).toEqual(['José paid 500', 'José Rao paid 500']);
  });
});

describe('SAME_PEOPLE_RE', () => {
  it.each([
    'Coffee, same people as yesterday.',
    'coffee 250 same as last time',
    'coffee 250, wahi log jo kal the',
    'lunch, like yesterday',
    'coffee 250 जैसे कल',
    'जैसे कल वाले लोग',
  ])('matches %s', (text) => expect(SAME_PEOPLE_RE.test(text)).toBe(true));
  it.each(['Coffee 250 with Ravi', 'dinner yesterday 2400', 'the same coffee shop'])(
    'ignores %s',
    (text) => expect(SAME_PEOPLE_RE.test(text)).toBe(false),
  );
});

describe('prompt rules for the 12 sentences', () => {
  it.each([
    'everyone except Ravi',
    'John paid 500 for me',
    'actually make it 350',
    'Several items in one sentence',
    "yesterday's dinner was 2,400",
    'John only pays 200',
    'Madan paid 500',
    '"50 dollars" or "$50" is USD',
    'Ravi returned 500 to me',
    'I paid for the kids as well',
    'same people as yesterday',
    'delete the expense I just added',
  ])('covers: %s', (phrase) => {
    expect(STATIC_SYSTEM_PROMPT.toLowerCase()).toContain(phrase.toLowerCase());
  });

  it('shows RECENT EXPENSES with names, only when there are some', () => {
    expect(contextText(context)).not.toContain('RECENT EXPENSES (newest first');
    const text = contextText({
      ...context,
      recent: [
        { groupId: 'g1', description: 'dinner', date: '2026-10-20', memberIds: ['m-me', 'm-john'] },
      ],
    });
    expect(text).toContain('RECENT EXPENSES (newest first');
    expect(text).toContain('2026-10-20 "dinner" shared by m-me Madan; m-john John');
  });

  it('refuses delete_expense outside a follow-up (it can never delete silently)', () => {
    expect(
      parseToolCalls([{ name: 'delete_expense', input: { expenseId: 'e1' } }], context),
    ).toEqual({ ok: false, reason: 'delete_expense outside a follow-up' });
  });
});

// ── the handler: the guard and the recent-expenses read ─────────────────────────

function makeDeps(modelCalls: { name: string; input: unknown }[]) {
  const tables: Record<string, unknown[]> = {
    groups: [group],
    group_members: members,
    group_balances: [],
    expenses: [{ group_id: 'g1', current_version_id: 'v1' }],
    expense_versions: [{ id: 'v1', description: 'dinner', expense_date: '2026-10-20' }],
    expense_shares: [
      { expense_version_id: 'v1', member_id: 'm-me', amount: '10000' },
      { expense_version_id: 'v1', member_id: 'm-john', amount: '10000' },
      { expense_version_id: 'v1', member_id: 'm-ravi', amount: '0' },
    ],
  };
  const table = (rows: unknown[]) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'is', 'order', 'limit', 'in']) q[m] = () => q;
    q.then = (resolve: (v: unknown) => unknown) => resolve({ data: rows, error: null });
    return q;
  };
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          content: modelCalls.map((c) => ({ type: 'tool_use', id: 't', ...c })),
        }),
      ),
  );
  const deps: Deps = {
    env: (n) => ({ ANTHROPIC_API_KEY: 'an', VOICE_LLM_PROVIDER: 'anthropic' })[n],
    caller: {
      auth: { getUser: async () => ({ data: { user: { id: ME } }, error: null }) },
      from: (t: string) => table(tables[t] ?? []),
    },
    service: {
      rpc: vi.fn(async (name: string) =>
        name === 'waves_voice_agent_enabled'
          ? { data: true, error: null }
          : name === 'waves_voice_agent_quota'
            ? { data: { used: 1, limit: 100, tier: 'pro', allowed: true }, error: null }
            : { data: 0, error: null },
      ),
    },
    fetch: fetchMock as unknown as typeof fetch,
    now: () => 0,
    rateLimit: async () => undefined,
  };
  return { deps, fetchMock };
}

const send = (body: Record<string, unknown>) =>
  new Request('https://x/voice-agent', {
    method: 'POST',
    body: JSON.stringify({
      schemaVersion: 1,
      locale: 'en',
      today: '2026-10-21',
      groupId: 'g1',
      ...body,
    }),
  });

describe('handleVoiceAgent: never guess', () => {
  it('turns a guessed Madan into a question with options, spending no action', async () => {
    const { deps } = makeDeps([{ name: 'add_expense', input: expense('m-mk') }]);
    const res = await handleVoiceAgent(send({ transcript: 'Madan paid 500 rupees.' }), deps);
    const body = await res.json();
    expect(body.actions).toEqual([]);
    expect(body.clarify).toBe('Which Madan?');
    expect(body.clarifyOptions).toHaveLength(2);
  });

  it('lets the answer to that question through (the person has chosen)', async () => {
    const { deps } = makeDeps([{ name: 'add_expense', input: expense('m-mk') }]);
    const res = await handleVoiceAgent(
      send({
        transcript: 'Madan Kumar',
        followUp: { transcript: 'Madan paid 500 rupees.', question: 'Which Madan?' },
      }),
      deps,
    );
    const body = await res.json();
    expect(body.actions).toHaveLength(1);
    expect(body.clarify).toBeUndefined();
  });

  it('a settlement that names one Ravi goes straight through', async () => {
    const { deps } = makeDeps([
      {
        name: 'record_settlement',
        input: {
          groupId: 'g1',
          fromMemberId: 'm-ravi',
          toMemberId: 'm-me',
          amountMinor: '50000',
          currency: 'INR',
        },
      },
    ]);
    const res = await handleVoiceAgent(send({ transcript: 'Ravi returned 500 to me.' }), deps);
    expect((await res.json()).actions[0]).toMatchObject({
      type: 'record_settlement',
      fromMemberId: 'm-ravi',
      toMemberId: 'm-me',
    });
  });
});

describe('handleVoiceAgent: same people as before', () => {
  const sentToModel = (fetchMock: { mock: { calls: unknown[][] } }): string =>
    String((fetchMock.mock.calls[0][1] as { body: string }).body);

  it('reads the recent expenses (names, no zero shares) for such a sentence', async () => {
    const { deps, fetchMock } = makeDeps([{ name: 'add_expense', input: expense('m-me') }]);
    await handleVoiceAgent(send({ transcript: 'Coffee 250, same people as yesterday.' }), deps);
    const sent = sentToModel(fetchMock);
    expect(sent).toContain('RECENT EXPENSES (newest first');
    // The whole RECENT line: Ravi's zero share is left out, wherever the line ends.
    expect(sent).toMatch(/shared by m-me Madan; m-john John(?!;)/);
    expect(sent).not.toMatch(/shared by [^"\\]*m-ravi/);
  });

  it('also reads them when the sentence was said earlier and this is the amount', async () => {
    const { deps, fetchMock } = makeDeps([{ name: 'add_expense', input: expense('m-me') }]);
    await handleVoiceAgent(
      send({
        transcript: '250',
        followUp: { transcript: 'Coffee, same people as yesterday.', question: 'How much?' },
      }),
      deps,
    );
    expect(sentToModel(fetchMock)).toContain('RECENT EXPENSES (newest first');
  });

  it('reads nothing for an ordinary sentence', async () => {
    const { deps, fetchMock } = makeDeps([{ name: 'add_expense', input: expense('m-me') }]);
    await handleVoiceAgent(send({ transcript: 'Coffee 250 with John' }), deps);
    expect(sentToModel(fetchMock)).not.toContain('RECENT EXPENSES (newest first');
  });
});
