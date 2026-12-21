// @vitest-environment happy-dom
import { createElement } from 'react';
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PersonalTabHeader,
  TabHeaderBar,
  usePersonalDashboardHeader,
} from '@/components/personal/PersonalTabHeader';
import { activeStrings } from '@/i18n';

import { mountB, pressMenu } from './covD-F3-util';

const h = vi.hoisted(() => ({
  push: vi.fn(),
  navigate: vi.fn(),
  openPlanning: vi.fn(),
  upcoming: [] as unknown[],
}));
vi.mock('@/lib/navigation', () => ({
  router: { push: h.push, back: vi.fn(), navigate: h.navigate },
}));
vi.mock('expo-router', async (orig) => ({
  ...(await orig<object>()),
  router: { push: h.push, back: vi.fn(), navigate: h.navigate },
  useRouter: () => ({ push: h.push, back: vi.fn(), navigate: h.navigate }),
}));
vi.mock('@/lib/openPlanning', () => ({ openPlanning: h.openPlanning }));
vi.mock('@/components/SpaceSwitcher', () => ({
  SpacePill: ({ label }: { label: string }) => createElement(Text, null, `pill:${label}`),
  SpaceSwitchSheet: ({ open }: { open: boolean }) =>
    open ? createElement(Text, null, 'switch-open') : null,
}));
vi.mock('@/components/PersonAvatar', async () => {
  const rn = await import('react-native');
  return {
    PersonAvatar: ({
      onPress,
      accessibilityLabel,
    }: {
      onPress: () => void;
      accessibilityLabel: string;
    }) => createElement(rn.Pressable, { accessibilityRole: 'button', accessibilityLabel, onPress }),
  };
});
vi.mock('@/components/ScreenHero', () => ({ useHeroStatusBar: () => undefined }));
vi.mock('@/lib/profileCache', () => ({
  useProfileForDisplay: () => ({ display_name: 'Asha', avatar_url: null }),
}));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/data/personal', async (orig) => ({
  ...(await orig<object>()),
  usePersonalLedger: () => ({ txns: [], budgets: [], recurrings: [] }),
}));
vi.mock('@/components/personal/PersonalHomeParts', () => ({
  usePersonalUpcoming: () => h.upcoming,
}));

const t = activeStrings();

beforeEach(() => {
  h.push.mockClear();
  h.openPlanning.mockClear();
});

describe('PersonalTabHeader', () => {
  it('bell, mic and the menu', async () => {
    h.upcoming = [{ key: 'x', kind: 'bill', tone: 'brand', inDays: -1, date: '2026-06-01' }];
    const m = await mountB(
      <PersonalTabHeader title="Money" subtitle="This month" actions={<Text>act</Text>} />,
    );
    expect(m.text()).toContain('Money');
    expect(m.text()).toContain('This month');
    expect(m.text()).toContain(`pill:${t.spaces.personal}`);
    await m.press(t.personalHome.reminders);
    expect(h.push).toHaveBeenCalledWith('/personal/upcoming');
    await m.press(t.personalHome.moreVoice);
    expect(h.push).toHaveBeenCalledWith({ pathname: '/voice', params: { scope: 'personal' } });
    await m.press(t.group.more);
    await pressMenu(m, t.comingUp.tileBudgets);
    expect(h.openPlanning).toHaveBeenCalledWith('budgets');
    await m.press(t.group.more);
    await pressMenu(m, t.allActions.tiles.loans);
    expect(h.openPlanning).toHaveBeenCalledWith('loans');
    await m.press(t.group.more);
    await pressMenu(m, t.vehicles.vehicles);
    expect(h.push).toHaveBeenCalledWith('/vehicles');
    await m.unmount();
  });

  it('TabHeaderBar with a back button and only actions', async () => {
    const back = vi.fn();
    const m = await mountB(
      <TabHeaderBar
        pill={<Text>pill</Text>}
        onBack={back}
        bell={{ label: 'Bell', dot: false, onPress: vi.fn() }}
        mic={{ label: 'Mic', onPress: vi.fn() }}
        items={[]}
        actions={<Text>only-actions</Text>}
      />,
    );
    await m.press(t.common.back);
    expect(back).toHaveBeenCalled();
    expect(m.text()).toContain('only-actions');
    await m.unmount();
  });
});

function Dash() {
  const { header, overlays } = usePersonalDashboardHeader({
    subtitle: 'Sub',
    subtitleIcon: 'calendar-outline',
    actions: [{ key: 'x', icon: 'add', label: 'Extra', onPress: () => h.push('/extra') }],
  });
  return (
    <>
      {header('#000', true)}
      {overlays}
    </>
  );
}

describe('usePersonalDashboardHeader', () => {
  it('draws the header with avatar, title switch, actions and menu', async () => {
    h.upcoming = [];
    const m = await mountB(<Dash />);
    expect(m.text()).toContain('Sub');
    await m.press(t.account.faceSettings);
    expect(h.navigate).toHaveBeenCalledWith('/profile?space=personal');
    await m.press('Extra');
    expect(h.push).toHaveBeenCalledWith('/extra');
    await m.press(t.group.more);
    await pressMenu(m, t.kids.kids);
    expect(h.push).toHaveBeenCalledWith('/kids');
    const title = m.find(new RegExp(t.spaces.personal));
    if (title) {
      await m.press(new RegExp(t.spaces.personal));
    }
    await m.unmount();
  });
});
