// @vitest-environment happy-dom
import { Share, Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings } from '@/i18n';
import { CalmHeader, CalmIconButton } from '@/components/calm/CalmHeader';
import { useRentActions } from '@/components/calm/useRentActions';
import { CalmButton, NeedRow, NeedsYouCard } from '@/components/calm/NeedsYouCard';
import { ComingUpList } from '@/components/calm/ComingUpList';

import { flush, mount } from './covD-mount';

const st = vi.hoisted(() => ({
  push: vi.fn(),
  record: vi.fn(async () => undefined),
  haptic: vi.fn(),
  bar: vi.fn(),
}));

vi.mock('@/lib/navigation', () => ({ router: { push: (p: unknown) => st.push(p) } }));
vi.mock('@/data/personalWealth', () => ({
  useWealthWrites: () => ({ recordRent: (...a: unknown[]) => st.record(...(a as [])) }),
}));
vi.mock('@/lib/assistantHaptics', () => ({ hapticSuccess: () => st.haptic() }));
vi.mock('@/components/ScreenHero', () => ({ useHeroStatusBar: (s: string) => st.bar(s) }));

const t = activeStrings();

beforeEach(() => {
  for (const f of [st.push, st.record, st.haptic, st.bar]) f.mockClear();
});

describe('calm pieces', () => {
  it('CalmHeader with back and icon button with dot', async () => {
    const onBack = vi.fn();
    const onPress = vi.fn();
    const m = await mount(
      <CalmHeader dateLine="Thu 17 Dec" title="Today" onBack={onBack} topInset={false}>
        <CalmIconButton icon="add" label="Add" onPress={onPress} dot />
      </CalmHeader>,
    );
    expect(m.text()).toContain('Today');
    expect(st.bar).toHaveBeenCalledWith('dark');
    await m.press(t.common.back);
    expect(onBack).toHaveBeenCalled();
    await m.press('Add');
    expect(onPress).toHaveBeenCalled();
    await m.unmount();
    const n = await mount(<CalmHeader dateLine="d" title="T" />);
    expect(n.byLabel(t.common.back)).toBeNull();
    await n.unmount();
  });

  it('useRentActions: records rent and shares a reminder', async () => {
    const share = vi.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' } as never);
    let api: ReturnType<typeof useRentActions> | null = null;
    function Probe() {
      api = useRentActions('g1', '2026-12-17');
      return <Text>ok</Text>;
    }
    const m = await mount(<Probe />);
    const item = {
      rule: { id: 'r' },
      propertyId: 'p',
      amount: 900n,
      unit: 'Flat 2',
      full: true,
      tenant: 'Sam',
      dueDate: '2026-12-01',
    } as never;
    api!.markReceived(item);
    await flush(1);
    expect(st.record).toHaveBeenCalledWith({ id: 'r' }, 'p', 900n, '2026-12-17', 'Flat 2', true);
    expect(st.haptic).toHaveBeenCalled();
    api!.remind(item, '$9');
    expect(share).toHaveBeenCalledWith({ message: expect.stringContaining('Sam') });
    share.mockRestore();
    await m.unmount();
  });

  it('NeedRow with one inline action and with two below; CalmButton tones', async () => {
    const a = vi.fn();
    const b = vi.fn();
    const m = await mount(
      <>
        <NeedRow
          icon="cash-outline"
          title="One"
          subtitle="sub"
          actions={[{ label: 'Go', onPress: a }]}
        />
        <NeedRow
          icon="cash-outline"
          iconTone="positive"
          title="Two"
          subtitle="late"
          subtitleTone="negative"
          leading={<Text>LD</Text>}
          actions={[
            { label: 'No', onPress: b, icon: 'close' },
            {
              label: 'Yes',
              onPress: b,
              primary: true,
              tone: 'positive',
              accessibilityLabel: 'Yes!',
            },
          ]}
        />
        <CalmButton label="Out" tone="outline" grow onPress={a} />
        <NeedsYouCard title="Needs you · 3 things" more={{ label: 'Show more', onPress: a }}>
          <Text>kid</Text>
        </NeedsYouCard>
        <NeedsYouCard title="Plain">
          <Text>kid2</Text>
        </NeedsYouCard>
      </>,
    );
    await m.press('Go');
    expect(a).toHaveBeenCalled();
    await m.press('Yes!');
    await m.press('No');
    expect(b).toHaveBeenCalledTimes(2);
    expect(m.text()).toContain('LD');
    expect(m.text()).toContain('3 things');
    await m.press('Show more');
    await m.unmount();
  });

  it('ComingUpList', async () => {
    const onSeeAll = vi.fn();
    const onPress = vi.fn();
    const m = await mount(
      <>
        <ComingUpList
          onSeeAll={onSeeAll}
          rows={[
            { key: 'a', title: 'Rent', subtitle: 's', caption: 'Mon', income: false, onPress },
            { key: 'b', title: 'Pay', subtitle: 's', caption: 'Tue', income: true, onPress },
          ]}
        />
      </>,
    );
    await m.press(t.calendar.seeAll);
    expect(onSeeAll).toHaveBeenCalled();
    await m.press(/^Rent/);
    expect(onPress).toHaveBeenCalled();
    await m.unmount();
    const e = await mount(<ComingUpList onSeeAll={onSeeAll} rows={[]} />);
    expect(e.text()).toBe('');
    await e.unmount();
  });
});
