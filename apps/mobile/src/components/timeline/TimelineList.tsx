/**
 * The timeline as a list: a header per day with the day's total, and a rail
 * down the left with a dot and a time for each bill, the way an itinerary reads.
 *
 * The rows come from `timelineRows` (lib/timeline.ts). This file only draws
 * them: the focused bill (the one the person came from) is outlined and its dot
 * rings once, and a quiet stretch of the day is a dashed piece of rail with how
 * long it was.
 */

import { forwardRef, useCallback, useEffect, useRef, type Ref } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { Pressable, View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { format, money, type CurrencyCode } from '@waves/core';
import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { AdSlot } from '@/components/AdSlot';
import { CategoryBadge } from '@/components/Category';
import type { AdItem } from '@/lib/adPlanPure';
import type { AdPlanHandle } from '@/lib/useAdPlan';
import { StakeCaptionPill, stakeColorFor } from '@/components/standard/StakePill';
import { expenseTitle } from '@/data/expenseTitle';
import { fill, plural, useStrings } from '@/i18n';
import { useReducedMotion } from '@/lib/reducedMotion';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';
import type { TimelineDay, TimelineEntry, TimelineRow } from '@/lib/timeline';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const TIME_COL = 34;
const RAIL_COL = 18;
/** Equal space either side of the rail: time | gap | rail | gap | card. */
const RAIL_GAP = 4;

/** The timeline's rows plus an ad slot the host may have placed between them. */
export type ListRow = TimelineRow | AdItem;

export interface TimelineListProps {
  rows: readonly ListRow[];
  /** Plan for the native cards among `rows`; none when absent. */
  ads?: AdPlanHandle;
  focusId: string | null;
  onOpen: (entry: TimelineEntry) => void;
  onFocusVisible?: (visible: boolean) => void;
  header?: React.ReactElement | null;
  empty?: React.ReactElement | null;
  bottomInset: number;
  /** Name the people on each bill rather than its group — a group's own tab. */
  showPeople?: boolean;
  /**
   * A Reanimated scroll handler from a host whose photo hero folds as this
   * list scrolls (a group's Timeline tab), with the room that hero takes
   * above the first row.
   */
  collapse?: CollapseProps;
}

/**
 * The host's folding hero: its scroll handler, the room it takes above the first
 * row, and where this list opens (`startOffset`), so a tab switch keeps the hero
 * as folded as it was instead of springing it open.
 */
export type CollapseProps = { onScroll: unknown; headerHeight: number; startOffset?: number };

/** FlashList that takes a Reanimated scroll handler, for a folding hero. */
const ReanimatedFlashList = Reanimated.createAnimatedComponent(FlashList) as typeof FlashList;

function assignRef<T>(ref: Ref<T> | undefined, node: T | null): void {
  if (typeof ref === 'function') ref(node);
  else if (ref) (ref as { current: T | null }).current = node;
}

export const TimelineList = forwardRef<FlashListRef<ListRow>, TimelineListProps>(
  function TimelineList(
    {
      rows,
      ads,
      focusId,
      onOpen,
      onFocusVisible,
      header,
      empty,
      bottomInset,
      showPeople = false,
      collapse,
    },
    ref,
  ) {
    const theme = useTheme();
    const List = collapse ? ReanimatedFlashList : FlashList;
    const inner = useRef<FlashListRef<ListRow> | null>(null);
    const setRef = useCallback(
      (node: FlashListRef<ListRow> | null) => {
        inner.current = node;
        assignRef(ref, node);
      },
      [ref],
    );
    const startOffset = collapse?.startOffset ?? 0;
    return (
      <List
        ref={setRef}
        onScroll={collapse?.onScroll as never}
        onLoad={() => {
          if (startOffset > 0)
            inner.current?.scrollToOffset({ offset: startOffset, animated: false });
        }}
        data={rows as ListRow[]}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        drawDistance={2500}
        extraData={`${focusId ?? ''}|${theme.scheme}|${showPeople}`}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          collapse ? (
            <>
              <View style={{ height: collapse.headerHeight }} />
              {header ?? null}
            </>
          ) : (
            (header ?? null)
          )
        }
        ListEmptyComponent={empty ?? null}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: bottomInset,
        }}
        onViewableItemsChanged={
          onFocusVisible && focusId
            ? ({ viewableItems }) =>
                onFocusVisible(
                  viewableItems.some(
                    (item) =>
                      (item.item as ListRow).kind === 'entry' &&
                      (item.item as Extract<TimelineRow, { kind: 'entry' }>).entry.id === focusId,
                  ),
                )
            : undefined
        }
        renderItem={({ item }) =>
          item.kind === 'ad' ? (
            ads ? (
              <AdSlot handle={ads} format="native" slot={item.slot} rowGap={theme.spacing.sm} />
            ) : null
          ) : item.kind === 'day' ? (
            <DayHeader day={item.day} />
          ) : item.kind === 'gap' ? (
            <GapRow hours={item.hours} />
          ) : (
            <EntryRow
              entry={item.entry}
              first={item.first}
              last={item.last}
              focused={item.entry.id === focusId}
              showPeople={showPeople}
              onOpen={onOpen}
            />
          )
        }
      />
    );
  },
);

function formatMoney(amount: bigint, currency: string, locale: string): string {
  return format(money(amount, currency as CurrencyCode), { locale });
}

/** The ink and the quieter grey the redesign draws the timeline in. */
function useInks() {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  return {
    ink: dark ? theme.color.text : SPEC_INK,
    muted: dark ? theme.color.textMuted : SPEC_MUTED,
    rail: dark ? theme.color.border : '#E3E1F0',
  };
}

function DayHeader({ day }: { day: TimelineDay }) {
  const theme = useTheme();
  const { ink, muted } = useInks();
  const { locale } = useStrings();
  const [y, m, d] = day.day.split('-').map(Number) as [number, number, number];
  const label = dateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(new Date(y, m - 1, d));
  const totals = [...day.totals.entries()]
    .map(([currency, amount]) => formatMoney(amount, currency, locale))
    .join(' · ');
  return (
    <Row
      style={{
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingTop: theme.spacing.md,
        paddingBottom: 2,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '800', color: ink }}>{label}</Text>
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, fontSize: 13, color: muted, fontVariant: ['tabular-nums'] }}
      >
        {totals}
      </Text>
    </Row>
  );
}

function GapRow({ hours }: { hours: number }) {
  const { muted, rail } = useInks();
  const { t, locale } = useStrings();
  return (
    <Row style={{ alignItems: 'center', minHeight: 20 }}>
      <View style={{ width: TIME_COL }} />
      <View
        style={{
          width: RAIL_COL,
          alignItems: 'center',
          alignSelf: 'stretch',
          marginHorizontal: RAIL_GAP,
        }}
      >
        <View
          style={{
            flex: 1,
            width: 0,
            borderLeftWidth: 1.5,
            borderStyle: 'dashed',
            borderColor: rail,
          }}
        />
      </View>
      <Text style={{ fontSize: 11, color: muted }}>
        {plural(locale, hours, t.timeline.quietFor).replace('{n}', String(hours))}
      </Text>
    </Row>
  );
}

/** "7:00" over "PM": the time and its half of the day on lines of their own,
 *  so a narrow column never breaks it mid-word. */
function timeParts(at: number, locale: string): [string, string] {
  const parts = dateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
  }).formatToParts(new Date(at));
  const period = parts.find((part) => part.type === 'dayPeriod')?.value ?? '';
  const clock = parts
    .filter((part) => part.type !== 'dayPeriod')
    .map((part) => part.value)
    .join('')
    .trim();
  return [clock, period];
}

/** The amount with its minor digits drawn lighter: ₹500 and a quiet .00. */
function SplitAmount({ text, color }: { text: string; color: string }) {
  const match = /^(.*\d)([.,]\d{1,3})$/.exec(text);
  return (
    <Text
      numberOfLines={1}
      style={{ fontSize: 14, fontWeight: '700', color, fontVariant: ['tabular-nums'] }}
    >
      {match ? match[1] : text}
      {match ? <Text style={{ fontWeight: '400', color, fontSize: 14 }}>{match[2]}</Text> : null}
    </Text>
  );
}

function EntryRow({
  entry,
  first,
  last,
  focused,
  showPeople,
  onOpen,
}: {
  entry: TimelineEntry;
  first: boolean;
  last: boolean;
  focused: boolean;
  showPeople: boolean;
  onOpen: (entry: TimelineEntry) => void;
}) {
  const theme = useTheme();
  const { ink, muted, rail } = useInks();
  const { t, locale } = useStrings();
  const stakeColor = stakeColorFor(entry.myNet, theme);
  const title = expenseTitle(entry.description, entry.category, t, entry.categoryMeta);
  const time = entry.at !== null ? timeParts(entry.at, locale) : null;
  const amount = formatMoney(entry.amount, entry.currency, locale);
  const share =
    entry.myNet > 0n
      ? fill(t.timeline.youLent, { amount: formatMoney(entry.myNet, entry.currency, locale) })
      : entry.myNet < 0n
        ? fill(t.timeline.youBorrowed, {
            amount: formatMoney(-entry.myNet, entry.currency, locale),
          })
        : null;
  // "You, Rvs Amirnath +2" on a group's own timeline, where the group's name
  // would say nothing; the group's name on the one that spans them all.
  const people = (() => {
    if (!showPeople || !entry.others) return entry.groupName;
    const names = [
      ...(entry.mine ? [t.person.you] : []),
      ...entry.others.map((name) => name ?? t.misc.someone),
    ];
    if (names.length === 0) return entry.groupName;
    const shown = names.slice(0, 2).join(', ');
    return names.length > 2 ? `${shown} +${names.length - 2}` : shown;
  })();

  return (
    <Row style={{ alignItems: 'stretch' }}>
      {/* Fixed width: every card in a day starts at the same x; text wraps or shrinks to fit. */}
      <View style={{ width: TIME_COL, paddingTop: theme.spacing.md }}>
        {time ? (
          <>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
              style={{ fontSize: 12, lineHeight: 15, color: muted }}
            >
              {time[0]}
            </Text>
            {time[1] ? (
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.7}
                style={{ fontSize: 11, lineHeight: 14, color: muted }}
              >
                {time[1]}
              </Text>
            ) : null}
          </>
        ) : (
          <Text
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
            style={{ fontSize: 11, lineHeight: 14, color: muted }}
          >
            {/* One word per line when each word is short ("Added" / "later"); long words (Tamil) wrap and shrink on their own. */}
            {t.timeline.addedLater.split(' ').every((w) => w.length <= 8)
              ? t.timeline.addedLater.replace(' ', '\n')
              : t.timeline.addedLater}
          </Text>
        )}
      </View>
      {/* The rail sits the same distance from the time and from the card. */}
      <View style={{ width: RAIL_COL, alignItems: 'center', marginHorizontal: RAIL_GAP }}>
        {/* The rail: above the dot unless this is the day's first bill, below
            it unless it is the last, so each day is one continuous line. */}
        <View
          style={{
            width: 1.5,
            height: theme.spacing.md + 2,
            backgroundColor: first ? 'transparent' : rail,
          }}
        />
        <Dot focused={focused} />
        <View style={{ width: 1.5, flex: 1, backgroundColor: last ? 'transparent' : rail }} />
      </View>
      <Pressable
        onPress={() => onOpen(entry)}
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${people}, ${amount}${share ? `, ${share}` : ''}`}
        accessibilityHint={t.timeline.openExpense}
        style={({ pressed }) => ({
          flex: 1,
          minWidth: 0,
          marginVertical: 3,
          paddingVertical: theme.spacing.sm,
          paddingStart: theme.spacing.sm + 2,
          paddingEnd: theme.spacing.sm + 2,
          borderRadius: 12,
          backgroundColor: focused ? theme.color.brandSoft : theme.color.surface,
          borderWidth: focused ? 1.5 : 0,
          borderColor: theme.color.brand,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Row style={{ gap: theme.spacing.sm + 2, alignItems: 'center' }}>
          <CategoryBadge
            category={entry.category}
            meta={entry.categoryMeta}
            description={entry.description}
            size={34}
          />
          <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
            <Row style={{ alignItems: 'baseline', gap: theme.spacing.sm }}>
              <Text
                numberOfLines={2}
                style={{ flex: 1, fontSize: 14, fontWeight: '700', color: ink }}
              >
                {title}
              </Text>
              <SplitAmount text={amount} color={ink} />
            </Row>
            <Row style={{ alignItems: 'baseline', gap: theme.spacing.sm }}>
              <Text numberOfLines={2} style={{ flex: 1, fontSize: 12, color: muted }}>
                {people}
              </Text>
              {entry.myNet !== 0n ? (
                <Row style={{ gap: 6, alignItems: 'center', flexShrink: 0 }}>
                  <Text
                    numberOfLines={1}
                    style={{ fontSize: 13, fontWeight: '700', color: stakeColor }}
                  >
                    {formatMoney(
                      entry.myNet < 0n ? -entry.myNet : entry.myNet,
                      entry.currency,
                      locale,
                    )}
                  </Text>
                  <StakeCaptionPill stake={entry.myNet} strings={t.expense} />
                </Row>
              ) : null}
            </Row>
            {entry.place ? (
              <Row style={{ gap: 3, alignItems: 'center' }}>
                <Ionicons name="location-outline" size={iconSize.xs} color={muted} />
                <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 11, color: muted }}>
                  {entry.place.name?.trim() ||
                    `${entry.place.lat.toFixed(3)}, ${entry.place.lng.toFixed(3)}`}
                </Text>
              </Row>
            ) : null}
          </View>
          <Ionicons name={directionalIcon('chevron-forward')} size={14} color={muted} />
        </Row>
      </Pressable>
    </Row>
  );
}

/** The rail's dot: a hollow violet ring. The focused bill's is filled and rings
 *  once when it comes into view. */
function Dot({ focused }: { focused: boolean }) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const ring = useSharedValue(0);
  useEffect(() => {
    if (!focused || reduce) return;
    ring.value = withSequence(withTiming(1, { duration: 600 }), withTiming(0, { duration: 0 }));
  }, [focused, reduce, ring]);
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 1 - ring.value,
    transform: [{ scale: 1 + ring.value * 1.6 }],
  }));
  const brand = theme.scheme === 'dark' ? theme.color.brand : SPEC_ACCENT;
  const size = 11;
  return (
    <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
      <Reanimated.View
        style={[
          {
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: brand,
          },
          ringStyle,
        ]}
      />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: focused ? brand : theme.color.bg,
          borderWidth: 2,
          borderColor: brand,
        }}
      />
    </View>
  );
}
