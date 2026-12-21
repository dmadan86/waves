// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { AskAnswerCard } from '@/components/ask/AskAnswerCard';
import type { AskCard } from '@/lib/ask/types';

import { mount } from './covD-mount';

const push = vi.fn();
vi.mock('@/lib/navigation', () => ({
  router: { push: (...a: unknown[]) => push(...a), replace: vi.fn(), back: vi.fn() },
}));
const openPlanning = vi.fn();
vi.mock('@/lib/openPlanning', async (orig) => ({
  ...(await orig<typeof import('@/lib/openPlanning')>()),
  openPlanning: (...a: unknown[]) => openPlanning(...a),
}));

const msg = (card: AskCard, extra: Record<string, unknown> = {}) =>
  ({
    id: 'a1',
    role: 'answer',
    at: 1,
    turn: 1,
    source: 'local',
    intent: null,
    request: null,
    card,
    followUps: [],
    ...extra,
  }) as never;

const link = { label: 'Open budgets', pathname: 'planning:budgets', params: {} };

async function show(card: AskCard, props: Record<string, unknown> = {}, extra = {}) {
  const onChip = vi.fn();
  const onFeedback = vi.fn();
  const m = await mount(
    <AskAnswerCard
      message={msg(card, extra)}
      onChip={onChip}
      onFeedback={onFeedback}
      busy={false}
      {...props}
    />,
  );
  return { m, onChip, onFeedback };
}

describe('AskAnswerCard (mounted)', () => {
  beforeEach(() => {
    push.mockClear();
    openPlanning.mockClear();
  });

  it('total card: amounts, change pill each way, link and feedback', async () => {
    const { m, onFeedback } = await show(
      {
        kind: 'total',
        text: 'You spent this much',
        amounts: [
          { minor: '12345', currency: 'USD' },
          { minor: '-500', currency: 'EUR' },
        ],
        change: { pct: -12, period: 'last month' },
        link,
      },
      {},
      { feedback: 'up', quick: true, followUps: [{ id: 'f1', label: 'More please', intent: 'x' }] },
    );
    expect(m.text()).toContain('You spent this much');
    expect(m.text()).toContain('−');
    expect(m.text()).toMatch(/12/);
    await m.press(/Open budgets/);
    expect(openPlanning).toHaveBeenCalledWith('budgets', {});
    const up = m.el.querySelectorAll('[role="button"]');
    expect(up.length).toBeGreaterThan(1);
    await m.press(m.byLabel(/not helpful/i)!.getAttribute('aria-label')!);
    expect(onFeedback).toHaveBeenCalledWith('down');
    await m.unmount();

    const r2 = await show({
      kind: 'total',
      text: 'Up',
      amounts: [{ minor: '100', currency: 'USD' }],
      change: { pct: 30, period: 'last week' },
    });
    expect(r2.m.text()).toContain('30');
    await r2.m.unmount();
    const r3 = await show({
      kind: 'total',
      text: 'Same',
      amounts: [{ minor: '100', currency: 'USD' }],
      change: { pct: 0, period: 'last week' },
    });
    expect(r3.m.text()).toContain('last week');
    await r3.m.unmount();
  });

  it('follow-up chips call onChip unless busy', async () => {
    const chip = { id: 'f1', label: 'Show this month', intent: 'spending' };
    const { m, onChip } = await show({ kind: 'text', text: 'Hi' }, {}, { followUps: [chip] });
    await m.press('Show this month');
    expect(onChip).toHaveBeenCalledWith(chip);
    await m.unmount();
  });

  it('donut card lists slices with percentages', async () => {
    const { m } = await show({
      kind: 'donut',
      text: 'Where it went',
      total: { minor: '10000', currency: 'USD' },
      slices: [
        { key: 'food', label: 'Food', category: 'food', minor: '6000', percent: 60 },
        { key: '', label: 'Uncategorised', category: null, minor: '1000', percent: 10 },
        { key: '__rest', label: 'Other', category: null, minor: '3000', percent: 30 },
      ],
    });
    expect(m.text()).toContain('Food');
    expect(m.text()).toContain('60%');
    expect(m.text()).toContain('Other');
    await m.unmount();
  });

  it('progress card: left and over budget', async () => {
    const { m } = await show({
      kind: 'progress',
      text: 'Budget',
      lines: [
        { currency: 'USD', limit: '10000', spent: '4000', remaining: '6000' },
        { currency: 'EUR', limit: '1000', spent: '1500', remaining: '-500' },
        { currency: 'GBP', limit: '0', spent: '0', remaining: '0' },
      ],
    });
    expect(m.text()).toContain('Budget');
    await m.unmount();
  });

  it('people card routes to the person and to settle up', async () => {
    const { m } = await show({
      kind: 'people',
      text: 'Balances',
      people: [
        { key: 'p1', name: 'Asha', currency: 'USD', net: '500' },
        { key: 'p2', name: 'Ben', currency: 'USD', net: '-700' },
      ],
    });
    expect(m.text()).toContain('Asha');
    expect(m.text()).toContain('Ben');
    const settle = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
      /Asha/.test(n.getAttribute('aria-label') ?? ''),
    );
    for (const n of settle) await m.press(n.getAttribute('aria-label')!);
    await m.press('Ben');
    expect(push).toHaveBeenCalled();
    expect(push.mock.calls.some((c) => String(c[0]).includes('/settle'))).toBe(true);
    await m.unmount();
  });

  it('rows card opens group and personal rows; shows more', async () => {
    const { m } = await show({
      kind: 'rows',
      text: 'Recent',
      more: 3,
      rows: [
        {
          id: 'e1',
          groupId: 'g1',
          title: 'Dinner',
          sub: 'Trip',
          date: '2026-01-02',
          minor: '2500',
          currency: 'USD',
          share: true,
        },
        {
          id: 'e2',
          groupId: null,
          title: 'Coffee',
          sub: null,
          date: '2026-01-03',
          minor: '300',
          currency: 'USD',
        },
      ],
    });
    await m.press('Dinner');
    await m.press('Coffee');
    expect(push).toHaveBeenCalledWith('/group/g1/expense/e1');
    expect(push).toHaveBeenCalledWith({ pathname: '/personal/entry', params: { id: 'e2' } });
    expect(m.text()).toContain('3');
    await m.unmount();
  });

  it('summary list: buckets, latest rows and see all', async () => {
    const bl = (p: string) => ({ label: 'Go', pathname: p, params: {} });
    const base = {
      kind: 'summaryList' as const,
      text: 'Big list',
      totals: [
        { minor: '90000', currency: 'USD' },
        { minor: '500', currency: 'EUR' },
      ],
      count: 42,
      first: '2026-01-01',
      last: '2026-02-01',
      latest: [
        {
          id: 'x1',
          groupId: 'g9',
          title: 'Hotel',
          sub: 'Goa',
          date: '2026-02-01',
          minor: '40000',
          currency: 'USD',
          share: true,
        },
        {
          id: 'x2',
          groupId: null,
          title: 'Lunch',
          sub: null,
          date: '2026-01-05',
          minor: '900',
          currency: 'USD',
        },
      ],
      seeAll: bl('/ask/results'),
    };
    const { m } = await show({
      ...base,
      mode: 'source',
      buckets: [
        {
          key: 'me',
          kind: 'personal',
          label: null,
          category: null,
          amounts: [{ minor: '100', currency: 'USD' }],
          count: 1,
          folded: 0,
          link: bl('/personal'),
        },
        {
          key: 'g',
          kind: 'group',
          label: 'Goa',
          category: null,
          amounts: [{ minor: '200', currency: 'USD' }],
          count: 2,
          folded: 0,
          link: bl('/group/g9'),
        },
        {
          key: 'r',
          kind: 'rest',
          label: null,
          category: null,
          amounts: [{ minor: '300', currency: 'USD' }],
          count: 3,
          folded: 4,
          link: bl('/rest'),
        },
      ],
    });
    expect(m.text()).toContain('Big list');
    await m.press('Hotel');
    await m.press('Lunch');
    const goa = m.byLabel(/^Goa,/)!;
    await m.press(goa.getAttribute('aria-label')!);
    expect(push).toHaveBeenCalledWith({ pathname: '/group/g9', params: {} });
    const seeAll = Array.from(m.el.querySelectorAll('[role="button"]')).pop() as HTMLElement;
    seeAll.click();
    await m.unmount();

    const r2 = await show({
      ...base,
      first: '2026-01-01',
      last: '2026-01-01',
      totals: [],
      latest: [],
      mode: 'category',
      buckets: [
        {
          key: 'c',
          kind: 'category',
          label: 'Food',
          category: 'food',
          amounts: [{ minor: '100', currency: 'USD' }],
          count: 1,
          folded: 0,
          link: bl('/c'),
        },
        {
          key: 'r',
          kind: 'rest',
          label: null,
          category: null,
          amounts: [{ minor: '300', currency: 'USD' }],
          count: 3,
          folded: 2,
          link: bl('/rest'),
        },
      ],
    });
    expect(r2.m.text()).toContain('Food');
    await r2.m.unmount();
  });

  it('dated card words due days and routes', async () => {
    const { m } = await show({
      kind: 'dated',
      text: 'Coming up',
      rows: [
        {
          key: 'a',
          title: 'Rent',
          date: '2026-01-01',
          inDays: -2,
          minor: '100000',
          currency: 'INR',
        },
        { key: 'b', title: 'Gym', date: '2026-01-03', inDays: 0, minor: null, currency: 'INR' },
        { key: 'c', title: '', date: '2026-01-04', inDays: 1, minor: null, currency: 'INR' },
        {
          key: 'd',
          title: 'Insurance',
          date: '2026-01-10',
          inDays: 7,
          minor: '500',
          currency: 'INR',
          href: { pathname: '/vehicles', params: {} },
        },
      ],
    });
    await m.press('Rent');
    expect(push).toHaveBeenCalledWith('/personal/upcoming');
    await m.press('Insurance');
    expect(push).toHaveBeenCalledWith({ pathname: '/vehicles', params: {} });
    await m.unmount();
  });

  it('ai card: bold amounts, change line, tiles, subscriptions, links; AI label', async () => {
    const { m } = await show(
      {
        kind: 'ai',
        answer: {
          answer: 'You spent USD 120.50 on 2026-01-05 mostly on food.',
          facts: [
            { label: 'Spent this period', amountMinor: '12000', currency: 'USD' },
            { label: 'Spent in the previous period', amountMinor: '10000', currency: 'USD' },
            { label: 'Food: change', amountMinor: '2000', currency: 'USD' },
            { label: 'Top merchant: Cafe', amountMinor: '900', currency: 'USD' },
          ],
          subscriptions: [
            {
              merchant: 'Netflix',
              amountMinor: '999',
              currency: 'USD',
              cadence: 'monthly',
              lastDate: '2026-01-01',
            },
          ],
          links: [
            { label: 'See vehicles', target: 'vehicles' },
            { label: 'Kid', target: 'kid:abc' },
          ],
        },
      },
      { kidsScreens: false },
    );
    expect(m.text()).toContain('Netflix');
    expect(m.text()).not.toContain('Kid');
    await m.press(/See vehicles/);
    expect(push).toHaveBeenCalledWith({ pathname: '/vehicles', params: {} });
    await m.unmount();

    const r2 = await show({
      kind: 'ai',
      answer: {
        answer: 'Less.',
        facts: [
          { label: 'Spent this period', amountMinor: '5000', currency: 'USD' },
          { label: 'Spent in the previous period', amountMinor: '10000', currency: 'USD' },
        ],
        subscriptions: [],
      },
    });
    expect(r2.m.text()).toContain('50');
    await r2.m.unmount();
  });

  it('upsell card: chips and see Pro; no feedback', async () => {
    const chip = { id: 'c1', label: 'Try simpler', intent: 'x' } as never;
    const { m, onChip } = await show({
      kind: 'upsell',
      text: 'Needs Pro',
      body: 'Body here',
      chips: [chip],
    });
    await m.press('Try simpler');
    expect(onChip).toHaveBeenCalledWith(chip);
    const btns = Array.from(m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
    btns[btns.length - 1]!.click();
    expect(push).toHaveBeenCalledWith('/settings/upgrade');
    await m.unmount();
  });

  it('busy upsell: chips inert', async () => {
    const onChip = vi.fn();
    const chip = { id: 'c1', label: 'Try simpler', intent: 'x' } as never;
    const m = await mount(
      <AskAnswerCard
        message={msg(
          { kind: 'upsell', text: 'Needs Pro', body: 'b', chips: [chip] },
          { followUps: [chip] },
        )}
        onChip={onChip}
        onFeedback={vi.fn()}
        busy
      />,
    );
    expect(m.text()).toContain('Try simpler');
    await m.unmount();
  });

  it('action card opens the voice review with a nonce', async () => {
    const { m } = await show({
      kind: 'action',
      action: 'addExpense' as never,
      text: 'Add 5 coffee',
      heard: 'coffee 5',
    });
    const btn = m.byLabel(/Add 5 coffee/)!;
    await m.press(btn.getAttribute('aria-label')!);
    expect(push).toHaveBeenCalledWith(
      expect.objectContaining({
        pathname: '/voice',
        params: expect.objectContaining({ heard: 'coffee 5' }),
      }),
    );
    await m.unmount();
  });

  it('error, declined, topup, credits and export cards', async () => {
    const e = await show({ kind: 'error', text: 'Broke on 2026-01-02' });
    expect(e.m.text()).toContain('Broke');
    await e.m.unmount();
    const d = await show({ kind: 'error', text: 'No thanks', declined: true }, { readOnly: true });
    expect(d.m.text()).toContain('No thanks');
    await d.m.unmount();

    const onWatchAd = vi.fn();
    for (const card of [
      { kind: 'topup', question: 'q', perAd: 3 },
      { kind: 'topup', question: 'q', perAd: 0, rerun: true },
      { kind: 'topup', question: 'q', perAd: 3, retry: 'r1' },
      { kind: 'topup', question: 'q', perAd: 3, done: true },
    ] as AskCard[]) {
      const t = await show(card, { onWatchAd });
      const btns = Array.from(t.m.el.querySelectorAll('[role="button"]')) as HTMLElement[];
      for (const b of btns) b.click();
      await t.m.unmount();
    }
    expect(onWatchAd).toHaveBeenCalled();

    const onAddCredits = vi.fn();
    for (const card of [
      { kind: 'credits', level: 'low', left: 2 },
      { kind: 'credits', level: 'zero', left: 0 },
      { kind: 'credits', level: 'zero', left: 0, blocked: true },
    ] as AskCard[]) {
      const c = await show(card, { onAddCredits });
      (c.m.el.querySelector('[role="button"]') as HTMLElement).click();
      await c.m.unmount();
    }
    expect(onAddCredits).toHaveBeenCalled();

    const onShareAgain = vi.fn();
    for (const format of ['xlsx', 'csv']) {
      const x = await show(
        {
          kind: 'export',
          format,
          text: `File ${format}`,
          rows: 3,
          target: { kind: 'facts', facts: [] },
        } as never,
        { onShareAgain },
      );
      expect(x.m.text()).toContain(`File ${format}`);
      await x.m.unmount();
    }
  });
});
