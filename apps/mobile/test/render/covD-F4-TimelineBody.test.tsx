// @vitest-environment happy-dom
import { forwardRef, useImperativeHandle } from 'react';
import { Pressable, Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TimelineBody } from '@/components/timeline/TimelineBody';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { localDay, type TimelineEntry } from '@/lib/timeline';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;

const env = vi.hoisted(() => ({
  data: [] as unknown[],
  push: vi.fn(),
  choose: vi.fn(async () => 'g2' as string | null),
  scrollToIndex: vi.fn(),
}));

vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/navigation', () => ({ router: { push: env.push } }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ choose: env.choose }) }));
vi.mock('@/lib/useAdPlan', () => ({ useAdPlan: () => ({ plan: { slots: [] }, minGap: 3 }) }));
vi.mock('@/data/hooks', () => ({
  useMyTimeline: () => ({ data: env.data }),
  useGroups: () => ({
    data: [
      { id: 'g1', name: 'Goa' },
      { id: 'g2', name: 'Home' },
    ],
  }),
  useGroupLabeller: () => (g: { name: string }) => g.name,
}));
vi.mock('@/components/timeline/TimelineList', () => ({
  TimelineList: forwardRef(function FakeTimelineList(
    p: {
      rows: { kind: string; entry?: TimelineEntry }[];
      onOpen: (e: TimelineEntry) => void;
      onFocusVisible?: (v: boolean) => void;
      empty?: React.ReactNode;
    },
    ref,
  ) {
    useImperativeHandle(ref, () => ({ scrollToIndex: env.scrollToIndex }));
    const entries = p.rows.filter((r) => r.kind === 'entry');
    return (
      <>
        {entries.length === 0 ? p.empty : null}
        {entries.map((r) => (
          <Pressable
            key={r.entry!.id}
            accessibilityRole="button"
            onPress={() => p.onOpen(r.entry!)}
          >
            <Text>{`ROW ${r.entry!.id}`}</Text>
          </Pressable>
        ))}
        <Pressable accessibilityRole="button" onPress={() => p.onFocusVisible?.(false)}>
          <Text>HIDE-FOCUS</Text>
        </Pressable>
      </>
    );
  }),
}));
vi.mock('@/components/timeline/TimelineMap', () => ({
  TimelineMap: (p: {
    fullScreen?: boolean;
    days: unknown[];
    onOpen: (e: TimelineEntry) => void;
    onToggleFullScreen?: () => void;
    onViewChange?: (v: unknown) => void;
  }) => (
    <>
      <Text>{p.fullScreen ? 'MAP-FULL' : `MAP ${p.days.length}`}</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => {
          p.onViewChange?.({ dayKey: null, selectedId: null, region: {} });
          p.onToggleFullScreen?.();
        }}
      >
        <Text>{p.fullScreen ? 'SHRINK' : 'GROW'}</Text>
      </Pressable>
      {p.fullScreen ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => p.onOpen({ id: 'a', groupId: 'g1' } as TimelineEntry)}
        >
          <Text>OPEN-FROM-FULL</Text>
        </Pressable>
      ) : null}
    </>
  ),
}));

const today = localDay(Date.now());
const entry = (id: string, groupId: string, place: unknown = null) => ({
  id,
  groupId,
  groupName: groupId,
  description: id,
  category: null,
  categoryMeta: null,
  amount: 100n,
  currency: 'INR',
  day: today,
  at: Date.now(),
  place,
  mine: true,
  myNet: 0n,
  pending: false,
});

beforeEach(() => {
  env.data = [entry('a', 'g1', { lat: 1, lng: 2 }), entry('b', 'g2')];
  env.push.mockClear();
});

describe('TimelineBody', () => {
  it('lists bills, opens one, filters by group and returns to the focus', async () => {
    const d = await mount(<TimelineBody focusId="a" />);
    expect(d.has('ROW a')).toBe(true);
    await d.tap('ROW b');
    expect(env.push).toHaveBeenCalledWith('/group/g2/expense/b');
    await new Promise((r) => setTimeout(r, 80));
    await d.tap('HIDE-FOCUS');
    await d.tap(t.timeline.backToFocus);
    expect(env.scrollToIndex).toHaveBeenCalled();
    await d.tap(t.timeline.allGroups);
    expect(d.has('ROW a')).toBe(false);
    expect(d.has('Home')).toBe(true);
    env.choose.mockResolvedValueOnce('*');
    await d.tap('Home');
    expect(d.has('ROW a')).toBe(true);
  });

  it('group filter with nothing in it offers all groups', async () => {
    env.data = [entry('a', 'g1')];
    const d = await mount(<TimelineBody />);
    await d.tap(t.timeline.allGroups);
    expect(d.has(t.timeline.empty)).toBe(true);
    await d.tap(t.timeline.allGroups, -1);
    expect(d.has('ROW a')).toBe(true);
  });

  it('map view, full screen and back', async () => {
    const d = await mount(<TimelineBody initialView="map" focusId="a" />);
    expect(d.has('MAP 1')).toBe(true);
    await d.tap('GROW');
    expect(d.has('MAP-FULL')).toBe(true);
    await d.tap('OPEN-FROM-FULL');
    expect(env.push).toHaveBeenCalledWith('/group/g1/expense/a');
    await d.tap(t.timeline.viewTimeline);
    expect(d.has('ROW a')).toBe(true);
  });

  it('locked group with an empty map', async () => {
    env.data = [];
    const d = await mount(<TimelineBody fixedView="map" lockedGroupId="g1" />);
    expect(d.has(t.timeline.noPins)).toBe(true);
    expect(d.has(t.timeline.allGroups)).toBe(false);
  });
});
