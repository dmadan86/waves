// @vitest-environment happy-dom
import { createRef } from 'react';
import { Text } from 'react-native';
import { describe, expect, it, vi } from 'vitest';

import { CollapsingHeader, useCollapsingScroll } from '@/components/standard/CollapsingHero';
import { TimelineList, type ListRow } from '@/components/timeline/TimelineList';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import type { TimelineEntry } from '@/lib/timeline';

import { mount } from './covD-F4-util';

const t = STRINGS_BY_LANGUAGE.en;

vi.mock('@/components/Category', () => ({ CategoryBadge: () => null }));
vi.mock('@/components/AdSlot', () => ({ AdSlot: () => <Text>AD</Text> }));
vi.mock('@/lib/useHomeHero', () => ({ useHomeHero: () => 'day' }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));

const entry = (id: string, over: Partial<TimelineEntry> = {}): TimelineEntry =>
  ({
    id,
    groupId: 'g',
    groupName: 'Goa',
    description: `Bill ${id}`,
    category: 'food',
    categoryMeta: null,
    amount: 12345n,
    currency: 'INR',
    day: '2024-04-03',
    at: Date.UTC(2024, 3, 3, 15, 30),
    place: null,
    mine: true,
    myNet: 0n,
    pending: false,
    ...over,
  }) as TimelineEntry;

const rows: ListRow[] = [
  {
    kind: 'day',
    key: 'd1',
    day: {
      day: '2024-04-03',
      entries: [],
      totals: new Map([
        ['INR', 12345n],
        ['USD', 500n],
      ]),
    },
  },
  {
    kind: 'entry',
    key: 'e1',
    entry: entry('a', { myNet: 500n, place: { lat: 1, lng: 2 } }),
    first: true,
    last: false,
  },
  { kind: 'gap', key: 'g1', hours: 3 },
  {
    kind: 'entry',
    key: 'e2',
    entry: entry('b', {
      myNet: -700n,
      at: null,
      others: ['Ravi', null, 'Kim'],
      place: { lat: 1, lng: 2, name: 'Cafe' },
    }),
    first: false,
    last: true,
  },
  {
    kind: 'entry',
    key: 'e3',
    entry: entry('c', { mine: false, others: [] }),
    first: true,
    last: true,
  },
  { kind: 'ad', key: 'ad1', slot: 1 },
];

describe('TimelineList', () => {
  it('draws days, gaps, rows, people and ads; opens a row', async () => {
    const onOpen = vi.fn();
    const ref = createRef<never>();
    const d = await mount(
      <TimelineList
        ref={ref}
        rows={rows}
        ads={{} as never}
        focusId="a"
        onOpen={onOpen}
        onFocusVisible={() => {}}
        header={<Text>HEAD</Text>}
        bottomInset={10}
        showPeople
      />,
    );
    expect(d.has('HEAD')).toBe(true);
    expect(d.has('AD')).toBe(true);
    expect(d.has('Cafe')).toBe(true);
    expect(d.has('1.000, 2.000')).toBe(true);
    expect(d.has(`${t.person.you}, Ravi +2`)).toBe(true);
    expect(d.has('Goa')).toBe(true);
    await d.tap(/^Bill a,/);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
    expect(d.labels().some((l) => l.includes(t.timeline.youLent.split('{')[0]!.trim()))).toBe(true);
  });

  it('collapse mode with a function ref and no ads, empty list', async () => {
    let node: unknown = 'unset';
    const d = await mount(
      <TimelineList
        ref={(n) => {
          node = n;
        }}
        rows={[{ kind: 'ad', key: 'ad', slot: 0 }]}
        focusId={null}
        onOpen={() => {}}
        empty={<Text>EMPTY</Text>}
        bottomInset={0}
        collapse={{ onScroll: undefined, headerHeight: 80, startOffset: 40 }}
      />,
    );
    expect(node).not.toBe('unset');
    expect(d.has('AD')).toBe(false);
  });
});

function Hero({ locked }: { locked?: boolean }) {
  const { scrollY, range } = useCollapsingScroll(() => {});
  return (
    <CollapsingHeader
      scrollY={scrollY}
      range={range}
      slim={<Text>SLIM</Text>}
      hero={<Text>HERO</Text>}
      sticky={<Text>STICKY</Text>}
      locked={locked}
      background={locked ? ({ width }) => <Text>{`BG${width > 0 ? '+' : '0'}`}</Text> : undefined}
    >
      {(h) => <Text>{`BODY ${h}`}</Text>}
    </CollapsingHeader>
  );
}

describe('CollapsingHero', () => {
  it('renders hero, slim bar, sticky row and body', async () => {
    const d = await mount(<Hero />);
    expect(d.has('HERO')).toBe(true);
    expect(d.has('SLIM')).toBe(true);
    expect(d.has('STICKY')).toBe(true);
    expect(d.has('BODY 0')).toBe(true);
    const e = await mount(<Hero locked />);
    expect(e.has('BG')).toBe(true);
  });
});
