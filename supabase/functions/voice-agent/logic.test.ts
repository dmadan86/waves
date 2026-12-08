/**
 * The gate between the model and the app: names resolve to the caller's own
 * ids, amounts are bounded, splits add up. Pure functions, no network.
 */

import { describe, expect, it } from 'vitest';

import {
  userMessage,
  buildContext,
  contextText,
  deepgramLanguage,
  deepgramStreamUrl,
  deepgramUrl,
  STATIC_SYSTEM_PROMPT,
  keyterms,
  parseToolCalls,
  systemPrompt,
  type VoiceContext,
} from './logic.ts';

const ME = 'profile-me';

function context(): VoiceContext {
  return buildContext({
    groups: [
      { id: 'g-home', name: 'Flat 4B', type: 'home', default_currency: 'INR' },
      { id: 'g-goa', name: 'Goa trip', type: 'trip', default_currency: 'INR' },
    ],
    members: [
      {
        id: 'm-me',
        group_id: 'g-goa',
        profile_id: ME,
        ghost_name: null,
        profile: { display_name: 'Madan' },
      },
      {
        id: 'm-anu',
        group_id: 'g-goa',
        profile_id: 'p2',
        ghost_name: null,
        profile: [{ display_name: 'Anu' }],
      },
      { id: 'm-ravi', group_id: 'g-goa', profile_id: null, ghost_name: 'Ravi', profile: null },
      {
        id: 'm-me2',
        group_id: 'g-home',
        profile_id: ME,
        ghost_name: null,
        profile: { display_name: 'Madan' },
      },
      { id: 'm-sam', group_id: 'g-home', profile_id: null, ghost_name: 'Sam', profile: null },
    ],
    balances: [
      { group_id: 'g-goa', member_id: 'm-anu', currency: 'INR', balance: '-125000' },
      { group_id: 'g-goa', member_id: 'm-me', currency: 'INR', balance: '125000' },
      { group_id: 'g-goa', member_id: 'm-ravi', currency: 'INR', balance: '0' },
      { group_id: 'g-goa', member_id: 'm-ravi', currency: 'USD', balance: '500' },
    ],
    meProfileId: ME,
    currentGroupId: 'g-goa',
    today: '2026-10-07',
  });
}

const call = (name: string, input: unknown) => [{ name, input }];

describe('buildContext / contextText / keyterms', () => {
  it('puts the current group first and marks me', () => {
    const c = context();
    expect(c.groups.map((g) => g.id)).toEqual(['g-goa', 'g-home']);
    expect(c.currentGroupId).toBe('g-goa');
    expect(c.groups[0]?.members[0]).toEqual({ id: 'm-me', name: 'Madan', me: true });
    expect(c.groups[0]?.members.map((m) => m.name)).toContain('Ravi');
  });

  it('keeps only non-zero balances in the group currency', () => {
    expect(context().groups[0]?.balances).toEqual({ 'm-anu': '-125000', 'm-me': '125000' });
  });

  it('ignores a current group the caller is not in', () => {
    const c = buildContext({
      groups: [{ id: 'a', name: 'A', type: null, default_currency: null }],
      members: [],
      balances: [],
      meProfileId: ME,
      currentGroupId: 'someone-elses',
      today: '2026-10-07',
    });
    expect(c.currentGroupId).toBeNull();
    expect(c.groups[0]?.currency).toBe('INR');
  });

  it('renders ids, the (me) mark, the date and the CURRENT group compactly', () => {
    const text = contextText(context());
    expect(text).toContain('Today: 2026-10-07');
    expect(text).toContain('GROUP g-goa "Goa trip" INR');
    expect(text).toContain('[CURRENT]');
    expect(text).toContain('m-me Madan (me)');
    expect(text).toContain('Anu -125000');
    expect(text.length).toBeLessThan(900);
    expect(systemPrompt(context())).toContain(text);
  });

  it('tags the last-used group [RECENT] when it is not the current one', () => {
    const base = context();
    const raw = {
      groups: base.groups.map((g) => ({
        id: g.id,
        name: g.name,
        type: g.type,
        default_currency: g.currency,
      })),
      members: [],
      balances: [],
      meProfileId: ME,
      today: '2026-10-07',
    };
    const fromHome = buildContext({ ...raw, recentGroupId: 'g-home' });
    expect(fromHome.recentGroupId).toBe('g-home');
    expect(contextText(fromHome)).toContain(
      'GROUP g-home "Flat 4B" INR (minor unit = 10^-2) home [RECENT]',
    );
    // Current wins; a group the caller is not in is ignored.
    expect(
      buildContext({ ...raw, currentGroupId: 'g-home', recentGroupId: 'g-home' }).recentGroupId,
    ).toBeNull();
    expect(buildContext({ ...raw, recentGroupId: 'g-other' }).recentGroupId).toBeNull();
    expect(systemPrompt(fromHome)).toContain('Never ask which group just because none was said');
  });

  it('defaults Personal-ledger expenses to add_personal while named groups win', () => {
    const line =
      'The caller opened the assistant from their private Personal ledger, so default to add_personal for an expense unless the speaker explicitly names a group (named group wins).';
    expect(systemPrompt({ ...context(), personal: true })).toContain(line);
    expect(systemPrompt({ ...context(), personal: false })).not.toContain(line);
    expect(systemPrompt(context())).not.toContain(line);
  });

  it('builds distinct keyterms, current group first, capped by words', () => {
    const terms = keyterms(context());
    expect(terms[0]).toBe('Goa trip');
    expect(terms).toEqual([
      'Goa trip',
      'Madan',
      'Anu',
      'Ravi',
      'Flat 4B',
      'Sam',
      'rupees',
      'split',
    ]);
    const capped = keyterms(context(), 4);
    expect(capped.join(' ').split(' ').length).toBeLessThanOrEqual(4);
  });
});

describe('deepgram request', () => {
  it('picks a language and encodes keyterms', () => {
    expect(deepgramLanguage('en')).toBe('en-IN');
    expect(deepgramLanguage('hi')).toBe('hi');
    expect(deepgramLanguage('ta')).toBe('multi');
    const url = new URL(deepgramUrl('en', ['Goa trip', 'Anu']));
    expect(url.searchParams.get('model')).toBe('nova-3');
    expect(url.searchParams.get('mip_opt_out')).toBe('true');
    expect(url.searchParams.getAll('keyterm')).toEqual(['Goa trip', 'Anu']);
  });

  it('"languages I speak" (two or more) switch the live stream to multi with those hints', () => {
    const url = new URL(deepgramStreamUrl('en-IN', [], undefined, ['ta', 'en', 'xx']));
    expect(url.searchParams.get('language')).toBe('multi');
    expect(url.searchParams.getAll('language_hint')).toEqual(['en', 'ta']);
    // One language, none, or only unknown codes: exactly the single-language URL.
    for (const chosen of [undefined, [], ['ta'], ['xx', 'yy']]) {
      expect(deepgramStreamUrl('en-IN', [], 't', chosen)).toBe(deepgramStreamUrl('en-IN', [], 't'));
    }
  });

  it('hints Tamil and Arabic plus English to the multilingual model, nothing else', () => {
    for (const build of [deepgramUrl, deepgramStreamUrl]) {
      expect(new URL(build('ta-IN', [])).searchParams.getAll('language_hint')).toEqual([
        'ta',
        'en',
      ]);
      expect(new URL(build('ar-AE', [])).searchParams.getAll('language_hint')).toEqual([
        'ar',
        'en',
      ]);
      expect(new URL(build('en-IN', [])).searchParams.getAll('language_hint')).toEqual([]);
      expect(new URL(build('hi', [])).searchParams.getAll('language_hint')).toEqual([]);
    }
  });
});

describe('companies', () => {
  const withCompany = (currentGroupId: string) =>
    buildContext({
      groups: [
        { id: 'g-goa', name: 'Goa trip', type: 'trip', default_currency: 'INR' },
        { id: 'c-sri', name: 'Sri Constructions', type: 'company', default_currency: 'INR' },
      ],
      members: [
        {
          id: 'm-me',
          group_id: 'g-goa',
          profile_id: ME,
          ghost_name: null,
          profile: { display_name: 'Madan' },
        },
        { id: 'c-me', group_id: 'c-sri', profile_id: ME, ghost_name: null, profile: null },
        { id: 'c-kumar', group_id: 'c-sri', profile_id: null, ghost_name: 'Kumar', profile: null },
      ],
      balances: [],
      meProfileId: ME,
      currentGroupId,
      today: '2026-10-07',
    });

  it('are never a group an action can name, and their people are not shown', () => {
    const c = withCompany('g-goa');
    expect(c.groups.map((g) => g.id)).toEqual(['g-goa']);
    expect(c.companies).toEqual(['Sri Constructions']);
    expect(c.companyLaunch).toBeUndefined();
    const text = contextText(c);
    expect(text).toContain('BUSINESSES');
    expect(text).toContain('"Sri Constructions"');
    expect(text).not.toContain('Kumar');
    expect(text).not.toContain('c-sri');
    expect(keyterms(c)).not.toContain('Kumar');
    const parsed = parseToolCalls(
      call('add_expense', {
        groupId: 'c-sri',
        description: 'Diesel',
        amountMinor: '220000',
        currency: 'INR',
        paidByMemberId: 'c-me',
        split: { mode: 'equal', shares: [{ memberId: 'c-me' }, { memberId: 'c-kumar' }] },
      }),
      c,
    );
    expect(parsed.ok).toBe(false);
  });

  it('flag a mic opened inside one, with no current group left to guess from', () => {
    const c = withCompany('c-sri');
    expect(c.companyLaunch).toBe(true);
    expect(c.currentGroupId).toBeNull();
  });

  it('leave a context with no company exactly as it was', () => {
    const c = context();
    expect(c.companies).toBeUndefined();
    expect(contextText(c)).not.toContain('BUSINESSES');
  });
});

describe('prompt covers languages, spoken numbers and what is not an expense', () => {
  it('names the rules the model needs', () => {
    for (const phrase of [
      'Tanglish',
      'lakh = 100,000',
      '"2.5k" = 2,500',
      'BUSINESSES',
      'due later',
    ])
      expect(STATIC_SYSTEM_PROMPT).toContain(phrase);
  });
});

const expense = (over: Record<string, unknown> = {}) => ({
  groupId: 'g-goa',
  description: 'Dinner',
  amountMinor: '300000',
  currency: 'INR',
  paidByMemberId: 'm-me',
  split: { mode: 'equal', shares: [{ memberId: 'm-me' }, { memberId: 'm-anu' }] },
  ...over,
});

describe('parseToolCalls', () => {
  it('accepts a valid add_expense and normalises it', () => {
    const r = parseToolCalls(
      call('add_expense', expense({ date: '2026-10-06', amountMinor: 300000 })),
      context(),
    );
    expect(r).toMatchObject({ ok: true });
    if (r.ok) {
      expect(r.actions[0]).toMatchObject({
        type: 'add_expense',
        amountMinor: '300000',
        date: '2026-10-06',
      });
    }
  });

  it("rejects unknown ids, including another group's member", () => {
    for (const bad of [
      expense({ groupId: 'nope' }),
      expense({ paidByMemberId: 'm-sam' }),
      expense({ split: { mode: 'equal', shares: [{ memberId: 'm-sam' }] } }),
    ]) {
      expect(parseToolCalls(call('add_expense', bad), context()).ok).toBe(false);
    }
  });

  it('bounds amounts', () => {
    for (const amountMinor of ['0', '-5', '12.5', '', 'abc', '100000000001', 1.5]) {
      expect(parseToolCalls(call('add_expense', expense({ amountMinor })), context()).ok).toBe(
        false,
      );
    }
    expect(
      parseToolCalls(call('add_expense', expense({ amountMinor: '100000000000' })), context()).ok,
    ).toBe(true);
  });

  it('checks exact, percent and shares splits', () => {
    const split = (mode: string, a: string, b: string) => ({
      mode,
      shares: [
        { memberId: 'm-me', value: a },
        { memberId: 'm-anu', value: b },
      ],
    });
    const ok = (s: unknown) =>
      parseToolCalls(call('add_expense', expense({ split: s })), context()).ok;
    expect(ok(split('exact', '100000', '200000'))).toBe(true);
    expect(ok(split('exact', '100000', '100000'))).toBe(false);
    expect(ok(split('percent', '60', '40'))).toBe(true);
    expect(ok(split('percent', '60', '50'))).toBe(false);
    expect(ok(split('shares', '2', '1'))).toBe(true);
    expect(ok(split('shares', '0', '1'))).toBe(false);
    expect(ok(split('exact', '100000', undefined as unknown as string))).toBe(false);
    expect(ok({ mode: 'equal', shares: [{ memberId: 'm-me' }, { memberId: 'm-me' }] })).toBe(false);
    expect(ok({ mode: 'weird', shares: [{ memberId: 'm-me' }] })).toBe(false);
  });

  it('rejects impossible dates and bad currencies', () => {
    expect(parseToolCalls(call('add_expense', expense({ date: '2026-02-30' })), context()).ok).toBe(
      false,
    );
    expect(parseToolCalls(call('add_expense', expense({ currency: 'rupees' })), context()).ok).toBe(
      false,
    );
  });

  it('validates settlements: parties differ and one is the caller', () => {
    const s = (from: string, to: string) =>
      parseToolCalls(
        call('record_settlement', {
          groupId: 'g-goa',
          fromMemberId: from,
          toMemberId: to,
          amountMinor: '5000',
          currency: 'INR',
        }),
        context(),
      ).ok;
    expect(s('m-anu', 'm-me')).toBe(true);
    expect(s('m-me', 'm-me')).toBe(false);
    expect(s('m-anu', 'm-ravi')).toBe(false);
  });

  it('will not nudge the caller', () => {
    const n = (id: string) =>
      parseToolCalls(
        call('nudge', { groupId: 'g-goa', toMemberId: id, currency: 'INR' }),
        context(),
      ).ok;
    expect(n('m-anu')).toBe(true);
    expect(n('m-me')).toBe(false);
  });

  it('handles create_group, add_member and add_personal', () => {
    expect(
      parseToolCalls(
        call('create_group', {
          name: 'Ooty',
          groupType: 'trip',
          currency: 'inr',
          memberNames: ['Anu'],
        }),
        context(),
      ),
    ).toMatchObject({ ok: true, actions: [{ type: 'create_group', currency: 'INR' }] });
    expect(
      parseToolCalls(
        call('create_group', {
          name: 'Ooty',
          groupType: 'cruise',
          currency: 'INR',
          memberNames: [],
        }),
        context(),
      ).ok,
    ).toBe(false);
    expect(
      parseToolCalls(call('add_member', { groupId: 'g-goa', name: 'Dev' }), context()).ok,
    ).toBe(true);
    expect(parseToolCalls(call('add_member', { groupId: 'zzz', name: 'Dev' }), context()).ok).toBe(
      false,
    );
    expect(
      parseToolCalls(
        call('add_personal', { description: 'Coffee', amountMinor: '15000', currency: 'INR' }),
        context(),
      ).ok,
    ).toBe(true);
  });

  it('validates add_income and add_bill', () => {
    expect(
      parseToolCalls(
        call('add_income', {
          description: 'Kumar',
          amountMinor: '500000',
          currency: 'INR',
          category: 'salary',
        }),
        context(),
      ),
    ).toMatchObject({
      ok: true,
      actions: [{ type: 'add_income', category: 'inc.salary', amountMinor: '500000' }],
    });
    // An unknown source is "other income", never a spend category.
    expect(
      parseToolCalls(
        call('add_income', {
          description: 'x',
          amountMinor: '100',
          currency: 'INR',
          category: 'food',
        }),
        context(),
      ),
    ).toMatchObject({ ok: true, actions: [{ category: 'inc.other' }] });
    expect(
      parseToolCalls(
        call('add_income', {
          description: 'x',
          amountMinor: '0',
          currency: 'INR',
          category: 'gift',
        }),
        context(),
      ).ok,
    ).toBe(false);

    const bill = (dueDate: unknown) =>
      parseToolCalls(
        call('add_bill', {
          description: 'Electricity',
          amountMinor: '240000',
          currency: 'INR',
          dueDate,
        }),
        context(),
      );
    expect(bill('2026-10-10')).toMatchObject({
      ok: true,
      actions: [{ type: 'add_bill', dueDate: '2026-10-10' }],
    });
    // Today is 2026-10-07: a date already past rolls to the next such day.
    expect(bill('2026-10-05')).toMatchObject({ ok: true, actions: [{ dueDate: '2026-11-05' }] });
    expect(bill('10th').ok).toBe(false);
    expect(bill(undefined).ok).toBe(false);
  });

  it('returns answers and clarifications; a clarification drops actions', () => {
    expect(
      parseToolCalls(call('answer_question', { text: 'Anu owes you 1,250.' }), context()),
    ).toMatchObject({
      ok: true,
      actions: [],
      answer: 'Anu owes you 1,250.',
    });
    const r = parseToolCalls(
      [
        { name: 'add_expense', input: expense() },
        { name: 'ask_clarification', input: { question: 'Which group?' } },
      ],
      context(),
    );
    expect(r).toEqual({ ok: true, actions: [], clarify: 'Which group?' });
  });

  it('keeps several actions in spoken order and fails the lot if one is bad', () => {
    const two = [
      { name: 'add_member', input: { groupId: 'g-goa', name: 'Dev' } },
      { name: 'add_expense', input: expense() },
    ];
    const r = parseToolCalls(two, context());
    expect(r.ok && r.actions.map((a) => a.type)).toEqual(['add_member', 'add_expense']);
    expect(
      parseToolCalls([...two, { name: 'add_expense', input: expense({ groupId: 'x' }) }], context())
        .ok,
    ).toBe(false);
  });

  it('fails with no tool, an unknown tool, or non-object input', () => {
    expect(parseToolCalls([], context()).ok).toBe(false);
    expect(parseToolCalls(call('delete_everything', {}), context()).ok).toBe(false);
    expect(parseToolCalls(call('add_expense', null), context()).ok).toBe(false);
  });
});

describe('userMessage', () => {
  it('passes the transcript through', () => {
    expect(userMessage({ cloud: ' Dinner 500 ' })).toBe('Dinner 500');
  });

  it('frames a follow-up as the answer to the earlier question', () => {
    expect(
      userMessage({
        cloud: 'the Renny group',
        followUp: { transcript: '8000 for Renny', question: 'Which group?' },
      }),
    ).toBe(
      'Earlier command: 8000 for Renny\nYou asked: Which group?\nTheir answer:\nthe Renny group',
    );
  });
});

describe('misheard amounts and tappable clarification', () => {
  const heard = 'I had 500 rupees for breakfast and Goa trip. Split, $3,030.30.';

  it('teaches the model the "<amount> for <thing> in <group>" shape and transcription artifacts', () => {
    const prompt = systemPrompt(context());
    expect(prompt).toContain('"<amount> for <thing> in/and/at <group name>"');
    expect(prompt).toContain('ONE expense in that group');
    expect(prompt).toContain('transcription artifact');
    expect(prompt).toContain('head-counts');
    expect(prompt).toContain('Ask only when there is no amount');
    expect(prompt).toContain('Prefer a sensible guess to a question');
    expect(prompt).toContain('Who paid: the speaker');
    // The static block stays free of anything per-person.
    expect(prompt).toContain('GROUP g-goa "Goa trip"');
    expect(heard).toContain('$3,030.30');
  });

  it('accepts the one expense the model should return for that sentence', () => {
    const r = parseToolCalls(
      call(
        'add_expense',
        expense({
          groupId: 'g-goa',
          description: 'Breakfast',
          amountMinor: '50000',
          split: {
            mode: 'equal',
            shares: [{ memberId: 'm-me' }, { memberId: 'm-anu' }, { memberId: 'm-ravi' }],
          },
        }),
      ),
      context(),
    );
    expect(r).toMatchObject({
      ok: true,
      actions: [{ type: 'add_expense', groupId: 'g-goa', amountMinor: '50000', currency: 'INR' }],
    });
  });

  it('keeps 2-4 valid options with a clarification, trimming and ignoring unknown icons', () => {
    const r = parseToolCalls(
      call('ask_clarification', {
        question: 'Which amount should I use?',
        options: [
          {
            label: ' ₹500 ',
            detail: 'Breakfast',
            icon: 'food',
            answer: '500 rupees for Breakfast',
          },
          {
            label: '$3,030.30',
            detail: 'Goa trip (split in group)',
            icon: 'bogus',
            answer: '3030.30 dollars',
          },
        ],
      }),
      context(),
    );
    expect(r).toEqual({
      ok: true,
      actions: [],
      clarify: 'Which amount should I use?',
      clarifyOptions: [
        { label: '₹500', detail: 'Breakfast', icon: 'food', answer: '500 rupees for Breakfast' },
        { label: '$3,030.30', detail: 'Goa trip (split in group)', answer: '3030.30 dollars' },
      ],
    });
  });

  it('stays backwards compatible and drops bad option lists instead of failing', () => {
    const opt = (n: number) => ({ label: `L${n}`, answer: `A${n}` });
    const ask = (options?: unknown) =>
      parseToolCalls(call('ask_clarification', { question: 'Which?', options }), context());
    expect(ask()).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    expect(ask([opt(1)])).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    expect(ask([1, 2, 3, 4, 5].map(opt))).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    expect(ask([opt(1), { label: 'x' }])).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    expect(ask([opt(1), opt(1)])).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    expect(ask('nope')).toEqual({ ok: true, actions: [], clarify: 'Which?' });
    const long = ask([{ label: 'x'.repeat(100), answer: 'y'.repeat(500) }, opt(2)]);
    expect(long).toMatchObject({ ok: true });
    if (long.ok) expect(long.clarifyOptions?.[0]?.label).toHaveLength(40);
  });
});

describe('update_expense (follow-up turns)', () => {
  const saved = (kind: 'personal' | 'group' = 'personal') => ({
    ...context(),
    saved: {
      id: 'exp-1',
      kind,
      groupId: kind === 'group' ? 'g-goa' : null,
      question: 'Where was this?',
    },
  });
  const ok = (input: unknown, ctx: VoiceContext = saved()) =>
    parseToolCalls(call('update_expense', input), ctx);

  it('accepts a place and a payment method for the saved expense', () => {
    const r = ok({ expenseId: 'exp-1', place: ' Taj ', paymentMethod: 'Card' });
    expect(r).toEqual({
      ok: true,
      actions: [],
      update: { expenseId: 'exp-1', place: 'Taj', paymentMethod: 'card' },
    });
  });

  it('rejects another expense id', () => {
    const r = ok({ expenseId: 'exp-2', place: 'Taj' });
    expect(r.ok).toBe(false);
  });

  it('is refused outside a follow-up', () => {
    expect(ok({ expenseId: 'exp-1', place: 'Taj' }, context()).ok).toBe(false);
  });

  it('refuses to add or settle anything in a follow-up', () => {
    const r = parseToolCalls(
      call('add_personal', { description: 'x', amountMinor: '100', currency: 'INR' }),
      saved(),
    );
    expect(r.ok).toBe(false);
    const s = parseToolCalls(
      [
        { name: 'update_expense', input: { expenseId: 'exp-1', place: 'Taj' } },
        { name: 'nudge', input: { groupId: 'g-goa', toMemberId: 'm-anu', currency: 'INR' } },
      ],
      saved(),
    );
    expect(s.ok).toBe(false);
  });

  it('requires at least one real change and a known payment method', () => {
    expect(ok({ expenseId: 'exp-1' }).ok).toBe(false);
    expect(ok({ expenseId: 'exp-1', place: '  ' }).ok).toBe(false);
    expect(ok({ expenseId: 'exp-1', paymentMethod: 'bitcoin' }).ok).toBe(false);
    expect(ok({ expenseId: 'exp-1', wantsReceipt: 'yes' }).ok).toBe(false);
    expect(ok({ expenseId: 'exp-1', wantsReceipt: true })).toMatchObject({
      ok: true,
      update: { wantsReceipt: true },
    });
  });

  it("splitWith: members must be the caller's own groups and never the caller", () => {
    const good = ok({
      expenseId: 'exp-1',
      splitWith: { groupId: 'g-goa', memberIds: ['m-anu', 'm-anu'] },
    });
    expect(good).toMatchObject({
      ok: true,
      update: { splitWith: { groupId: 'g-goa', memberIds: ['m-anu'] } },
    });
    expect(
      ok({ expenseId: 'exp-1', splitWith: { groupId: 'g-nope', memberIds: ['m-anu'] } }).ok,
    ).toBe(false);
    expect(
      ok({ expenseId: 'exp-1', splitWith: { groupId: 'g-goa', memberIds: ['m-sam'] } }).ok,
    ).toBe(false);
    expect(
      ok({ expenseId: 'exp-1', splitWith: { groupId: 'g-goa', memberIds: ['m-me'] } }).ok,
    ).toBe(false);
    expect(ok({ expenseId: 'exp-1', splitWith: { groupId: 'g-goa', memberIds: [] } }).ok).toBe(
      false,
    );
  });

  it('a group expense cannot be shared from here', () => {
    expect(
      ok(
        { expenseId: 'exp-1', splitWith: { groupId: 'g-goa', memberIds: ['m-anu'] } },
        saved('group'),
      ).ok,
    ).toBe(false);
  });

  it('still lets the model ask or answer', () => {
    expect(
      parseToolCalls(call('ask_clarification', { question: 'Which place?' }), saved()),
    ).toMatchObject({
      ok: true,
      clarify: 'Which place?',
    });
  });

  it('keeps the static prompt identical; only the context carries the follow-up', () => {
    expect(systemPrompt(saved())).toContain('FOLLOW-UP about a personal expense');
    expect(systemPrompt(saved())).toContain('expenseId exp-1');
    expect(systemPrompt(context())).not.toContain('FOLLOW-UP about');
    expect(
      systemPrompt(saved()).startsWith(systemPrompt(context()).split('\n\nContext:')[0]!),
    ).toBe(true);
  });
});

describe('restricted family splits', () => {
  function familyContext() {
    const c = context();
    return {
      ...c,
      groups: [
        {
          ...c.groups[0]!,
          families: {
            sharma: { name: 'Sharma', memberIds: ['m-me'] },
            patel: { name: 'Patel', memberIds: ['m-anu'] },
          },
        },
        ...c.groups.slice(1),
      ],
    };
  }
  it('does not append excluded family members as standalone units', () => {
    const result = parseToolCalls(
      call(
        'add_expense',
        expense({
          split: {
            mode: 'units',
            unitIds: ['sharma'],
            shares: [{ memberId: 'm-me' }, { memberId: 'm-anu' }, { memberId: 'm-ravi' }],
          },
        }),
      ),
      familyContext(),
    );
    expect(result).toMatchObject({
      ok: true,
      actions: [
        {
          split: {
            mode: 'units',
            shares: [{ memberId: 'm-me' }, { memberId: 'm-ravi' }],
          },
        },
      ],
    });
  });
  it.each([['invented'], ['sharma', 'invented'], [42]])(
    'rejects invalid unit ids %j',
    (...unitIds) => {
      expect(
        parseToolCalls(
          call(
            'add_expense',
            expense({
              split: { mode: 'units', unitIds, shares: [{ memberId: 'm-me' }] },
            }),
          ),
          familyContext(),
        ).ok,
      ).toBe(false);
    },
  );
});

describe('how-to questions', () => {
  it('the cached prompt carries the app guide and routes how-to questions to answer_question', () => {
    const prompt = systemPrompt(context());
    const heading = prompt.indexOf('\nAPP GUIDE (for how-to questions');
    expect(heading).toBeGreaterThan(-1);
    expect(prompt).toMatch(/question about how to use Waves .* call answer_question/);
    expect(heading).toBeLessThan(prompt.indexOf('Context:'));
  });

  it('a how-to answer saves nothing', () => {
    const r = parseToolCalls(
      [{ name: 'answer_question', input: { text: 'Open the group and tap Add someone.' } }],
      context(),
    );
    expect(r).toMatchObject({
      ok: true,
      actions: [],
      answer: 'Open the group and tap Add someone.',
    });
  });
});
