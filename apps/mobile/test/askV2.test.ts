/**
 * Ask Waves v2, the pure half of the chat side: every plan reaches the model
 * (the server charges it), a 402 turns into a top-up card that re-runs once,
 * the cost line under the composer, the new free record readers, the statement
 * attachment kept with the chat, the "Go" links a reply may carry, exports and
 * the cost-linkage fields of the ask log.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  nextAnnualDate,
  buildStatementDigest,
  parseStatementDigest,
  spendRows,
  type PersonalLicence,
  type PersonalTxn,
  type PersonalVehicle,
  type StatementRow,
} from '@waves/core';

import { STRINGS_BY_LANGUAGE } from '../src/i18n';
import { answerRequest, type AskData } from '../src/lib/ask/answer';
import {
  costLine,
  atZeroCredits,
  creditLevel,
  nudgeFor,
  rerunSettled,
  rerunUsed,
  shouldRerun,
  topupCard,
  topupNext,
  usageFrom,
} from '../src/lib/ask/credits';
import { exportRows, exportWorkbook, previousExport, readExport } from '../src/lib/ask/exportAsk';
import {
  markTopupDone,
  mergeLoaded,
  parseChat,
  updateTopup,
  withAttachment,
} from '../src/lib/ask/history';
import { isLinkTarget, linkButtons, linkRoute, parseAskLinks } from '../src/lib/ask/links';
import {
  daysBetween,
  readChildRecord,
  readRecordQuestion,
  type AskRecords,
} from '../src/lib/ask/records';
import { readQuestion, routeAsk } from '../src/lib/ask/route';
import type { AskAnswerMessage, AskCard, AskExportTarget, AskRequest } from '../src/lib/ask/types';
import { exchangeParams, legacyRetry } from '../src/lib/askLog/params';
import { parseCredits, type CreditsStatus } from '../src/lib/adCreditsPure';
import { backend } from '@/lib/backend';
import {
  askRefusal,
  callSpendingAsk,
  parseAskAnswer,
  parseAskCharge,
} from '../src/lib/spendingAsk/client';
import { groupExpensesForViewer } from '../src/lib/assistantAnswers';

vi.mock('react-native', () => ({}));
vi.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'en' }] }));
vi.mock('@/lib/backend', () => ({ backend: { functions: { invoke: vi.fn() } } }));

const TODAY = '2026-10-19';
const t = STRINGS_BY_LANGUAGE.en;
const v2 = t.askV2;

function txn(over: Partial<PersonalTxn>): PersonalTxn {
  return {
    id: 't',
    kind: 'expense',
    amount: 10000n,
    date: TODAY,
    currency: 'INR',
    category: 'food',
    note: null,
    loanId: null,
    recurringId: null,
    ...over,
  };
}

function vehicle(over: Partial<PersonalVehicle> = {}): PersonalVehicle {
  return {
    id: 'v1',
    type: 'car',
    name: 'Swift',
    registration: 'TN01AB1234',
    makeModel: null,
    year: null,
    fuel: 'petrol',
    currency: 'INR',
    status: 'active',
    odometer: null,
    notes: null,
    customFields: [],
    renewals: [
      {
        id: 'r-ins',
        kind: 'insurance',
        label: null,
        dueDate: '2026-11-02',
        remindDaysBefore: 15,
        policyNumber: null,
        provider: 'Acko',
        amount: 1250000,
      },
      {
        id: 'r-puc',
        kind: 'emission_test',
        label: null,
        dueDate: '2026-10-25',
        remindDaysBefore: 7,
        policyNumber: null,
        provider: null,
        amount: null,
      },
      {
        id: 'r-fc',
        kind: 'inspection',
        label: null,
        dueDate: '2027-03-01',
        remindDaysBefore: 30,
        policyNumber: null,
        provider: null,
        amount: null,
      },
    ],
    ...over,
  };
}

const licence: PersonalLicence = {
  id: 'l1',
  holderName: 'Me',
  number: null,
  licenceClass: null,
  expiry: '2027-01-15',
  remindDaysBefore: 30,
  vehicleIds: [],
};

function records(over: Partial<AskRecords> = {}): AskRecords {
  return {
    vehicles: [vehicle()],
    licences: [licence],
    loans: [
      {
        id: 'L1',
        direction: 'borrowed',
        counterpart: 'HDFC',
        outstanding: 50000000n,
        currency: 'INR',
      },
      { id: 'L2', direction: 'lent', counterpart: 'Ravi', outstanding: 200000n, currency: 'INR' },
      { id: 'L3', direction: 'lent', counterpart: 'Sam', outstanding: 0n, currency: 'INR' },
    ],
    emis: [],
    subscriptions: [
      {
        key: 'netflix',
        title: 'Netflix',
        date: '2026-11-05',
        amount: 64900n,
        currency: 'INR',
        monthly: 64900n,
      },
    ],
    dates: [{ id: 'd1', title: 'Amma · Birthday', day: 3, month: 1 }],
    children: null,
    kidsScreens: false,
    strings: v2,
    renewalLabel: (kind) => t.vehicles.renewalKinds[kind] ?? kind,
    ...over,
  };
}

function data(over: Partial<AskData> = {}, rec: Partial<AskRecords> = {}): AskData {
  return {
    answer: {
      today: TODAY,
      locale: 'en-IN',
      strings: t.voice,
      categoryNames: t.categories,
      data: {
        txns: [
          txn({ id: 't1', amount: 120000n, date: '2026-10-05' }),
          txn({ id: 't2', amount: 80000n, date: '2026-10-19', note: 'Swiggy' }),
          txn({
            id: 'k1',
            amount: 500000n,
            date: '2026-06-10',
            category: 'school',
            note: 'Term fee',
          }),
          txn({
            id: 'k2',
            amount: 70000n,
            date: '2026-07-01',
            category: 'other',
            childId: 'c1',
          } as Partial<PersonalTxn>),
        ],
        budgets: [],
        groups: [],
        catalog: [{ key: 'school', label: 'School', builtinId: null } as never],
      },
    },
    people: [],
    groupNets: [],
    groupNames: [],
    bills: [],
    strings: t.askChat,
    records: records(rec),
    ...over,
  };
}

const wallet = (over: Partial<CreditsStatus> = {}): CreditsStatus => ({
  credits: 5,
  walletCap: 30,
  perAd: 6,
  costs: { voice: 1, scan: 2, export: 6, group: 6, ask: 1 },
  canWatch: true,
  reason: null,
  nextAt: null,
  ...over,
});

describe('routing: the model on every plan, phone answers stay free', () => {
  const free = { today: TODAY, isPro: false, groupNames: ['Goa trip'] };
  it('sends an unread question to the model on free', () => {
    expect(routeAsk('am I saving enough for a house', free)).toEqual({ source: 'ai' });
    expect(routeAsk('compare this month vs last month', free).source).toBe('ai');
  });
  it('still answers a catalog question on the phone', () => {
    expect(routeAsk('how much did I spend this month', free).source).toBe('phone');
  });
  it('reads the record questions on the phone', () => {
    const cases: [string, string][] = [
      ['when is my car insurance due', 'renewals'],
      ['PUC expiry date', 'renewals'],
      ['when is the FC due for my truck', 'renewals'],
      ['road tax renewal', 'renewals'],
      ['when is my bike service due', 'renewals'],
      ['any vehicle renewals coming up', 'renewals'],
      ['when does my driving licence expire', 'licence'],
      ['DL kab expire hoga', 'licence'],
      ['my loans', 'loans'],
      ['how much EMI is pending', 'loans'],
      ['show my subscriptions', 'subscriptions'],
      ['any important dates coming', 'dates'],
      ['upcoming birthdays', 'dates'],
      ['when are the school fees due', 'kids'],
      ['kids fees', 'kids'],
    ];
    for (const [q, intent] of cases)
      expect(routeAsk(q, free), q).toMatchObject({ source: 'phone', intent });
  });
  it('picks the renewal kind', () => {
    expect(readRecordQuestion('when is my car insurance due')).toEqual({
      kind: 'renewals',
      renewal: 'insurance',
    });
    expect(readRecordQuestion('pollution certificate')).toEqual({
      kind: 'renewals',
      renewal: 'emission_test',
    });
    expect(readRecordQuestion('fitness certificate due')).toEqual({
      kind: 'renewals',
      renewal: 'inspection',
    });
    expect(readRecordQuestion('road tax')).toEqual({ kind: 'renewals', renewal: 'road_tax' });
  });
  it('leaves spend questions and dues to their own readers', () => {
    expect(readRecordQuestion('how much did I spend on insurance this month')).toBeNull();
    expect(readQuestion('what bills are due', TODAY)).toEqual({ kind: 'upcoming' });
    expect(readQuestion('is electricity 2400 due on the 10th?', TODAY)).toEqual({
      kind: 'upcoming',
    });
    expect(readRecordQuestion('how much did I spend on kids')).toEqual({
      kind: 'kids',
      spend: true,
    });
  });
});

describe('spending-ask client: credits', () => {
  const failure = (status: number, body: unknown) => ({
    context: new Response(JSON.stringify(body), { status }),
  });
  it('reads 402 ASK_NO_CREDITS', async () => {
    expect(
      await askRefusal(failure(402, { code: 'ASK_NO_CREDITS', credits: 0, cost: 1, perAd: 6 })),
    ).toEqual({ kind: 'noCredits', credits: 0, cost: 1, perAd: 6 });
  });
  it('still reads the old paid refusal', async () => {
    expect(await askRefusal(failure(402, { code: 'SPENDING_ASK_PAID' }))).toEqual({ kind: 'paid' });
  });
  it('reads the off switch, a spent event id and a reconciled 503', async () => {
    // Off (or a guest): the "not available" text, no ad and no upsell.
    expect(await askRefusal(failure(503, { code: 'SPENDING_ASK_OFF' }))).toEqual({
      kind: 'unavailable',
    });
    expect(
      await askRefusal(failure(503, { code: 'SPENDING_ASK_OFF', retryWithSameEventId: true })),
    ).toEqual({ kind: 'unavailable' });
    expect(await askRefusal(failure(409, { code: 'EVENT_USED' }))).toEqual({ kind: 'eventUsed' });
    expect(await askRefusal(failure(503, { retryWithSameEventId: true }))).toEqual({
      kind: 'retrySameEvent',
    });
    expect(topupCard({ kind: 'unavailable' }, 'q', { credits: wallet(), strings: v2 })).toBeNull();
    expect(topupCard({ kind: 'eventUsed' }, 'q', { credits: wallet(), strings: v2 })).toBeNull();
  });
  it('retries a reconciled 503 once, with the same event id', async () => {
    const invoke = vi.mocked(backend.functions.invoke);
    invoke.mockReset();
    const reconciled = {
      data: null,
      error: failure(503, { code: 'SPENDING_ASK_CHARGE_FAILED', retryWithSameEventId: true }),
    };
    invoke
      .mockResolvedValueOnce(reconciled as never)
      .mockResolvedValueOnce({ data: { answer: 'Fine.', facts: [] }, error: null } as never);
    const ok = await callSpendingAsk({ question: 'q', from: TODAY, to: TODAY, eventId: 'e-7' });
    expect(ok.kind).toBe('ok');
    expect(invoke).toHaveBeenCalledTimes(2);
    for (const call of invoke.mock.calls)
      expect((call[1] as { body: { eventId: string } }).body.eventId).toBe('e-7');
    // Twice reconciled: not a third call, "not available".
    invoke.mockReset();
    invoke.mockResolvedValue(reconciled as never);
    expect(
      (await callSpendingAsk({ question: 'q', from: TODAY, to: TODAY, eventId: 'e-8' })).kind,
    ).toBe('unavailable');
    expect(invoke).toHaveBeenCalledTimes(2);
    // A spent id is not retried by itself.
    invoke.mockReset();
    invoke.mockResolvedValue({ data: null, error: failure(409, { code: 'EVENT_USED' }) } as never);
    expect(
      (await callSpendingAsk({ question: 'q', from: TODAY, to: TODAY, eventId: 'e-9' })).kind,
    ).toBe('eventUsed');
    expect(invoke).toHaveBeenCalledTimes(1);
  });
  it('reads the charge on a success', () => {
    expect(parseAskCharge({ source: 'plan', used: 12, limit: 60 })).toEqual({
      source: 'plan',
      used: 12,
      limit: 60,
    });
    expect(parseAskCharge({ source: 'credits', creditsLeft: 1 })).toEqual({
      source: 'credits',
      creditsLeft: 1,
    });
    expect(parseAskCharge(undefined)).toBeNull();
    expect(parseAskCharge({ source: 'bank' })).toBeNull();
  });
  it('reads a wallet with or without the ask price', () => {
    expect(parseCredits(wallet())?.costs.ask).toBe(1);
    const old = wallet();
    delete (old.costs as { ask?: number }).ask;
    expect(parseCredits(old)).not.toBeNull();
    expect(
      parseCredits(wallet({ costs: { voice: 1, scan: 2, export: 6, group: 6, ask: 0 } })),
    ).toBeNull();
  });
});

describe('top-up: 402 → card, re-run once after the credits land', () => {
  const ctx = { credits: null, strings: v2 };
  const topupMsg = (
    id: string,
    card: Partial<Extract<AskCard, { kind: 'topup' }>> = {},
  ): AskAnswerMessage => ({
    id,
    role: 'answer',
    at: 1,
    turn: 1,
    source: 'ai',
    intent: null,
    request: null,
    card: { kind: 'topup', question: 'q', perAd: 6, eventId: 'e1', ...card },
    followUps: [],
  });
  it('turns no credits into a top-up card carrying the question and its event id', () => {
    expect(
      topupCard({ kind: 'noCredits', credits: 0, cost: 1, perAd: 6 }, 'am I saving enough', {
        ...ctx,
        eventId: 'e1',
      }),
    ).toEqual({ kind: 'topup', question: 'am I saving enough', perAd: 6, eventId: 'e1' });
  });
  it('maps the old Pro-only refusal to the Pro upsell, never an ad', () => {
    const card = topupCard({ kind: 'paid' }, 'q', { credits: wallet({ perAd: 8 }), strings: v2 });
    expect(card).toEqual({
      kind: 'upsell',
      text: v2.proOnlyTitle,
      body: v2.proOnlyBody,
      chips: [],
    });
    // Even as the answer to a re-run: the upsell, no second ad.
    expect(topupCard({ kind: 'paid' }, 'q', { ...ctx, eventId: 'e1', rerun: true })?.kind).toBe(
      'upsell',
    );
  });
  it('is no card for other refusals', () => {
    expect(topupCard({ kind: 'rate' }, 'q', { credits: wallet(), strings: v2 })).toBeNull();
  });
  it('re-runs only when credits were credited', () => {
    expect(shouldRerun('credited')).toBe(true);
    for (const o of ['pending', 'closed-early', 'failed', 'unavailable'])
      expect(shouldRerun(o)).toBe(false);
  });
  it('re-runs at most once per question, across cards', () => {
    const first = topupMsg('a1');
    // Fresh card: watch an ad, then run it again.
    expect(topupNext(first.card as never, [first])).toBe('rerun');
    // The re-run came back out of credits again: its card (same event id) only adds credits.
    const again = topupCard({ kind: 'noCredits', credits: 0, cost: 1, perAd: 6 }, 'q', {
      ...ctx,
      eventId: 'e1',
      rerun: true,
    }) as Extract<AskCard, { kind: 'topup' }>;
    expect(again).toMatchObject({ eventId: 'e1', rerun: true });
    const chat = markTopupDone({ chatId: 'c', messages: [first] }, 'a1');
    const second = topupMsg('a2', again);
    expect(topupNext(again, [...chat.messages, second])).toBe('credits');
    // Even a card without the flag: the question already had its re-run.
    expect(topupNext(topupMsg('a3').card as never, [...chat.messages])).toBe('credits');
    expect(rerunUsed(chat.messages, 'e1')).toBe(true);
    expect(rerunUsed(chat.messages, 'other')).toBe(false);
    // In flight (a second tap before the first finished): credits only.
    expect(topupNext(first.card as never, [first], new Set(['e1']))).toBe('credits');
    expect(topupNext((chat.messages[0] as AskAnswerMessage).card as never, chat.messages)).toBe(
      'none',
    );
  });
  it('keeps "Try again" without an ad when the re-run failed on the network', () => {
    const chat = updateTopup({ chatId: 'c', messages: [topupMsg('a1')] }, 'a1', { retry: 'r1' });
    const card = (chat.messages[0] as AskAnswerMessage).card as Extract<AskCard, { kind: 'topup' }>;
    expect(card).toMatchObject({ retry: 'r1' });
    expect(card.done).toBeUndefined();
    expect(topupNext(card, chat.messages)).toBe('retry');
    for (const kind of ['error', 'rate', 'unavailable', 'quota', 'declined', 'eventUsed'] as const)
      expect(rerunSettled(kind)).toBe(false);
    for (const kind of ['ok', 'noCredits', 'paid'] as const) expect(rerunSettled(kind)).toBe(true);
  });
  it('marks the card done so it cannot run twice', () => {
    const done = markTopupDone({ chatId: 'c', messages: [topupMsg('a1')] }, 'a1');
    expect(done.messages[0]).toMatchObject({ card: { kind: 'topup', done: true } });
    // Survives a reload.
    expect(parseChat(JSON.stringify(done))?.messages[0]).toMatchObject({ card: { done: true } });
  });
  it('reads the Pro allowance a plan-paid answer reports', () => {
    expect(usageFrom({ source: 'plan', used: 12, limit: 60 })).toEqual({ used: 12, limit: 60 });
  });
});

describe('credit gate and nudges', () => {
  it('levels a balance against the price of one answer', () => {
    expect(creditLevel(null, 1)).toBe('ok');
    expect(creditLevel(0, 1)).toBe('zero');
    expect(creditLevel(1, 1)).toBe('low');
    expect(creditLevel(2, 1)).toBe('low');
    expect(creditLevel(3, 1)).toBe('ok');
    expect(creditLevel(1, 2)).toBe('zero');
    expect(creditLevel(4, 2)).toBe('low');
  });
  it('holds only Free with an empty wallet; Pro and unknown wallets go to the server', () => {
    expect(atZeroCredits(false, wallet({ credits: 0 }))).toBe(true);
    expect(atZeroCredits(false, wallet({ credits: 1 }))).toBe(false);
    expect(atZeroCredits(true, wallet({ credits: 0 }))).toBe(false);
    expect(atZeroCredits(false, null)).toBe(false);
    expect(atZeroCredits(false, wallet({ credits: 1, costs: { ...wallet().costs, ask: 2 } }))).toBe(
      true,
    );
  });
  it('nudges once at low and once at zero', () => {
    expect(nudgeFor('ok', { low: false, zero: false })).toBeNull();
    expect(nudgeFor('low', { low: false, zero: false })).toBe('low');
    expect(nudgeFor('low', { low: true, zero: false })).toBeNull();
    expect(nudgeFor('zero', { low: true, zero: false })).toBe('zero');
    expect(nudgeFor('zero', { low: true, zero: true })).toBeNull();
  });
  it('sends a question the phone can read to the phone, and the rest to the model', () => {
    const ctx = { today: '2026-12-12' };
    expect(routeAsk('how much did I spend on food this month', ctx).source).toBe('phone');
    expect(routeAsk('who owes me money', ctx).source).toBe('phone');
    expect(routeAsk('should I rent or buy a flat given my savings', ctx).source).toBe('ai');
  });
});

describe('cost line under the composer', () => {
  const ctx = { isPaid: false, usage: null, credits: wallet(), strings: v2 };
  it('says nothing when the phone answers it', () => {
    expect(costLine(false, ctx)).toBeNull();
  });
  it('shows the credit price and balance on free', () => {
    expect(costLine(true, ctx)).toBe('Advanced answer · 1 credit (5 left)');
    expect(
      costLine(true, {
        ...ctx,
        credits: wallet({ costs: { voice: 1, scan: 2, export: 6, group: 6, ask: 2 } }),
      }),
    ).toBe('Advanced answer · 2 credits (5 left)');
    expect(costLine(true, { ...ctx, credits: wallet({ credits: 0 }) })).toContain('none left');
    expect(costLine(true, { ...ctx, credits: null })).toBe(v2.costUnknown);
  });
  it('says included in Pro while the allowance lasts, credits after', () => {
    expect(costLine(true, { ...ctx, isPaid: true })).toBe('Included in Pro');
    expect(costLine(true, { ...ctx, isPaid: true, usage: { used: 48, limit: 60 } })).toBe(
      'Included in Pro (12 of 60 left)',
    );
    expect(costLine(true, { ...ctx, isPaid: true, usage: { used: 60, limit: 60 } })).toBe(
      'Advanced answer · 1 credit (5 left)',
    );
  });
});

describe('record answers (free, on the phone)', () => {
  it('lists vehicle renewals of the asked kind, linking to the vehicle', () => {
    const card = answerRequest({ kind: 'renewals', renewal: 'insurance' }, data());
    expect(card).toMatchObject({
      kind: 'dated',
      rows: [
        {
          title: 'Swift · Insurance',
          date: '2026-11-02',
          inDays: 14,
          minor: '1250000',
          href: { pathname: '/vehicles/[id]', params: { id: 'v1' } },
        },
      ],
      link: { pathname: '/vehicles' },
    });
    expect((card as { text: string }).text).toContain('Swift');
  });
  it('lists every renewal soonest first', () => {
    const card = answerRequest({ kind: 'renewals', renewal: null }, data());
    expect(card.kind === 'dated' && card.rows.map((r) => r.key)).toEqual([
      'v1:r-puc',
      'v1:r-ins',
      'v1:r-fc',
    ]);
  });
  it('says so with no vehicle', () => {
    expect(
      answerRequest({ kind: 'renewals', renewal: null }, data({}, { vehicles: [] })),
    ).toMatchObject({
      kind: 'text',
      text: v2.noVehicles,
    });
  });
  it('gives the licence expiry', () => {
    expect(answerRequest({ kind: 'licence' }, data())).toMatchObject({
      kind: 'dated',
      rows: [{ date: '2027-01-15', minor: null }],
      link: { pathname: '/vehicles/licence' },
    });
  });
  it('sums open loans by direction and lists EMIs when there are any', () => {
    const plain = answerRequest({ kind: 'loans' }, data());
    expect(plain).toMatchObject({
      kind: 'total',
      amounts: [
        { minor: '-50000000', currency: 'INR' },
        { minor: '200000', currency: 'INR' },
      ],
      link: { pathname: 'planning:loans' },
    });
    expect((plain as { text: string }).text).toContain('2 open loans');
    const withEmi = answerRequest(
      { kind: 'loans' },
      data(
        {},
        {
          emis: [
            { key: 'e', title: 'Car EMI', date: '2026-11-05', amount: 1500000n, currency: 'INR' },
          ],
        },
      ),
    );
    expect(withEmi).toMatchObject({ kind: 'dated', rows: [{ title: 'Car EMI', inDays: 17 }] });
  });
  it('lists subscriptions with a monthly total', () => {
    expect(answerRequest({ kind: 'subscriptions' }, data())).toMatchObject({
      kind: 'dated',
      rows: [{ title: 'Netflix' }],
      link: { pathname: '/personal/subscriptions' },
    });
  });
  it('gives the next saved date', () => {
    expect(answerRequest({ kind: 'dates' }, data())).toMatchObject({
      kind: 'dated',
      rows: [{ title: 'Amma · Birthday', date: '2027-01-03' }],
    });
    expect(nextAnnualDate('2026-10-19', 10, 19)).toBe('2026-10-19');
    expect(nextAnnualDate('2027-03-01', 2, 29)).toBe('2028-02-29');
    expect(nextAnnualDate('2026-03-01', 2, 29)).toBe('2027-02-28');
    expect(daysBetween('2026-10-19', '2026-10-18')).toBe(-1);
  });
  it('kids: fees due from child records when the kind exists', () => {
    const child = readChildRecord('c1', {
      name: 'Anu',
      currency: 'INR',
      items: [
        {
          id: 'i1',
          name: 'School fee',
          terms: [
            { id: 't1', name: 'Term 2', dueDate: '2026-11-10', amount: '2500000', paidOn: null },
            {
              id: 't0',
              name: 'Term 1',
              dueDate: '2026-06-10',
              amount: '2500000',
              paidOn: '2026-06-01',
            },
          ],
        },
        { name: '' },
      ],
    });
    expect(child?.items).toHaveLength(1);
    const card = answerRequest(
      { kind: 'kids' },
      data({}, { children: [child!], kidsScreens: true }),
    );
    expect(card).toMatchObject({
      kind: 'dated',
      rows: [
        {
          title: 'Anu · School fee · Term 2',
          minor: '2500000',
          href: { pathname: '/kids/[id]', params: { id: 'c1' } },
        },
      ],
      link: { pathname: '/kids' },
    });
  });
  it('kids: without the kind (or the screens), spend in kids/school categories, no kids links', () => {
    const card = answerRequest({ kind: 'kids' }, data({}, { children: null, kidsScreens: false }));
    expect(card).toMatchObject({
      kind: 'total',
      amounts: [{ minor: '570000', currency: 'INR' }],
      link: { pathname: '/personal/transactions' },
    });
    // A child synced from a newer app, on a build without the screens: rows but no kids route.
    const child = readChildRecord('c1', {
      name: 'Anu',
      items: [{ name: 'Van', terms: [{ dueDate: '2026-10-30', amount: 100000 }] }],
    })!;
    const noScreens = answerRequest(
      { kind: 'kids' },
      data({}, { children: [child], kidsScreens: false }),
    );
    expect(noScreens.kind).toBe('dated');
    expect(JSON.stringify(noScreens)).not.toContain('/kids');
  });
  it('ignores a malformed child record', () => {
    expect(readChildRecord('x', null)).toBeNull();
    expect(readChildRecord('x', { items: [] })).toBeNull();
  });
});

describe('statement attachment', () => {
  const rows: StatementRow[] = [
    {
      index: 0,
      date: '2026-09-02',
      description: 'UPI/SWIGGY/12345678/ravi@okhdfc',
      amount: '45000',
      direction: 'debit',
      ref: null,
      balance: null,
      confidence: 1,
      warnings: [],
    },
    {
      index: 1,
      date: '2026-09-05',
      description: 'SALARY ACME',
      amount: '9000000',
      direction: 'credit',
      ref: null,
      balance: null,
      confidence: 1,
      warnings: [],
    },
    {
      index: 2,
      date: '2026-10-01',
      description: 'AMAZON PAY 99887766',
      amount: '120000',
      direction: 'debit',
      ref: null,
      balance: null,
      confidence: 1,
      warnings: [],
    },
    {
      index: 3,
      date: null,
      description: 'bad',
      amount: '1.5',
      direction: 'debit',
      ref: null,
      balance: null,
      confidence: 1,
      warnings: [],
    },
  ];
  const digest = buildStatementDigest(rows, { name: 'HDFC Mar 2026', currency: 'INR' });
  it('boils the rows down, digits and handles gone from merchants', () => {
    expect(digest).toMatchObject({
      name: 'HDFC Mar 2026',
      from: '2026-09-02',
      to: '2026-10-01',
      count: 3,
      totalOut: '165000',
      totalIn: '9000000',
      monthly: [
        { month: '2026-09', outMinor: '45000', inMinor: '9000000' },
        { month: '2026-10', outMinor: '120000', inMinor: '0' },
      ],
    });
    expect(digest.largest[0]).toMatchObject({ amount: '120000' });
    expect(JSON.stringify(digest)).not.toMatch(/12345678|99887766|@okhdfc/);
    // The server's strict reader takes what the chat sends.
    expect(parseStatementDigest(digest)).toEqual(digest);
  });
  it('is stored with the chat and read back', () => {
    const chat = withAttachment({ chatId: 'c', messages: [] }, digest);
    const back = parseChat(JSON.stringify(chat));
    expect(back?.attachment).toEqual(digest);
    expect(withAttachment(chat, null).attachment).toBeNull();
    expect(parseStatementDigest({ name: 'x' })).toBeNull();
    // A question asked before the history loaded keeps the stored attachment.
    expect(mergeLoaded(chat, { chatId: 'other', messages: [] }).attachment).toEqual(digest);
  });
  it('drops a damaged stored attachment but keeps the chat', () => {
    const back = parseChat(JSON.stringify({ chatId: 'c', messages: [], attachment: { name: 5 } }));
    expect(back).toEqual({ chatId: 'c', messages: [] });
  });
});

describe('links: a closed list mapped to screens', () => {
  it('maps every known target', () => {
    const kids = { kids: true };
    expect(linkRoute('transactions', kids)).toEqual({
      pathname: '/personal/transactions',
      params: {},
    });
    expect(linkRoute('vehicle:abc-123', kids)).toEqual({
      pathname: '/vehicles/[id]',
      params: { id: 'abc-123' },
    });
    expect(linkRoute('group:g1', kids)).toEqual({ pathname: '/group/[id]', params: { id: 'g1' } });
    expect(linkRoute('kid:c1', kids)).toEqual({ pathname: '/kids/[id]', params: { id: 'c1' } });
    for (const target of [
      'upcoming',
      'vehicles',
      'loans',
      'subscriptions',
      'budgets',
      'dates',
      'kids',
    ])
      expect(linkRoute(target, kids), target).not.toBeNull();
  });
  it('drops unknown targets and bad ids', () => {
    expect(isLinkTarget('settings')).toBe(false);
    expect(isLinkTarget('vehicle:../../x')).toBe(false);
    expect(isLinkTarget('group:')).toBe(false);
    expect(
      parseAskLinks([
        { label: 'Go', target: 'transactions' },
        { label: 'Evil', target: 'https://x.test' },
        { label: 'Dup', target: 'transactions' },
        { label: '', target: 'loans' },
        'junk',
      ]),
    ).toEqual([{ label: 'Go', target: 'transactions' }]);
  });
  it('drops kids links on a build without the Kids screens', () => {
    expect(
      linkButtons(
        [
          { label: 'Kids', target: 'kids' },
          { label: 'Loans', target: 'loans' },
        ],
        { kids: false },
      ),
    ).toEqual([{ label: 'Loans', pathname: 'planning:loans', params: {} }]);
  });
  it('arrive on a parsed answer', () => {
    expect(
      parseAskAnswer({
        answer: 'x',
        links: [
          { label: 'See', target: 'vehicle:v1' },
          { label: 'x', target: 'nope' },
        ],
      })?.links,
    ).toEqual([{ label: 'See', target: 'vehicle:v1' }]);
  });
});

describe('export from the chat', () => {
  const read = (rest: string): AskRequest | null => {
    const r = readQuestion(rest, TODAY);
    return r === 'compare' ? null : r;
  };
  const answer = (
    id: string,
    request: AskRequest | null,
    card: AskCard = { kind: 'text', text: '' },
  ): AskAnswerMessage => ({
    id,
    role: 'answer',
    at: 1,
    turn: 1,
    source: request ? 'phone' : 'ai',
    intent: null,
    request,
    card,
    followUps: [],
  });
  it('reads the format and the scope', () => {
    expect(readExport('give me this in Excel', read)).toEqual({
      format: 'xlsx',
      request: null,
      deictic: true,
    });
    expect(readExport('send as PDF', read)).toEqual({
      format: 'pdf',
      request: null,
      deictic: true,
    });
    expect(readExport('export my kid expenses to excel', read)).toEqual({
      format: 'xlsx',
      request: { kind: 'kids', spend: true },
      deictic: false,
    });
    expect(readExport('download all expenses this year as pdf', read)).toMatchObject({
      format: 'pdf',
      request: { kind: 'list', query: { periodKey: 'thisYear', metric: 'sum' } },
    });
    expect(readExport('this month in a spreadsheet', read)).toMatchObject({ format: 'xlsx' });
    expect(readExport('share the excel file of this', read)).toMatchObject({ format: 'xlsx' });
    expect(readExport('how much did I spend this month', read)).toBeNull();
  });
  it('is not an export when the format word is a thing bought', () => {
    for (const q of [
      'how much did I spend in March on Excel courses',
      'how much is my PDF editor subscription',
      'what did I spend on Sheets',
      'what did I spend on Excel this year',
      'did I pay for the pdf converter',
      'show my Excel courses',
      'send money to Ravi for the excel course',
    ]) {
      expect(readExport(q, read), q).toBeNull();
      expect(routeAsk(q, { today: TODAY }).source, q).not.toBe('export');
    }
  });
  it('routes before the question readers, on every plan', () => {
    expect(routeAsk('download all expenses this year as pdf', { today: TODAY })).toMatchObject({
      source: 'export',
      intent: 'export',
    });
  });
  it('exports record answers as their own table, and says when something has no rows', () => {
    expect(readExport('export my vehicle renewals to excel', read)).toMatchObject({
      request: { kind: 'renewals' },
      deictic: false,
    });
    expect(readExport('download my loans as pdf', read)).toMatchObject({
      request: { kind: 'loans' },
    });
    // A balance has no rows: not this month's spending in its place.
    expect(readExport('export who owes me to excel', read)).toEqual({
      format: 'xlsx',
      request: null,
      deictic: false,
    });
    const d = data();
    const renewals = exportRows(
      { kind: 'request', request: { kind: 'renewals', renewal: null } },
      d,
      'Personal',
    );
    expect(renewals.map((r) => r.date)).toEqual(['2026-10-25', '2026-11-02', '2027-03-01']);
    expect(renewals.map((r) => r.minor)).toEqual([null, 1250000n, null]);
    const loans = exportRows({ kind: 'request', request: { kind: 'loans' } }, d, 'Personal');
    expect(loans.map((r) => [r.description, r.minor])).toEqual([
      ['HDFC', -50000000n],
      ['Ravi', 200000n],
    ]);
    const dates = exportRows({ kind: 'request', request: { kind: 'dates' } }, d, 'Personal');
    expect(dates).toHaveLength(1);
    const sheet = exportWorkbook(renewals, v2).Sheets[v2.sheetName]!;
    expect(sheet.E2?.v).toBe('');
    expect(sheet.E3?.v).toBe(12500);
  });
  it('"this" is the immediately previous answer, a model answer included', () => {
    const month = readQuestion('how much did I spend on food this month', TODAY) as AskRequest;
    const listOf = {
      kind: 'request',
      request: { kind: 'list', query: { ...(month as { query: object }).query, metric: 'sum' } },
    };
    expect(previousExport([answer('a', month)])).toEqual(listOf);
    // A balance just before: can't, never an older list.
    expect(
      previousExport([answer('a', month), answer('b', { kind: 'owed', direction: 'owed' })]),
    ).toBe('cant');
    // A model answer with figures: its figures.
    const facts = [{ label: 'Food', amountMinor: '120000', currency: 'INR' }];
    const ai: AskCard = { kind: 'ai', answer: { answer: 'You spent…', facts, subscriptions: [] } };
    expect(previousExport([answer('a', month), answer('b', null, ai)])).toEqual({
      kind: 'facts',
      facts,
    });
    // A model answer in words only: can't.
    const words: AskCard = {
      kind: 'ai',
      answer: { answer: 'Fine.', facts: [], subscriptions: [] },
    };
    expect(previousExport([answer('a', month), answer('b', null, words)])).toBe('cant');
    // A record answer: its own table.
    expect(previousExport([answer('a', { kind: 'licence' })])).toEqual({
      kind: 'request',
      request: { kind: 'licence' },
    });
    expect(previousExport([])).toBe('none');
    const figures = exportRows({ kind: 'facts', facts }, data(), 'Personal');
    expect(figures).toEqual([
      { date: '', description: 'Food', where: '', category: '', minor: 120000n, currency: 'INR' },
    ]);
  });
  it('"this" after a summed-up big list exports every row, not the few shown', () => {
    const many = Array.from({ length: 30 }, (_, i) =>
      txn({
        id: `m${i}`,
        amount: BigInt(1000 + i),
        date: `2026-10-${String((i % 19) + 1).padStart(2, '0')}`,
      }),
    );
    const d = data({
      answer: { ...data().answer, data: { ...data().answer.data, txns: many } },
    });
    const request = readQuestion('list all expenses this month', TODAY) as AskRequest;
    const card = answerRequest(request, d);
    expect(card.kind).toBe('summaryList');
    const target = previousExport([answer('a', request, card)]);
    expect(target).toMatchObject({ kind: 'request', request: { kind: 'list' } });
    const rows = exportRows(target as AskExportTarget, d, 'Personal');
    expect(rows).toHaveLength(30);
    expect(rows).toHaveLength((card as Extract<AskCard, { kind: 'summaryList' }>).count);
  });
  it('exports exactly the rows the question reads', () => {
    const d = data();
    const request = readExport('download all expenses this year as excel', read)!.request!;
    const rows = exportRows({ kind: 'request', request }, d, 'Personal');
    const expected = spendRows(
      { ...(request as Extract<AskRequest, { kind: 'list' }>).query, metric: 'sum' },
      { txns: d.answer.data.txns, budgets: [] },
      groupExpensesForViewer([]),
      { catalog: d.answer.data.catalog },
    );
    expect(rows.map((r) => r.minor).sort()).toEqual(expected.map((r) => r.minor).sort());
    expect(rows).toHaveLength(4);
    expect(rows[0]!.date >= rows[rows.length - 1]!.date).toBe(true);
    const kids = exportRows(
      { kind: 'request', request: { kind: 'kids', spend: true } },
      d,
      'Personal',
    );
    expect(kids.map((r) => r.minor)).toEqual([70000n, 500000n]);
    const sheet = exportWorkbook(rows, v2).Sheets[v2.sheetName]!;
    expect(sheet.A1?.v).toBe('Date');
    expect(sheet.E2?.v).toBeTypeOf('number');
  });
});

describe('ask log: cost linkage', () => {
  const base = {
    chatId: 'c',
    turn: 1,
    question: 'q',
    chip: null,
    intent: null,
    source: 'export' as const,
    answerKind: 'export',
    aiReply: null,
    plan: 'free' as const,
    locale: 'en',
    appVersion: '1',
  };
  const mask = { people: [], groups: [], merchants: [], notes: [] };
  it('sends the event id and the real source', () => {
    const args = exchangeParams({ ...base, eventId: 'e-1' }, mask);
    expect(args).toMatchObject({ p_event_id: 'e-1', p_source: 'export' });
    expect(exchangeParams(base, mask)).not.toHaveProperty('p_event_id');
  });
  it('retries without p_event_id, then with a legacy source, on an older server', () => {
    const args = exchangeParams({ ...base, eventId: 'e-1' }, mask);
    const noEvent = legacyRetry(args, { code: 'PGRST202', message: 'Could not find the function' });
    expect(noEvent).not.toHaveProperty('p_event_id');
    expect(legacyRetry(noEvent!, { code: '22023', message: 'unknown source' })).toMatchObject({
      p_source: 'phone',
    });
    expect(legacyRetry(args, null)).toBeNull();
    expect(
      legacyRetry({ p_source: 'ai' }, { code: '22023', message: 'unknown source' }),
    ).toBeNull();
  });
});
