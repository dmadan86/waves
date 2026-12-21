// @vitest-environment happy-dom
import { createElement as ce, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { OwesCard } from '@/components/person/OwesCard';
import {
  Chevron,
  GroupChip,
  HeroCircleButton,
  NavRow,
  PairGroupCard,
  PairHero,
  PairSheet,
  PairTitle,
  PickGroupSheet,
} from '@/components/person/pairParts';
import { PersonHistory } from '@/components/person/PersonHistory';

import { mount } from './covD-mount';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  remind: {
    open: vi.fn(),
    reminded: false,
    pending: false,
    sheet: null as ReactNode,
    outcome: null as null | { ok: boolean; label: string },
  },
}));
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({
    children,
    visible,
    title,
  }: {
    children: ReactNode;
    visible: boolean;
    title?: string;
  }) => (visible ? ce('div', null, title, children) : null),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (...a: unknown[]) => h.push(...a) } }));
vi.mock('@/lib/useRemind', () => ({ useRemind: () => h.remind }));
vi.mock('@/data/hooks', () => ({
  useGroup: (id: string) => ({
    group: { data: id ? { id, join_token: 'tok' } : undefined },
    members: { data: id ? [{ id: 'om1', profile_id: 'p1', invite_phone: null }] : [] },
  }),
  useMyTimeline: () => ({
    data: [
      {
        id: 'x1',
        groupId: 'g1',
        groupName: 'Trip',
        day: '2026-12-01',
        at: 1,
        memberIds: ['om1'],
        description: 'Taxi',
        category: 'transport',
        categoryMeta: null,
        amount: 1200n,
        currency: 'USD',
      },
      {
        id: 'x2',
        groupId: 'g1',
        groupName: 'Trip',
        day: '2026-12-05',
        at: 2,
        memberIds: ['om1'],
        description: '',
        category: 'food',
        categoryMeta: null,
        amount: 300n,
        currency: 'USD',
      },
      {
        id: 'x3',
        groupId: 'g2',
        groupName: 'Other',
        day: '2026-12-05',
        at: 2,
        memberIds: ['zz'],
        description: 'Nope',
        category: null,
        categoryMeta: null,
        amount: 1n,
        currency: 'USD',
      },
    ],
  }),
}));
vi.mock('@/components/home/FriendsHeroBackground', () => ({ FriendsHeroBackground: () => null }));
vi.mock('@/components/GroupPhoto', () => ({ GroupPhoto: () => null }));
vi.mock('@/components/ScenicScreenHero', () => ({ useHeroStatusBar: () => {} }));
vi.mock('@/lib/heroScenePreference', () => ({ useHeroScene: () => 'beach' }));

const group = (over: Record<string, unknown> = {}) =>
  ({
    groupId: 'g1',
    name: 'Trip',
    type: 'trip',
    memberCount: 3,
    startDate: '2026-12-01',
    endDate: '2026-12-05',
    photoPath: null,
    coverEmoji: null,
    otherMemberId: 'om1',
    lines: [
      { currency: 'USD', net: 1500n, direct: 1500n, basis: 'direct' },
      { currency: 'EUR', net: -200n, direct: -100n, basis: 'simplified' },
    ],
    ...over,
  }) as never;

describe('person parts', () => {
  it('OwesCard: owed with remind, owing settle, blocked, nothing', async () => {
    const onSettle = vi.fn();
    const m = await mount(
      <OwesCard
        name="Asha"
        totals={[
          { currency: 'USD', net: 1500n },
          { currency: 'INR', net: 9000n },
          { currency: 'EUR', net: -200n },
        ]}
        groups={[
          group(),
          group({
            groupId: 'g2',
            name: 'Flat',
            lines: [{ currency: 'USD', net: 100n, direct: 100n, basis: 'direct' }],
          }),
        ]}
        canAct
        onSettle={onSettle}
      />,
    );
    await m.press(/Remind/i);
    expect(h.remind.open).toHaveBeenCalled();
    await m.press(/^Settle up/);
    expect(onSettle).toHaveBeenCalled();
    await m.unmount();

    h.remind.outcome = { ok: false, label: 'Could not send' };
    const o = await mount(
      <OwesCard
        name="Asha"
        totals={[{ currency: 'USD', net: 1500n }]}
        groups={[group()]}
        canAct
        onSettle={onSettle}
      />,
    );
    expect(o.text()).toContain('Could not send');
    await o.unmount();
    h.remind.outcome = null;
    h.remind.reminded = true;
    const r = await mount(
      <OwesCard
        name="Asha"
        totals={[{ currency: 'USD', net: 1500n }]}
        groups={[]}
        canAct
        onSettle={onSettle}
      />,
    );
    expect(r.text().length).toBeGreaterThan(0);
    await r.unmount();

    const owing = await mount(
      <OwesCard
        name="Ben"
        totals={[{ currency: 'USD', net: -500n }]}
        groups={[]}
        canAct
        onSettle={onSettle}
      />,
    );
    await owing.press(/^Settle up/);
    await owing.unmount();
    const blocked = await mount(
      <OwesCard
        name="Ben"
        totals={[{ currency: 'USD', net: -500n }]}
        groups={[]}
        canAct={false}
        onSettle={onSettle}
      />,
    );
    expect(blocked.el.querySelector('[role="button"]')).toBeNull();
    await blocked.unmount();
    const none = await mount(
      <OwesCard name="Ben" totals={[]} groups={[]} canAct onSettle={onSettle} />,
    );
    expect(none.text()).toBe('');
    await none.unmount();
  });

  it('PersonHistory lists shared bills newest first and opens one', async () => {
    const m = await mount(<PersonHistory pairs={[{ groupId: 'g1', otherMemberId: 'om1' }]} />);
    expect(m.text()).toContain('Taxi');
    expect(m.text()).not.toContain('Nope');
    await m.press(/Taxi/);
    expect(h.push).toHaveBeenCalledWith('/group/g1/expense/x1');
    await m.unmount();
    const e = await mount(<PersonHistory pairs={[]} />);
    expect(e.text()).toBe('');
    await e.unmount();
  });

  it('pair layout pieces and the group picker', async () => {
    const onPress = vi.fn();
    const onPick = vi.fn();
    const m = await mount(
      <>
        <PairHero>
          <PairTitle numberOfLines={1}>Asha</PairTitle>
          <HeroCircleButton icon="close" label="Close it" onPress={onPress} />
        </PairHero>
        <PairSheet>
          <Chevron />
          <GroupChip group={group()} />
          <GroupChip group={group({ type: 'weird', name: 'Odd' })} />
          <PairGroupCard group={group({ startDate: null, endDate: null })} onPress={onPress} />
          <PairGroupCard group={group({ lines: [] })} onPress={onPress} divider />
          <NavRow icon="people" title="Groups" body="All shared" onPress={onPress} divider />
        </PairSheet>
        <PickGroupSheet
          visible
          onClose={vi.fn()}
          groups={[group(), group({ groupId: 'g9', name: 'Nine' })]}
          onPick={onPick}
          name="Asha"
        />
        <PickGroupSheet
          visible
          onClose={vi.fn()}
          groups={[]}
          onPick={onPick}
          name="Asha"
          body="Custom body"
        />
      </>,
    );
    expect(m.text()).toContain('Asha');
    expect(m.text()).toContain('Custom body');
    await m.press('Close it');
    await m.press(/^Groups\./);
    expect(onPress).toHaveBeenCalledTimes(2);
    await m.press(/^Nine\./);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ groupId: 'g9' }));
    await m.unmount();
  });
});
