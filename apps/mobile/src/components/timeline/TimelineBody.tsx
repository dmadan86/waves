/**
 * The timeline itself — the list and map views, their filters, and opening on
 * a focused bill — without a screen around it.
 *
 * Two homes: the Timeline screen (every group, reached from an expense) and a
 * group's own Timeline tab, which passes `lockedGroupId` so the list is that
 * group's and the group filter is not offered. Everything else is the same
 * component, so the two cannot drift.
 */

import { placeSlots } from '@/lib/adPlanPure';
import { useAdPlan } from '@/lib/useAdPlan';
import type { ListRow } from './TimelineList';
import { useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import type { FlashListRef } from '@shopify/flash-list';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  EmptyState,
  iconSize,
  MODAL_ORIENTATIONS,
  SegmentedTabs,
  Text,
  useTheme,
} from '@waves/ui';

import { TimelineList } from '@/components/timeline/TimelineList';
import { TimelineMap, type TimelineMapView } from '@/components/timeline/TimelineMap';
import { useGroupLabeller, useGroups, useMyTimeline } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { router } from '@/lib/navigation';
import {
  filterTimeline,
  localDay,
  timelineDays,
  timelineRows,
  type TimelineEntry,
  type TimelineFilter,
} from '@/lib/timeline';

export type TimelineView = 'timeline' | 'map';
type View_ = TimelineView;

/** Where a bill sits among the rows (ads included), for scrolling to it. -1 when absent. */
const indexOfBill = (rows: readonly ListRow[], id: string) =>
  rows.findIndex((row) => row.kind === 'entry' && row.entry.id === id);

export function TimelineBody({
  focusId = null,
  initialView = 'timeline',
  fixedView,
  lockedGroupId = null,
  collapse,
}: {
  /** The bill to open on, scrolled into view and marked. */
  focusId?: string | null;
  initialView?: TimelineView;
  /**
   * Show only this view, with no list/map switch of its own — for a host that
   * gives each view its own tab (a group has Timeline and Map side by side).
   */
  fixedView?: TimelineView;
  /** Show only this group, with no group filter — a group's own tab. */
  lockedGroupId?: string | null;
  /** The host's folding hero: the list drives it and leaves it room (a group's Timeline tab). */
  collapse?: { onScroll: unknown; headerHeight: number };
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const { choose } = useDialog();
  const clearance = useBottomClearance();

  const insets = useSafeAreaInsets();
  const [chosenView, setView] = useState<View_>(initialView);
  // The map over the whole screen: the group's hero, tabs and the tab bar all
  // hidden, which on a small phone is most of the map back.
  const [mapFull, setMapFull] = useState(false);
  // One live map at a time: the inline one unmounts while the full-screen one
  // is up, and each starts where the other left off (day, pin, camera).
  const mapView = useRef<TimelineMapView | null>(null);
  const keepMapView = (next: TimelineMapView) => {
    mapView.current = next;
  };
  // Where the map was looking at the moment of the switch, handed to the one
  // that mounts next. A snapshot in state, so render never reads the ref.
  const [handoff, setHandoff] = useState<TimelineMapView | null>(null);
  const toggleMapFull = (next: boolean) => {
    setHandoff(mapView.current);
    setMapFull(next);
  };
  const view = fixedView ?? chosenView;
  const [filter, setFilter] = useState<TimelineFilter>({
    range: 'all',
    groupId: lockedGroupId,
    onlyMine: false,
  });

  const timeline = useMyTimeline();
  const groups = useGroups();
  const labelOf = useGroupLabeller();
  // Read once per visit: a screen left open past midnight keeps its day.
  const [today] = useState(() => localDay(Date.now()));

  const entries = useMemo(
    () => filterTimeline(timeline.data, filter, today),
    [timeline.data, filter, today],
  );
  const days = useMemo(() => timelineDays(entries), [entries]);
  const baseRows = useMemo(() => timelineRows(days), [days]);
  // Native ads only on the full Timeline screen in list mode, never beside the outlined
  // bill, never in a group's own tab (the group feed has its own) or on the map.
  const adHandle = useAdPlan('timeline_list', {
    rowCount: baseRows.filter((row) => row.kind === 'entry').length,
    surfaceState: { mapMode: view !== 'timeline' || lockedGroupId !== null },
  });
  const adSlotsKey = adHandle.plan.slots.join(',');
  const rows = useMemo<ListRow[]>(() => {
    const blocked = new Set<number>();
    let n = 0;
    baseRows.forEach((row, i) => {
      if (row.kind !== 'entry') return;
      n++;
      const near = [baseRows[i - 1], row, baseRows[i + 1]];
      if (focusId && near.some((r) => r?.kind === 'entry' && r.entry.id === focusId))
        blocked.add(n);
    });
    return placeSlots(
      baseRows,
      adHandle.plan.slots,
      blocked,
      { row: 'entry', header: 'day' },
      adHandle.minGap,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adHandle.plan.slots is the only part of the plan used
  }, [baseRows, focusId, adSlotsKey]);

  // Opening on the bill the person came from: scroll it a third of the way
  // down, once, as soon as there are rows to scroll.
  const listRef = useRef<FlashListRef<ListRow>>(null);
  const scrolledTo = useRef(false);
  const [focusVisible, setFocusVisible] = useState(true);
  const scrollToFocus = (animated: boolean) => {
    if (!focusId) return;
    const index = indexOfBill(rows, focusId);
    if (index < 0) return;
    listRef.current?.scrollToIndex({ index, viewPosition: 0.3, animated });
  };
  useEffect(() => {
    if (scrolledTo.current || view !== 'timeline' || rows.length === 0) return;
    // Not done until the focused bill is actually in the rows: the mirror can
    // land a beat after the first rows do, and a scroll to a missing row is lost.
    if (focusId && indexOfBill(rows, focusId) < 0) return;
    scrolledTo.current = true;
    const handle = setTimeout(() => scrollToFocus(false), 60);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, view]);

  const open = (entry: TimelineEntry) => router.push(`/group/${entry.groupId}/expense/${entry.id}`);

  const pickGroup = async () => {
    const picked = await choose({
      title: t.timeline.groupTitle,
      options: [
        { id: '*', label: t.timeline.allGroups },
        ...groups.data.map((group) => ({ id: group.id, label: labelOf(group) })),
      ],
    });
    if (picked) setFilter((f) => ({ ...f, groupId: picked === '*' ? null : picked }));
  };

  const chosenGroup = filter.groupId ? groups.data.find((g) => g.id === filter.groupId) : null;
  // Always all time and everybody's: the timeline is the whole story, and a
  // date range or "only mine" on top of it was two more things to undo before
  // the map made sense. The one cut left is the group, on the screen that spans
  // them all. A group's own timeline is that group's by being that group's, not
  // by a choice anybody made — so it never counts as filtered.
  const filtered = filter.groupId !== null && !lockedGroupId;

  // The map says it is about places; only the timeline says "expenses show up day by day".
  const onMap = view === 'map';
  const empty = (
    <View style={{ paddingTop: theme.spacing.xxxl }}>
      <EmptyState
        icon={
          <Ionicons
            name={onMap ? 'map-outline' : 'time-outline'}
            size={iconSize.huge}
            color={theme.color.brand}
          />
        }
        title={onMap ? t.timeline.noPins : t.timeline.empty}
        body={filtered ? undefined : onMap ? t.timeline.noPinsBody : t.timeline.emptyBody}
        action={
          filtered ? (
            <Button
              label={t.timeline.allGroups}
              variant="secondary"
              onPress={() => setFilter((f) => ({ ...f, groupId: null }))}
            />
          ) : undefined
        }
      />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      {fixedView ? null : (
        <View style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.md }}>
          <SegmentedTabs<View_>
            value={view}
            onChange={setView}
            tabs={[
              {
                value: 'timeline',
                label: t.timeline.viewTimeline,
                icon: (color) => (
                  <Ionicons name="git-commit-outline" size={iconSize.sm} color={color} />
                ),
              },
              {
                value: 'map',
                label: t.timeline.viewMap,
                icon: (color) => <Ionicons name="map-outline" size={iconSize.sm} color={color} />,
              },
            ]}
          />
        </View>
      )}

      {/* Nothing to choose on a group's own tabs: it is that group, all time. */}
      {lockedGroupId ? null : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0 }}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingVertical: theme.spacing.md,
            gap: theme.spacing.sm,
          }}
        >
          <FilterChip
            icon="people-outline"
            label={chosenGroup ? labelOf(chosenGroup) : t.timeline.allGroups}
            active={filter.groupId !== null}
            onPress={() => void pickGroup()}
          />
        </ScrollView>
      )}

      {view === 'timeline' ? (
        <View style={{ flex: 1 }}>
          <TimelineList
            ref={listRef}
            rows={rows}
            ads={adHandle}
            focusId={focusId}
            onOpen={open}
            onFocusVisible={setFocusVisible}
            empty={empty}
            bottomInset={clearance}
            showPeople={lockedGroupId !== null}
            collapse={collapse}
          />
          {focusId && !focusVisible && indexOfBill(rows, focusId) >= 0 ? (
            <Pressable
              onPress={() => scrollToFocus(true)}
              accessibilityRole="button"
              style={{
                position: 'absolute',
                bottom: clearance + theme.spacing.md,
                alignSelf: 'center',
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: theme.spacing.lg,
                paddingVertical: theme.spacing.sm,
                borderRadius: 999,
                backgroundColor: theme.color.buttonPrimary,
              }}
            >
              <Ionicons name="locate" size={iconSize.sm} color={theme.color.onButtonPrimary} />
              <Text
                variant="caption"
                style={{ color: theme.color.onButtonPrimary, fontWeight: '700' }}
              >
                {t.timeline.backToFocus}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : days.length === 0 ? (
        empty
      ) : (
        <>
          {mapFull ? (
            <View style={{ flex: 1 }} />
          ) : (
            <TimelineMap
              days={days}
              focusId={focusId}
              onOpen={open}
              bottomInset={clearance}
              onToggleFullScreen={() => toggleMapFull(true)}
              view={handoff}
              onViewChange={keepMapView}
            />
          )}
          <Modal
            visible={mapFull}
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            supportedOrientations={MODAL_ORIENTATIONS}
            onRequestClose={() => toggleMapFull(false)}
          >
            <View
              style={{
                flex: 1,
                paddingTop: insets.top,
                backgroundColor: theme.color.bg,
              }}
            >
              <TimelineMap
                days={days}
                focusId={focusId}
                // A bill opens its own screen, which sits under this modal, so
                // the modal steps aside first.
                onOpen={(entry) => {
                  toggleMapFull(false);
                  open(entry);
                }}
                bottomInset={insets.bottom}
                fullScreen
                onToggleFullScreen={() => toggleMapFull(false)}
                view={handoff}
                onViewChange={keepMapView}
              />
            </View>
          </Modal>
        </>
      )}
    </View>
  );
}

function FilterChip({
  icon,
  label,
  active,
  onPress,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: 8,
        borderRadius: 999,
        backgroundColor: active ? theme.color.brand : theme.color.surface,
        borderWidth: active ? 0 : 1,
        borderColor: theme.color.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Ionicons
        name={icon}
        size={iconSize.sm}
        color={active ? theme.color.onBrand : theme.color.textMuted}
      />
      <Text
        variant="caption"
        numberOfLines={1}
        style={{
          color: active ? theme.color.onBrand : theme.color.text,
          fontWeight: '600',
          maxWidth: 180,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
