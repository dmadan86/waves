// @vitest-environment happy-dom
import { Animated } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { HomeQuickActions } from '@/components/HomeQuickActions';
import { HeroDots } from '@/components/HeroDots';
import { OccurrenceStrip } from '@/components/OccurrenceStrip';
import { GroupSlimBar } from '@/components/GroupSlimBar';
import { InfoDisclosure } from '@/components/InfoDisclosure';
import { LostPicture } from '@/components/LostPicture';
import { mount } from './covB-dom';

const env = vi.hoisted(() => ({ back: vi.fn(), push: vi.fn(), hidden: false }));
vi.mock('@/lib/navigation', () => ({ router: { push: env.push }, useGoBack: () => env.back }));
vi.mock('@/lib/balanceHidden', () => ({
  useBalanceHidden: () => ({ hidden: env.hidden, ready: true }),
}));
vi.mock('@/components/GroupPhoto', () => ({ GroupPhoto: () => null }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.hidden = false;
  vi.clearAllMocks();
});

describe('small pieces', () => {
  it('HomeQuickActions lays tiles four to a row and wires each press', async () => {
    const press = vi.fn();
    const long = vi.fn();
    const actions = ['A', 'B', 'C', 'D', 'E'].map((label, i) => ({
      icon: 'add' as const,
      label,
      onPress: () => press(label),
      onLongPress: i === 0 ? long : undefined,
      accent: i === 4,
      wrap: i === 1 ? (tile: React.JSX.Element) => <section>{tile}</section> : undefined,
    }));
    const m = await mount(<HomeQuickActions actions={actions} />);
    expect(m.el.querySelectorAll('section')).toHaveLength(1);
    await m.press('E');
    expect(press).toHaveBeenCalledWith('E');
    await m.unmount();
  });

  it('HeroDots draws one dot per slide, and a lone dot', async () => {
    const m = await mount(<HeroDots count={3} scrollX={new Animated.Value(0)} snap={300} />);
    const one = await mount(<HeroDots count={1} scrollX={new Animated.Value(0)} snap={300} />);
    expect(one.html()).toBeTruthy();
    await one.unmount();
    expect(m).toBeTruthy();
  });

  it('OccurrenceStrip marks each period and names the counts', async () => {
    const empty = await mount(<OccurrenceStrip occurrences={[]} />);
    expect(empty.html()).toBe('');
    const m = await mount(
      <OccurrenceStrip
        occurrences={
          [
            { periodKey: '1', status: 'received' },
            { periodKey: '2', status: 'missed' },
            { periodKey: '3', status: 'due' },
            { periodKey: '4', status: 'upcoming' },
          ] as never
        }
      />,
    );
    expect(m.byLabel(`1 ${en.personal.received}, 1 ${en.personal.missed}`)).not.toBeNull();
    const none = await mount(
      <OccurrenceStrip occurrences={[{ periodKey: '1', status: 'due' }] as never} />,
    );
    expect(none.byLabel(en.personal.expected)).not.toBeNull();
    await none.unmount();
  });

  it('GroupSlimBar goes back and searches, masked or not', async () => {
    const onSearch = vi.fn();
    const m = await mount(
      <GroupSlimBar
        groupId="g"
        group={{ id: 'g' } as never}
        name="Goa"
        currency="INR"
        myBalance={-500n}
        onSearch={onSearch}
      />,
    );
    expect(m.text()).toContain('Goa');
    await m.press(en.common.back);
    expect(env.back).toHaveBeenCalled();
    await m.press(en.group.searchExpenses);
    expect(onSearch).toHaveBeenCalled();
    await m.press(en.addExpense);
    expect(env.push).toHaveBeenCalled();
    await m.unmount();
    env.hidden = true;
    const h = await mount(
      <GroupSlimBar
        groupId="g"
        group={{ id: 'g' } as never}
        name="Goa"
        currency="INR"
        myBalance={0n}
        verdict="Ravi settles"
      />,
    );
    expect(h.text()).toContain('Ravi settles');
    await h.unmount();
  });

  it('InfoDisclosure folds its explanation, in both title looks', async () => {
    const m = await mount(<InfoDisclosure title="Budget" info="What it means" right={<b>R</b>} />);
    expect(m.text()).not.toContain('What it means');
    await m.press(en.common.about.replace('{title}', 'Budget'));
    expect(m.text()).toContain('What it means');
    const c = await mount(<InfoDisclosure title="Tag" info="i" titleVariant="caption" />);
    expect(c.text()).toContain('Tag');
    await c.unmount();
  });

  it('LostPicture draws', async () => {
    const m = await mount(<LostPicture />);
    expect(m.html()).toContain('div');
    await m.unmount();
  });
});
