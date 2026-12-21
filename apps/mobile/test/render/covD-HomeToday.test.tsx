// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings, fill } from '@/i18n';
import { HomeNeedsCard, NeedsYouCard } from '@/components/home/HomeToday';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({
  people: [] as unknown[],
  captures: [] as unknown[],
  myBills: [] as unknown[],
  post: vi.fn(async () => undefined),
  push: vi.fn(),
  navigate: vi.fn(),
  toast: vi.fn(),
  pending: new Set<string>(),
  run: vi.fn(),
  undo: vi.fn(),
  send: vi.fn(async () => ({ ok: true, label: 'sent' }) as unknown),
  outcome: null as null | { ok: boolean },
}));

vi.mock('@/data/hooks', () => ({
  usePeopleBalances: () => ({ data: st.people }),
  useCaptures: () => ({ data: st.captures }),
  useMyTimeline: () => ({ data: [] }),
}));
vi.mock('@/data/homeSpaces', () => ({ useHomeSpaceFigures: () => ({ myBills: st.myBills }) }));
vi.mock('@/data/postRecurring', () => ({ usePostRecurring: () => ({ post: st.post }) }));
vi.mock('@/components/IncomeSource', () => ({ useSourceLabel: () => () => '' }));
vi.mock('@/lib/nudge', () => ({
  useNudge: () => ({ send: st.send, pending: false, outcome: st.outcome }),
}));
vi.mock('@/lib/useUndoableAction', () => ({
  useUndoableAction: () => ({
    isPending: (k: string) => st.pending.has(k),
    run: (fn: () => unknown, opts: unknown) => {
      st.run(opts);
      return fn();
    },
    undo: (k: string) => st.undo(k),
  }),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: null, isGuest: false }) }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: st.toast }) }));
vi.mock('@/lib/navigation', () => ({
  router: { push: (p: unknown) => st.push(p), navigate: (p: unknown) => st.navigate(p) },
}));
vi.mock('@/components/home/HomePromptRows', async (load) => ({
  ...(await load<typeof import('@/components/home/HomePromptRows')>()),
  usePromptRow: () => ({
    key: 'tip',
    icon: 'bulb-outline',
    title: 'A tip',
    subtitle: 'Tip body',
    action: 'Show me',
    onAction: () => st.push('/tip'),
    onDismiss: () => undefined,
  }),
}));

const t = activeStrings();
const h = t.homeToday;
const today = '2026-12-17';

const rule = {
  id: 'r1',
  txnKind: 'expense',
  amount: 5000n,
  currency: 'USD',
  category: null,
  note: 'Rent',
  cadence: 'monthly',
  interval: 1,
  secondDay: null,
  anchorDate: '2026-12-19',
  nextDate: '2026-12-19',
  endDate: null,
  autoPost: false,
  active: true,
};
const person = (key: string, net: string, over: Record<string, unknown> = {}) => ({
  person_key: key,
  display_name: `P ${key}`,
  net,
  currency: 'USD',
  only_group_id: 'g1',
  member_id: `m-${key}`,
  avatar_url: null,
  is_demo: false,
  ...over,
});

const ledger = (recurrings: unknown[] = []) =>
  ({ txns: [], recurrings, currency: 'USD', today }) as never;

beforeEach(() => {
  st.people = [];
  st.captures = [];
  st.myBills = [];
  st.pending = new Set();
  st.outcome = null;
  for (const f of [st.post, st.push, st.navigate, st.toast, st.run, st.undo, st.send])
    f.mockClear();
});

describe('NeedsYouCard', () => {
  it('bills: personal and shared, open, pay and mark paid', async () => {
    st.myBills = [
      {
        ruleId: 'gr1',
        date: '2026-12-18',
        description: 'Power bill',
        amount: 3000n,
        currency: 'USD',
        groupId: 'g2',
      },
    ];
    st.people = [person('a', '1500')];
    const snap = vi.fn();
    const m = await mount(
      <NeedsYouCard ledger={ledger([rule])} viewerId="v" hidden={false} all onSnapshot={snap} />,
    );
    const txt = m.text();
    expect(txt).toContain('Rent');
    expect(txt).toContain('Power bill');
    expect(txt).not.toContain('P a');
    const [rows] = snap.mock.calls[0] as [{ href: string }[]];
    expect(rows.map((r) => r.href).sort()).toEqual(['/group/g2', '/personal/upcoming']);
    await m.press('Power bill');
    expect(st.push).toHaveBeenLastCalledWith('/group/g2');
    await m.press('Rent');
    expect(st.push).toHaveBeenLastCalledWith('/personal/upcoming');
    await m.press(`${h.pay}, Power bill`);
    expect(st.push).toHaveBeenLastCalledWith('/group/g2');
    await m.press(`${h.markPaid}, Rent`);
    expect(st.post).toHaveBeenCalledWith(expect.objectContaining({ id: 'r1' }), '2026-12-19');
    expect(m.text()).toContain(fill(t.common.markedPaid, { title: 'Rent' }));
    await m.unmount();
  });

  it('people and reviews: open, pay, review, remind', async () => {
    st.people = [
      person('a', '1500'),
      person('b', '-2500'),
      person('c', '0'),
      person('d', '100', { is_demo: true }),
      person('e', '900', { only_group_id: null }),
    ];
    st.captures = [{ id: 'c1' }, { id: 'c2' }];
    const snap = vi.fn();
    const m = await mount(
      <NeedsYouCard ledger={ledger()} viewerId="v" hidden={false} all onSnapshot={snap} />,
    );
    const txt = m.text();
    expect(txt).toContain('P a');
    expect(txt).toContain('P b');
    expect(txt).not.toContain('P d');
    const [rows] = snap.mock.calls[0] as [{ href: string }[]];
    expect(rows.some((r) => r.href === '/captures')).toBe(true);
    expect(rows.some((r) => r.href.startsWith('/friends/person/'))).toBe(true);
    await m.press('P b');
    expect(String(st.push.mock.lastCall?.[0])).toContain('/friends/person/b');
    await m.press(`${h.pay}, P b`);
    expect(st.push).toHaveBeenLastCalledWith('/settle-up');
    await m.press(`${h.review}, ${fill(h.reviewTitle, { n: 2 })}`);
    expect(st.navigate).toHaveBeenCalledWith('/captures');
    await m.press(fill(h.remindName, { name: 'P a' }));
    expect(st.send).toHaveBeenCalled();
    expect(st.toast).toHaveBeenCalledWith(fill(t.common.reminderSent, { name: 'P a' }), 'positive');
    await m.press(fill(h.remindName, { name: 'P e' }));
    expect(String(st.push.mock.lastCall?.[0])).toContain('/friends/person/e');
    await m.unmount();
  });

  it('pending undo states and masked amounts', async () => {
    st.pending = new Set(['paid:r1:2026-12-19']);
    const m = await mount(<NeedsYouCard ledger={ledger([rule])} viewerId="v" hidden />);
    expect(m.text()).toContain(h.needsYou);
    await m.press(`${t.voice.autoUndo}, ${fill(t.common.markedPaid, { title: 'Rent' })}`);
    expect(st.undo).toHaveBeenCalledWith('paid:r1:2026-12-19');
    await m.press(h.seeAll);
    expect(st.push).toHaveBeenLastCalledWith('/needs');
    await m.unmount();

    st.people = [person('a', '1500')];
    st.pending = new Set(['nudge:g1:m-a']);
    const n = await mount(<NeedsYouCard ledger={ledger()} viewerId="v" hidden />);
    await n.press(`${t.voice.autoUndo}, P a`);
    expect(st.undo).toHaveBeenCalledWith('nudge:g1:m-a');
    await n.unmount();
  });

  it('one side only, already reminded', async () => {
    st.people = [
      person('a', '1500'),
      person('b', '-2500'),
      person('x', '700', { currency: 'EUR' }),
    ];
    st.outcome = { ok: true };
    const o = await mount(
      <NeedsYouCard ledger={ledger()} viewerId="v" hidden={false} only="owed" currency="USD" />,
    );
    expect(o.text()).toContain('P a');
    expect(o.text()).not.toContain('P b');
    expect(o.text()).not.toContain('P x');
    await o.unmount();
    const p = await mount(
      <NeedsYouCard ledger={ledger()} viewerId="v" hidden={false} only="owe" />,
    );
    expect(p.text()).toContain('P b');
    await p.unmount();
  });

  it('a failed reminder toasts negative', async () => {
    st.people = [person('a', '1500')];
    st.send.mockResolvedValueOnce({ ok: false, label: 'Could not' });
    const m = await mount(<NeedsYouCard ledger={ledger()} viewerId="v" hidden={false} />);
    await m.press(fill(h.remindName, { name: 'P a' }));
    expect(st.toast).toHaveBeenCalledWith('Could not', 'negative');
    await m.unmount();
  });

  it('nothing needs you', async () => {
    const m = await mount(<NeedsYouCard ledger={ledger()} viewerId="v" hidden={false} />);
    expect(m.text()).toContain(h.nothingNeeds);
    await m.unmount();
  });

  it('HomeNeedsCard adds the prompt row', async () => {
    const m = await mount(<HomeNeedsCard ledger={ledger()} viewerId="v" hidden={false} />);
    expect(m.text()).toContain('A tip');
    await m.press('A tip');
    expect(st.push).toHaveBeenCalledWith('/tip');
    await m.unmount();
  });
});
