// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { SettleGroupList, type SettleCandidate } from '@/components/home/SettleGroupList';
import { GroupType } from '@/data/types';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({ push: vi.fn(), live: true, guest: false }));

vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ isGuest: st.guest }) }));
vi.mock('@/lib/useReferralsLive', () => ({ useReferralsLive: () => st.live }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/components/GroupPhoto', () => ({ GroupPhoto: () => null }));

const t = activeStrings();
const d = t.homeDash;

const g = (id: string, over: Partial<SettleCandidate> = {}): SettleCandidate => ({
  id,
  title: `Group ${id}`,
  coverEmoji: null,
  photoPath: null,
  balance: 100n,
  currency: 'USD',
  memberCount: 3,
  lastActivityAt: 0,
  type: GroupType.Trip,
  isAdmin: false,
  ...over,
});

beforeEach(() => {
  st.push.mockClear();
  st.live = true;
  st.guest = false;
});

describe('SettleGroupList', () => {
  it('empty: all done, footer actions including invite', async () => {
    const m = await mount(<SettleGroupList groups={[]} />);
    expect(m.text()).toContain(d.settleAllDone);
    await m.press(d.settleCreate);
    expect(st.push).toHaveBeenLastCalledWith('/new-group');
    await m.press(d.settleScan);
    expect(String(st.push.mock.lastCall?.[0])).toMatch(/^\/capture\?scan=/);
    await m.press(d.settleInvite);
    expect(st.push).toHaveBeenLastCalledWith('/settings/invite');
    await m.unmount();
  });

  it('narrowed and guest: no-match text, no invite', async () => {
    st.guest = true;
    const m = await mount(<SettleGroupList groups={[]} narrowed />);
    expect(m.text()).toContain(t.noGroupsMatch);
    expect(m.byLabel(d.settleInvite)).toBeNull();
    await m.unmount();
  });

  it('sorts by size of balance and opens a group to settle', async () => {
    const groups = [
      g('a', { balance: 50n, type: GroupType.Home }),
      g('b', { balance: -500n, type: GroupType.Friends, lastActivityAt: Date.now() - 86400000 }),
      g('c', { balance: 200n, type: GroupType.Event, coverEmoji: '🎉' }),
      g('d', { balance: 10n, type: GroupType.Other, coverColor: 'blue' }),
    ];
    const m = await mount(<SettleGroupList groups={groups} />);
    const text = m.text();
    expect(text.indexOf('Group b')).toBeLessThan(text.indexOf('Group c'));
    expect(text.indexOf('Group c')).toBeLessThan(text.indexOf('Group a'));
    expect(text).toContain(t.youOwe);
    expect(text).toContain(t.youAreOwed);
    await m.press(new RegExp(`^Group b, `));
    expect(String(st.push.mock.lastCall?.[0])).toContain('b');
    await m.unmount();
  });

  it('one group is an "only" row', async () => {
    const m = await mount(<SettleGroupList groups={[g('x')]} header={null} />);
    expect(m.text()).toContain('Group x');
    await m.unmount();
  });
});
