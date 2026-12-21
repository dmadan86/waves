// @vitest-environment happy-dom
import { forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { TimelineMap, type TimelineMapView } from '@/components/timeline/TimelineMap';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import type { TimelineDay, TimelineEntry } from '@/lib/timeline';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;

const map = vi.hoisted(() => ({
  native: true,
  animateCamera: vi.fn(),
  animateToRegion: vi.fn(),
  fitToCoordinates: vi.fn(),
  onRegion: null as null | ((r: unknown) => void),
}));

vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('@/components/Category', () => ({ CategoryBadge: () => null }));
vi.mock('react-native-maps', async () => {
  const { createElement } = await import('react');
  const MapView = forwardRef(function FakeMapView(
    p: { children?: ReactNode; onRegionChangeComplete?: (r: unknown) => void },
    ref,
  ) {
    useImperativeHandle(ref, () => ({
      animateCamera: map.animateCamera,
      animateToRegion: map.animateToRegion,
      fitToCoordinates: map.fitToCoordinates,
    }));
    map.onRegion = p.onRegionChangeComplete ?? null;
    return createElement('div', { 'data-testid': 'mapview' }, p.children);
  });
  return {
    __esModule: true,
    default: MapView,
    Marker: (p: { children?: ReactNode; onPress?: () => void }) =>
      createElement('button', { 'data-testid': 'marker', onClick: p.onPress }, p.children),
    Polyline: () => createElement('div', { 'data-testid': 'polyline' }),
  };
});
vi.mock('@/lib/timelineMap', async () => {
  const real = await import('@/components/timeline/TimelineMapSurface');
  return {
    get TimelineMapNative() {
      return map.native ? real.TimelineMapSurface : null;
    },
  };
});

const entry = (id: string, day: string, place: TimelineEntry['place'], amount = 1000n) =>
  ({
    id,
    groupId: 'g',
    groupName: 'Goa',
    description: `Bill ${id}`,
    category: 'food',
    categoryMeta: null,
    amount,
    currency: 'INR',
    day,
    at: place ? Date.UTC(2024, 3, 3, 10) : null,
    place,
    mine: true,
    myNet: 0n,
    pending: false,
  }) as TimelineEntry;

const dayOf = (day: string, entries: TimelineEntry[]): TimelineDay => ({
  day,
  entries,
  totals: new Map([['INR', entries.reduce((s, e) => s + e.amount, 0n)]]),
});

const days = [
  dayOf('2024-04-03', [
    entry('a', '2024-04-03', { lat: 15.5, lng: 73.8, name: 'Cafe' }),
    entry('b', '2024-04-03', { lat: 15.6, lng: 73.9 }),
    entry('c', '2024-04-03', null),
  ]),
  dayOf('2024-04-04', [entry('d', '2024-04-04', { lat: 15.7, lng: 74.0, name: 'Beach' })]),
];

const marker = () => Array.from(document.querySelectorAll<HTMLElement>('[data-testid="marker"]'));

describe('TimelineMap', () => {
  it('says when no native map is available', async () => {
    map.native = false;
    const d = await mount(
      <TimelineMap days={days} focusId={null} onOpen={() => {}} bottomInset={0} />,
    );
    expect(d.has(t.timeline.mapUnavailable)).toBe(true);
    map.native = true;
  });

  it('no pinned bills: empty state that opens the unplaced list', async () => {
    const onOpen = vi.fn();
    const d = await mount(
      <TimelineMap
        days={[dayOf('2024-04-03', [entry('c', '2024-04-03', null)])]}
        focusId={null}
        onOpen={onOpen}
        bottomInset={0}
      />,
    );
    expect(d.has(t.timeline.noPins)).toBe(true);
    await d.tap(/^1 /);
    await d.tap(/Bill c/, -1);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }));
  });

  it('pins, days, cards, clusters, full screen and replay', async () => {
    const onOpen = vi.fn();
    const onViewChange = vi.fn<(v: TimelineMapView) => void>();
    const onToggle = vi.fn();
    const d = await mount(
      <TimelineMap
        days={days}
        focusId="c"
        onOpen={onOpen}
        bottomInset={10}
        onToggleFullScreen={onToggle}
        onViewChange={onViewChange}
      />,
    );
    expect(d.has(t.timeline.focusNoPlace)).toBe(true);
    expect(onViewChange).toHaveBeenCalled();
    expect(marker().length).toBeGreaterThan(0);
    expect(document.querySelector('[data-testid="polyline"]')).not.toBeNull();

    await d.tap(t.timeline.fullScreen);
    expect(onToggle).toHaveBeenCalled();

    // A card that is not selected selects it; the selected one opens.
    await d.tap(/^Bill b,/);
    await d.tap(/^Bill b,/);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }));

    // A single pin selects; zoom out so the two pins cluster, then press the bubble.
    marker()[0]!.click();
    await d.tap(/^Bill a,/);
    const { act } = await import('react');
    await act(async () =>
      map.onRegion?.({ latitude: 15.5, longitude: 73.8, latitudeDelta: 40, longitudeDelta: 40 }),
    );
    const bubble = marker().find((m) => /·/.test(m.textContent ?? ''));
    expect(bubble).toBeTruthy();
    await act(async () => bubble!.click());
    expect(map.animateToRegion).toHaveBeenCalled();

    // Replay walks the day's two stops and ends on the total.
    await d.tap(t.timeline.replay);
    expect(d.has('so far')).toBe(true);
    expect(map.animateCamera).toHaveBeenCalled();
    await d.tap(t.timeline.stop);
    await d.tap(t.timeline.replay);
    await new Promise((r) => setTimeout(r, 1600));
    expect(d.has(t.timeline.dayTotal)).toBe(true);

    // Pick the other day.
    const dayBtn = Array.from(document.querySelectorAll<HTMLElement>('[role="button"]')).find(
      (b) => /4 Apr/.test(b.textContent ?? '') && !/Bill/.test(b.textContent ?? ''),
    );
    await act(async () => dayBtn?.click());
    await d.tap(/^Bill d,/);
    expect(map.fitToCoordinates).toHaveBeenCalled();

    // The unplaced chip opens the sheet, and its row opens the bill.
    expect(d.has(t.timeline.noPlaceTitle)).toBe(false);
    await d.tap(t.timeline.noPlaceCount.one!.replace('{n}', '1'));
    expect(d.has(t.timeline.noPlaceTitle)).toBe(true);
    onOpen.mockClear();
    await d.tap(/^Bill c/, -1);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }));
  }, 20_000);

  it('restores a saved view and focuses a placed bill', async () => {
    const d = await mount(
      <TimelineMap
        days={days}
        focusId="d"
        onOpen={() => {}}
        bottomInset={0}
        fullScreen
        onToggleFullScreen={() => {}}
        view={{
          dayKey: '2024-04-04',
          selectedId: 'd',
          region: { latitude: 1, longitude: 2, latitudeDelta: 0.001, longitudeDelta: 0.001 },
        }}
      />,
    );
    expect(d.has(t.timeline.exitFullScreen) || d.labels().includes(t.timeline.exitFullScreen)).toBe(
      true,
    );
    const { act } = await import('react');
    await act(async () => marker()[0]?.click());
    await d.unmount();
    const e = await mount(
      <TimelineMap days={days} focusId="d" onOpen={() => {}} bottomInset={0} />,
    );
    expect(e.has('Beach')).toBe(true);
  });
});
