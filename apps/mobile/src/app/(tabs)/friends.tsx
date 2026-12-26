import { HERO_ACTION_ICON, HERO_ACTION_SLOT } from '@/components/dashboard/heroSizes';
import { withScenic } from '@/components/ScenicScope';
import { AdSlot } from '@/components/AdSlot';
import { useAdPlan } from '@/lib/useAdPlan';
/**
 * Everybody you are not square with, across every group.
 *
 * Two things this screen refuses to do, because both would put a confident
 * wrong number in front of somebody:
 *
 * It never adds two currencies together. Somebody can owe you ₹500 and be owed
 * €20, and there is no honest single figure without a rate — so they appear as
 * two lines rather than one invented total (ADR-003).
 *
 * It never merges two ghosts with the same name. Nothing proves the Ravi in
 * your Goa group is the Ravi in your flat group, and merging two people's
 * debts is not something you can undo once it is done. Only people with an
 * account are followed across groups, because a profile id is proof.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  ActivityIndicator,
  BackHandler,
  I18nManager,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useRecyclingState } from '@shopify/flash-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Button,
  ChipRow,
  directionalIcon,
  EmptyState,
  iconSize,
  initialsOf,
  MoneyText,
  Row,
  Screen,
  Text,
  tintForKey,
  useTabBarClearance,
  useTheme,
  MODAL_ORIENTATIONS,
} from '@waves/ui';

import { balanceDirection, copyFor, moneyAccessibilityLabel } from '@waves/core';

import { type PersonBalanceRow } from '@/data/api';
import { fold } from '@/lib/contactMatch';
import {
  absBig,
  filterByDirection,
  groupByPerson,
  type DirectionFilter,
  type PersonGroup,
} from '@/lib/personGroups';
import { sendNudge } from '@/lib/nudge';
import { useBlockedUsers } from '@/data/blocked';
import { defaultMergeName, duplicateNameKey } from '@/data/mergePeople';
import { useKnownPeopleCount, usePeopleBalances, useSettledPeople } from '@/data/hooks';
import { useAuth } from '@/lib/auth';
import {
  commonOnlyGroupId,
  currencyTotals,
  personCountByDirection,
  personDirectionTotals,
  personDirection,
  rowAction,
  shownAmounts,
  type CurrencyTotal,
} from '@/lib/friendsTotals';
import { PressableScale } from '@/lib/anim';
import { router } from '@/lib/navigation';
import { LIST_TILE, ListItem, StandardCard } from '@/components/standard';
import { useAvatarUrl } from '@/components/ProfileAvatar';
import { FriendsHeroBackground } from '@/components/home/FriendsHeroBackground';
import { HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { QuickActionsRow, type QuickAction } from '@/components/home/QuickActionsRow';
import { AnimatedFlashList, ScenicScreen } from '@/components/hero/ScenicScreen';
import { TabIconButton } from '@/components/home/TabHeader';
import { SortMenu } from '@/components/SortMenu';
import { PeopleSkeleton } from '@/components/Skeletons';
import { plural, useStrings, type UiStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { useDefaultCurrency } from '@/lib/currency';
import { useHeroScene } from '@/lib/heroScenePreference';
import { usePullRefresh } from '@/lib/pullRefresh';
import { useHeroCreditsAction } from '@/lib/useHeroCreditsAction';

enum SortKey {
  Amount = 'amount',
  Date = 'date',
  Name = 'name',
}

enum SortDir {
  Asc = 'asc',
  Desc = 'desc',
}

/** Each key's icon and the direction it opens in — biggest/newest first, A→Z. */
const SORT_META: Record<SortKey, { icon: keyof typeof Ionicons.glyphMap; defaultDir: SortDir }> = {
  [SortKey.Amount]: { icon: 'cash-outline', defaultDir: SortDir.Desc },
  [SortKey.Date]: { icon: 'time-outline', defaultDir: SortDir.Desc },
  [SortKey.Name]: { icon: 'text-outline', defaultDir: SortDir.Asc },
};

const SORT_ORDER: readonly SortKey[] = [SortKey.Amount, SortKey.Date, SortKey.Name];

/** The human name of a sort key — shared by the menu row and the header's
 *  now-stateful sort control's spoken label. */
function sortLabel(key: SortKey, t: UiStrings): string {
  if (key === SortKey.Amount) return t.sort.amount;
  if (key === SortKey.Date) return t.sort.date;
  return t.sort.name;
}

/** Sort people by the chosen key; asc/desc flips whatever the key means. A
 *  person's amount is their biggest single-currency balance (never a
 *  cross-currency sum), their date the newest activity across their rows. */
function sortPersons(people: PersonGroup[], key: SortKey, dir: SortDir): PersonGroup[] {
  const sign = dir === SortDir.Asc ? 1 : -1;
  const cmp = (a: PersonGroup, b: PersonGroup): number => {
    if (key === SortKey.Name) return a.display_name.localeCompare(b.display_name) * sign;
    if (key === SortKey.Date) {
      const at = a.lastActivityAt ? Date.parse(a.lastActivityAt) : 0;
      const bt = b.lastActivityAt ? Date.parse(b.lastActivityAt) : 0;
      return (at < bt ? -1 : at > bt ? 1 : 0) * sign;
    }
    return (a.topAbs < b.topAbs ? -1 : a.topAbs > b.topAbs ? 1 : 0) * sign;
  };
  return [...people].sort(cmp);
}

/** Where a menu's trigger sits on screen (window coordinates). */
interface MenuAnchor {
  x: number;
  y: number;
  width: number;
  height: number;
}

const ADD_MENU_WIDTH = 220;

/**
 * How many currencies a single row will draw before it starts counting them.
 *
 * Two, because a row has to stay roughly one height: a person holding four
 * currencies was drawing four stacked lines beside a neighbour's one, and a list
 * whose rows are 1x and 4x tall has no rhythm for the eye to follow. Two is
 * enough to show that a balance runs both ways — the common reason a person has
 * more than one — and the rest are named as a count rather than hidden.
 */
const MAX_STACKED_AMOUNTS = 2;
/** Friends in the list before the search box is offered. */
const SEARCH_FROM = 8;

/**
 * Which guests are probably the same person seen twice.
 *
 * Two ghosts with the same name in different groups are the *only* thing merge
 * fixes — yet the old hint fired on any two guests at all, and asked in a full
 * paragraph. This finds the real duplicates instead: ghosts whose display name
 * (trimmed, case-folded) is shared by two or more distinct person_keys. It hands
 * back the set of keys that belong to some duplicate cluster (so their rows can
 * wear a quiet "seen twice" mark), the count of people caught in one, and the
 * largest cluster pre-folded into merge params for a one-tap fix.
 */
interface DuplicateInfo {
  /** Every person_key that shares a name with another guest. */
  keys: ReadonlySet<string>;
  /** How many distinct guests are caught in some duplicate cluster. */
  count: number;
  /** The biggest cluster, ready to hand the merge screen. */
  prefill: { keys: string[]; name: string } | null;
}

function findDuplicates(rows: PersonBalanceRow[]): DuplicateInfo {
  // name → the distinct person_keys wearing it, and one display spelling to show.
  const byName = new Map<string, { keys: Set<string>; display: string }>();
  for (const row of rows) {
    if (!row.is_ghost) continue;
    const norm = duplicateNameKey(row.display_name);
    if (!norm) continue;
    let bucket = byName.get(norm);
    if (!bucket) {
      bucket = { keys: new Set(), display: row.display_name };
      byName.set(norm, bucket);
    }
    bucket.keys.add(row.person_key);
  }
  const keys = new Set<string>();
  let biggest: { keys: string[]; name: string } | null = null;
  for (const bucket of byName.values()) {
    if (bucket.keys.size < 2) continue;
    for (const k of bucket.keys) keys.add(k);
    if (!biggest || bucket.keys.size > biggest.keys.length) {
      biggest = { keys: [...bucket.keys], name: bucket.display };
    }
  }
  return { keys, count: keys.size, prefill: biggest };
}

function FriendsScreen() {
  const [adVisible, setAdVisible] = useState(false);
  const theme = useTheme();
  const pull = usePullRefresh();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();

  const { profile } = useAuth();
  // The one eye for every balance on the phone (Home's own preference, A48):
  // shared with `FriendsScene`'s own call below through the same store, so a
  // toggle there is reflected in every row this screen renders, not only in
  // the balance card.
  const { hidden: balanceHidden, ready: balanceReady, toggle: toggleBalance } = useBalanceHidden();
  // Local-first (ADR-005): who owes whom is computed from the mirror, so Friends
  // works with no connection — the same rows the RPC returns, folded by the
  // viewer's own ghost merges pulled into the mirror (A38).
  const people = usePeopleBalances(profile?.id ?? null);
  const rows = people.data;
  // Nobody yet, or everybody square? Both arrive here as an empty `rows`, and
  // they want opposite screens — see `EmptyFriends`.
  const known = useKnownPeopleCount(profile?.id ?? null);

  // Settle up from Friends asks which friend first (`/friends/settle-pick`), then
  // opens the existing per-person settle screen.

  // Which guests look like the same person seen twice — the only thing merge is
  // for. Surfaced as a slim strip that points at the actual duplicates (and
  // marks their rows), not a paragraph that fired on any two guests at all.
  const duplicates = useMemo(() => findDuplicates(rows), [rows]);

  // The sort the whole list obeys. Tapping a key in the menu switches to it;
  // tapping the key already chosen flips its direction — amount and recent
  // activity open biggest/newest first, name A→Z, and either can be reversed.
  const [sortKey, setSortKey] = useState<SortKey>(SortKey.Amount);
  const [sortDir, setSortDir] = useState<SortDir>(SortDir.Desc);
  const [sortOpen, setSortOpen] = useState(false);
  // Where the sort pill sits on screen, so its menu drops from it instead of a
  // fixed spot near the top — the pill moved down to "Your friends" and the
  // menu has to follow it there.
  const [sortAnchor, setSortAnchor] = useState<MenuAnchor | null>(null);
  const openSortMenu = (anchor: MenuAnchor | null): void => {
    setSortAnchor(anchor);
    setSortOpen(true);
  };

  // The "add someone" family — add a person, pull from contacts, scan an invite
  // QR — folded behind one `+` so the header reads as a title row, not a
  // five-icon toolbar of mystery glyphs.
  const [addOpen, setAddOpen] = useState(false);
  // Where the "+ Friend" pill sits on screen, so its menu opens right under it.
  const [addAnchor, setAddAnchor] = useState<MenuAnchor | null>(null);

  const pickSort = (key: SortKey): void => {
    if (key === sortKey) {
      setSortDir((dir) => (dir === SortDir.Asc ? SortDir.Desc : SortDir.Asc));
    } else {
      setSortKey(key);
      setSortDir(SORT_META[key].defaultDir);
    }
    // Close on pick, as Review's sort menu does. Flipping the direction is
    // still one reopen and a tap on the same row away.
    setSortOpen(false);
  };

  // Multiselect merge: long-press a guest to start picking, tap to add/remove,
  // then Merge folds them into one person through the very flow the header's
  // merge entry uses (rename + optional contact + the irreversibility warning),
  // only pre-selected. Only guests (ghosts) are mergeable, so only they are
  // selectable — a real account is already one identity across every group.
  const [selectMode, setSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(new Set());

  // A live mirror of the selection, read by `toggleSelect` so a tap always folds
  // into the very latest set — not a snapshot captured at some earlier render,
  // and not a value that lags behind a passive effect. It is written in the same
  // helper that schedules the state, so a second tap that lands before React has
  // flushed still sees the real set (picking A then B keeps both, never just B).
  const selectedKeysRef = useRef<ReadonlySet<string>>(selectedKeys);
  // These handlers are handed to every row as props. They are wrapped in
  // useCallback so their identity is stable across renders — which is what lets
  // the memoized PersonRow skip work on a recycled row and keeps a long list
  // scrolling smoothly (the same discipline the group ledger's rows rely on).
  const applySelection = useCallback((next: ReadonlySet<string>): void => {
    selectedKeysRef.current = next;
    setSelectedKeys(next);
  }, []);

  const exitSelect = useCallback((): void => {
    setSelectMode(false);
    applySelection(new Set());
  }, [applySelection]);

  // A long press fires onLongPress (this), then the SAME touch fires the row's
  // onPress on release — which in selection mode is a toggle. Left alone, that
  // release toggles right back off the person the long press just picked, the
  // set empties, and selection mode vanishes the instant you lift your finger.
  // So the long press arms a one-shot guard that the very next toggle consumes
  // and ignores. Any later tap is a real pick.
  const swallowNextToggleRef = useRef(false);

  const enterSelect = useCallback(
    (personKey: string): void => {
      swallowNextToggleRef.current = true;
      setSelectMode(true);
      applySelection(new Set([personKey]));
    },
    [applySelection],
  );

  const toggleSelect = useCallback(
    (personKey: string): void => {
      // The release of the long press that just entered selection — ignore it
      // once so the picked person stays picked.
      if (swallowNextToggleRef.current) {
        swallowNextToggleRef.current = false;
        return;
      }
      const next = new Set(selectedKeysRef.current);
      if (next.has(personKey)) next.delete(personKey);
      else next.add(personKey);
      // Dropping the last pick leaves selection mode — an empty selection is no
      // selection.
      if (next.size === 0) exitSelect();
      else applySelection(next);
    },
    [applySelection, exitSelect],
  );

  const startMerge = (): void => {
    const keys = [...selectedKeys];
    // The Merge action is only enabled at two or more, but guard anyway.
    if (keys.length < 2) return;
    // Pre-fill the merge screen's name from the picked people — one display name
    // per person (a person unsettled in two currencies is two rows but one
    // name), most-common wins, exactly as the merge screen's own default does.
    const nameByKey = new Map<string, string>();
    for (const row of rows) {
      if (selectedKeys.has(row.person_key) && !nameByKey.has(row.person_key)) {
        nameByKey.set(row.person_key, row.display_name);
      }
    }
    const suggestedName = defaultMergeName(
      [...nameByKey.values()].map((display_name) => ({ display_name })),
    );
    const keyParam = keys.map(encodeURIComponent).join(',');
    const nameParam = encodeURIComponent(suggestedName);
    exitSelect();
    router.push(`/friends/merge?keys=${keyParam}&name=${nameParam}` as never);
  };

  // Android hardware back leaves selection mode rather than the tab.
  useEffect(() => {
    if (!selectMode) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      exitSelect();
      return true;
    });
    return () => sub.remove();
  }, [selectMode, exitSelect]);

  // One row per person, not per (person, currency). The mirror hands back a row
  // for each currency a person is unsettled in (currencies never mix — ADR-003);
  // folding them into one person is what lets the list read the Splitwise way —
  // a single row whose right edge stacks each currency's net — instead of the
  // same face twice. Memoised on rows + sort, which is all that moves it.
  const sorted = useMemo(
    () => sortPersons(groupByPerson(rows), sortKey, sortDir),
    [rows, sortKey, sortDir],
  );
  // Search appears once the list is long enough to need it; short lists stay clean.
  const [query, setQuery] = useState('');
  const searchable = sorted.length >= SEARCH_FROM;
  const needle = searchable ? fold(query.trim()) : '';
  const [direction, setDirection] = useState<DirectionFilter>('all');
  const owedKeys = useMemo(() => new Set(rows.map((r) => r.person_key)), [rows]);
  const settledPeople = useSettledPeople(profile?.id ?? null, owedKeys);
  const persons = useMemo(() => {
    if (direction === 'settled') {
      return settledPeople
        .filter((p) => !needle || fold(p.display_name).includes(needle))
        .sort((a, b) => a.display_name.localeCompare(b.display_name))
        .map((p): PersonGroup => ({
          ...p,
          entries: [],
          topAbs: 0n,
          lastActivityAt: null,
          is_demo: false,
        }));
    }
    const byName = needle ? sorted.filter((p) => fold(p.display_name).includes(needle)) : sorted;
    return filterByDirection(byName, direction);
  }, [sorted, needle, direction, settledPeople]);
  const friendsAds = useAdPlan('friends', {
    rowCount: persons.length,
    surfaceState: { selectMode },
  });

  // Folds the biggest cluster of likely duplicates straight into the merge
  // screen; with no cluster to offer, the screen opens empty to pick by hand.
  const openDuplicates = (): void => {
    const p = duplicates.prefill;
    if (!p) return router.push('/friends/merge' as never);
    const keyParam = p.keys.map(encodeURIComponent).join(',');
    const nameParam = encodeURIComponent(p.name);
    router.push(`/friends/merge?keys=${keyParam}&name=${nameParam}` as never);
  };

  // The headline's figures: the net you are up or down in each currency, summed
  // across everyone. Never across currencies — there is no honest single number
  // without a rate (ADR-003), so a mixed wallet shows one line per currency.
  const totals = useMemo(() => currencyTotals(rows), [rows]);

  const showList = !people.isLoading && rows.length > 0;
  const addTileRef = useRef<View>(null);
  const openAdd = (): void => {
    const tile = addTileRef.current;
    if (!tile) {
      setAddAnchor(null);
      setAddOpen(true);
      return;
    }
    tile.measureInWindow((x, y, width, height) => {
      setAddAnchor(width > 0 ? { x, y, width, height } : null);
      setAddOpen(true);
    });
  };
  // The scene wears the time of day, or the Background-screen pick — Home's hook.
  const scene = useHeroScene();
  const { width: windowWidth } = useWindowDimensions();
  const duplicateCount = duplicates.count >= 2 && !selectMode ? duplicates.count : 0;
  const titleStyle = (solid: boolean, ink: string) =>
    ({
      flex: 1,
      fontSize: 18,
      lineHeight: 23,
      fontWeight: '700',
      color: ink,
      ...(solid
        ? null
        : {
            textShadowColor: 'rgba(0, 0, 0, 0.35)',
            textShadowOffset: { width: 0, height: 1 },
            textShadowRadius: 4,
          }),
    }) as const;

  return (
    <Screen edges={[]}>
      {/* The shared scenic hero Home and the group screens wear: fixed header that
          fades to solid on scroll, a glass card carrying the owed / owe summary with
          its actions as the footer, and the list scrolling underneath. Selection is
          a mode within the header row: close / count / Merge replace the title. */}
      <ScenicScreen
        background={(g) => (
          <FriendsHeroBackground
            scene={scene}
            width={windowWidth}
            height={g.height}
            horizon={g.photoHeight}
            headerBottom={g.scrimHeight}
            pageColor={g.pageColor}
          />
        )}
        header={(ink, solid) =>
          selectMode ? (
            <>
              <TabIconButton icon="close" label={t.common.close} onPress={exitSelect} />
              <Text numberOfLines={1} style={titleStyle(solid, ink)}>
                {plural(locale, selectedKeys.size, t.mergePeople.selected)}
              </Text>
              <Button
                label={t.mergePeople.entry}
                size="sm"
                variant={solid ? 'primary' : 'onBrand'}
                disabled={selectedKeys.size < 2}
                onPress={startMerge}
              />
            </>
          ) : (
            <>
              <TabIconButton
                icon={directionalIcon('chevron-back')}
                label={t.common.back}
                onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              />
              <Text accessibilityRole="header" numberOfLines={1} style={titleStyle(solid, ink)}>
                {t.friends}
              </Text>
            </>
          )
        }
        card={(sceneRef) => (
          <View style={{ marginHorizontal: -theme.spacing.lg }}>
            <FriendsBalanceCard
              rows={rows}
              totals={totals}
              locale={locale}
              t={t}
              hidden={balanceHidden || !balanceReady}
              onToggleHide={toggleBalance}
              loading={people.isLoading}
              blurTarget={sceneRef}
              footer={
                <FriendsQuickActions
                  addTileRef={addTileRef}
                  onAdd={openAdd}
                  onScan={() => router.push('/scan' as never)}
                  onSettleUp={() => router.push('/friends/settle-pick' as never)}
                  duplicateCount={duplicateCount}
                  onMerge={openDuplicates}
                  t={t}
                  radius={theme.radius.xl}
                />
              }
            />
          </View>
        )}
        list={({ onScroll, top }) => (
          <AnimatedFlashList
            data={showList ? persons : []}
            onScroll={onScroll}
            scrollEventThrottle={16}
            onViewableItemsChanged={({ viewableItems }) =>
              setAdVisible(
                (seen) =>
                  seen ||
                  viewableItems.some(({ index }) => {
                    const firstPosition = friendsAds.plan.slots[0];
                    return (
                      firstPosition !== undefined && index !== null && index >= firstPosition - 1
                    );
                  }),
              )
            }
            // Selection state lives outside the row data, so the list has to
            // be told to re-render its rows when it changes (the tick, the
            // fill). The length rides along because the last row draws the
            // card's foot.
            extraData={`${selectMode}|${[...selectedKeys].join(',')}|${locale}|${theme.scheme}|${persons.length}|${balanceHidden}|${balanceReady}|${adVisible}|${friendsAds.plan.slots.join(',')}`}
            keyExtractor={(item) => item.person_key}
            // A single-currency row and a multi-currency (stacked amounts) row
            // are structurally different subtrees; typing them lets FlashList
            // recycle like with like rather than reflowing one shape into the
            // other.
            getItemType={(item) => (item.entries.length === 1 ? 'single' : 'multi')}
            // FlashList v2 keeps the first visible row pinned when data changes.
            // A re-sort only reorders the same rows, so that pin chases the row
            // to its new index and scrolls the hero, the chips and the list off
            // screen. The list should stay where it was.
            maintainVisibleContentPosition={{ disabled: true }}
            drawDistance={1500}
            contentContainerStyle={{
              paddingHorizontal: theme.spacing.lg,
              paddingBottom: clearance,
            }}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={pull.refreshing}
                onRefresh={pull.onRefresh}
                tintColor={theme.color.brand}
              />
            }
            ListHeaderComponent={
              <View>
                {top}
                {!people.isLoading && rows.length > 0 ? (
                  <>
                    <FriendsListHeader
                      t={t}
                      sortKey={sortKey}
                      sortDir={sortDir}
                      onSort={openSortMenu}
                    />
                    <View style={{ paddingBottom: theme.spacing.sm }}>
                      <ChipRow
                        value={direction}
                        onChange={setDirection}
                        options={[
                          { value: 'all', label: t.homeToday.all },
                          { value: 'owed', label: t.tabs.owesYou },
                          { value: 'owe', label: t.tabs.youOweThem },
                          ...(settledPeople.length > 0
                            ? [{ value: 'settled' as const, label: t.tabs.settledChip }]
                            : []),
                        ]}
                      />
                    </View>
                    {searchable ? <FriendsSearch value={query} onChange={setQuery} t={t} /> : null}
                    {(needle || direction !== 'all') && persons.length === 0 ? (
                      <Text
                        variant="body"
                        tone="muted"
                        align="center"
                        accessibilityLiveRegion="polite"
                        style={{ paddingVertical: theme.spacing.xl }}
                      >
                        {needle ? t.tabs.noFriendMatches : t.tabs.noFriendsInFilter}
                      </Text>
                    ) : null}
                  </>
                ) : null}
              </View>
            }
            // Skeleton and empty state are the list's empty component, not a branch of the
            // header: a header swapping children in the commit the first row lands crashed
            // Fabric on Android ("addViewAt ... already has a parent").
            ListEmptyComponent={
              <View style={{ paddingTop: theme.spacing.lg }}>
                {people.isLoading ? (
                  <PeopleSkeleton />
                ) : rows.length === 0 ? (
                  <EmptyFriends hasPeople={known.data > 0} t={t} />
                ) : null}
              </View>
            }
            renderItem={({ item, index }) => {
              const first = index === 0;
              const last = index === persons.length - 1;
              return (
                <>
                  <PersonRow
                    person={item}
                    locale={locale}
                    t={t}
                    hidden={balanceHidden || !balanceReady}
                    position={first ? (last ? 'only' : 'first') : last ? 'last' : 'middle'}
                    duplicate={duplicates.keys.has(item.person_key)}
                    selectMode={selectMode}
                    selected={selectedKeys.has(item.person_key)}
                    onEnterSelect={enterSelect}
                    onToggleSelect={toggleSelect}
                  />
                  {friendsAds.plan.slots.includes(index + 1) && !selectMode ? (
                    <AdSlot
                      handle={friendsAds}
                      format="native"
                      slot={index + 1}
                      visible={adVisible}
                      rowGap={theme.spacing.sm}
                    />
                  ) : null}
                </>
              );
            }}
          />
        )}
      />

      <AddMenu open={addOpen} anchor={addAnchor} onClose={() => setAddOpen(false)} t={t} />

      <SortMenu
        open={sortOpen}
        anchor={sortAnchor}
        onClose={() => setSortOpen(false)}
        title={t.sort.by}
        closeLabel={t.common.close}
        options={SORT_ORDER.map((key) => ({
          key,
          label: sortLabel(key, t),
          icon: SORT_META[key].icon,
        }))}
        activeKey={sortKey}
        activeIndicator={sortDir === SortDir.Asc ? 'arrow-up' : 'arrow-down'}
        onPick={pickSort}
      />
    </Screen>
  );
}

/**
 * The balance card's body: the same quiet two-column row Home's own card
 * draws below its headline figure — "Owed to you" / "You owe", each with how
 * many friends that is — across a hairline divider (`BalanceSide`, the exact
 * component Home uses, not a lookalike). There is no headline here: no "Net
 * receivable" label, no big net figure. With the picture band now doing the
 * work of identifying the screen, repeating a single net number above the
 * two sides that already say it only cost height the friends list wanted
 * back, so the card opens straight on the two sides instead.
 *
 * No eye on this card either: the preference it would toggle (Home's own,
 * A48) is one switch for the whole phone, and Home already carries the
 * control for it. `hidden` still masks every amount here exactly as it did
 * with the toggle — switching it off on Home still closes it here too — this
 * card simply does not offer a second place to flip it.
 *
 * Never a total across currencies (ADR-003): each side of the row states its
 * own direction's *head* currency rather than folding two currencies into one
 * figure. A person holding more currencies than that still reads correctly —
 * a small muted line under the side's own count names how many more there
 * are (`BalanceSide`'s `extra`).
 */
function FriendsBalanceCard({
  rows,
  totals,
  locale,
  t,
  hidden,
  onToggleHide,
  loading,
  footer,
  blurTarget,
}: {
  rows: readonly PersonBalanceRow[];
  totals: readonly CurrencyTotal[];
  locale: string;
  t: UiStrings;
  /** Whether to mask every amount — Home's own eye preference (A48); there
   *  is no toggle on this card, only the shared switch's current answer. */
  hidden: boolean;
  onToggleHide: () => void;
  loading: boolean;
  footer: React.ReactNode;
  blurTarget: React.RefObject<View | null>;
}): React.JSX.Element {
  // Same two sides Home draws ("You lent" / "You owe"), counted per person:
  // each is its direction's biggest currency large, the rest as chips.
  const { owed, owing } = personDirectionTotals(rows);
  // No balances yet: show the viewer's own default currency, same as Home.
  const defaultCurrency = useDefaultCurrency();
  const net = totals[0] ?? { currency: defaultCurrency, net: 0n };
  const [owedHead] = owed;
  const [owingHead] = owing;
  const owedCurrency = owedHead?.currency ?? net.currency;
  const owingCurrency = owingHead?.currency ?? net.currency;
  const owedCount = personCountByDirection(rows, owedCurrency).owed;
  const owingCount = personCountByDirection(rows, owingCurrency).owing;
  return (
    <HomeBalanceCard
      net={net.net}
      owed={owedHead?.net ?? 0n}
      owing={owingHead ? absBig(owingHead.net) : 0n}
      owedGroups={owedCount}
      owingGroups={owingCount}
      owedDetail={plural(locale, owedCount, t.homeDash.acrossPeople)}
      owingDetail={plural(locale, owingCount, t.homeDash.acrossPeople)}
      currency={net.currency}
      locale={locale}
      hidden={hidden}
      onToggleHide={onToggleHide}
      settling={false}
      loading={loading}
      blurTarget={blurTarget}
      label={
        net.net === 0n
          ? t.homeDash.totalSettled
          : net.net > 0n
            ? t.homeDash.totalOwed
            : t.homeDash.totalOwe
      }
      owedChips={owed
        .filter((c) => c.currency !== net.currency)
        .map((c) => ({ amount: c.net, currency: c.currency }))}
      owingChips={owing
        .filter((c) => c.currency !== net.currency)
        .map((c) => ({ amount: absBig(c.net), currency: c.currency }))}
      footer={footer}
    />
  );
}

/** What stands in for an amount while the eye is shut. */
const BALANCE_MASK = '••••••';

/**
 * The round quick-action row along the balance card's foot — drawn by
 * `QuickActionsRow`, the very component Home's own quick actions use (a small
 * tinted disc over a one-line word, in equal columns), lilac-tinted rather
 * than Home's brand so the row reads as this card's own and matches the
 * mockup's "lavender" asks: add a person, scan an invite QR (the same flow
 * the "Add people" menu's own scan row used to open, before QR before Settle
 * up — scanning somebody else's invite and settling up are both "do a thing
 * with a person I may not have added yet", so it sits with that half of the
 * row rather than after it), settle up (the same group picker Home's own
 * "Settle up" opens), and merge likely duplicates, wearing a red count badge.
 * Sort used to be the middle tile here; it now lives beside "Your friends"
 * below, next to the list it orders, so this row only ever carries actions
 * rather than a view option. Four tiles rather than three now, so the discs
 * and labels run a size smaller than Home's own (`DISC_SIZE`, `LABEL_SIZE`)
 * — still a single line each, just a narrower column to fit it in.
 */
function FriendsQuickActions({
  addTileRef,
  onAdd,
  onScan,
  onSettleUp,
  duplicateCount,
  onMerge,
  t,
  radius,
}: {
  addTileRef: React.RefObject<View | null>;
  onAdd: () => void;
  onScan: () => void;
  onSettleUp: () => void;
  duplicateCount: number;
  onMerge: () => void;
  t: UiStrings;
  radius: number;
}): React.JSX.Element {
  const theme = useTheme();
  const { action: credits, sheet } = useHeroCreditsAction();

  const actions: QuickAction[] = [
    {
      key: 'add',
      label: t.tabs.friendShort,
      glyph: (color) => (
        <Ionicons name="person-add-outline" size={HERO_ACTION_ICON} color={color} />
      ),
      onPress: onAdd,
      ref: addTileRef,
    },
    {
      key: 'scan',
      label: t.misc.scanToJoin,
      glyph: (color) => <Ionicons name="qr-code-outline" size={HERO_ACTION_ICON} color={color} />,
      onPress: onScan,
    },
    credits
      ? {
          key: 'credits',
          label: credits.label,
          accessibilityLabel: credits.accessibilityLabel,
          badge: credits.badge,
          badgeColor: theme.color.brand,
          glyph: () => (
            <Ionicons name="flash" size={HERO_ACTION_ICON} color={theme.color.warning} />
          ),
          onPress: credits.onPress,
        }
      : {
          key: 'settle',
          label: t.homeDash.settleUp,
          glyph: (color) => <Ionicons name="cash-outline" size={HERO_ACTION_ICON} color={color} />,
          onPress: onSettleUp,
        },
    {
      key: 'merge',
      label: t.mergePeople.entry,
      glyph: (color) => <Ionicons name="git-merge-outline" size={HERO_ACTION_ICON} color={color} />,
      onPress: onMerge,
      // Hidden at 0 or when the count is not yet known (`duplicateCount` is 0
      // in both cases — see `findDuplicates`), never a "(0)" badge nobody asked
      // to see.
      badge: duplicateCount,
    },
  ];

  return (
    <>
      <QuickActionsRow
        actions={actions}
        radius={radius}
        discColor="transparent"
        iconColor={theme.color.brand}
        discSize={HERO_ACTION_SLOT}
        rowPadding={theme.spacing.xs}
      />
      {sheet}
    </>
  );
}

/** The quick-action row's own, smaller disc — Home's 34dp reads as the
 *  right weight for three tiles; a fourth asked for one size down. */

/** 12pt labels for the same row, a point above the shared `micro` variant's
 *  11 — legible at the narrower column four tiles leave each one. */

/**
 * The list's own section header — "Your friends" on the left, the sort
 * control on the right. The "View groups" link that used to sit here is gone
 * (the list is the whole of this screen now; a detour to the groups list has
 * nowhere better to put itself), and sort moved up from the balance card's
 * quick-action strip to sit beside the thing it actually orders.
 *
 * A fixed sibling above the `FlashList` rather than its `ListHeaderComponent`:
 * this row, the scene and the card all stay put while only the rows beneath
 * them scroll.
 */
function FriendsListHeader({
  t,
  sortKey,
  sortDir,
  onSort,
}: {
  t: UiStrings;
  sortKey: SortKey;
  sortDir: SortDir;
  /** Told where the pill sits on screen, so the menu drops from it rather
   *  than a hard-coded spot near the top of the screen. */
  onSort: (anchor: MenuAnchor | null) => void;
}): React.JSX.Element {
  const theme = useTheme();
  const pillRef = useRef<View>(null);
  const openSort = (): void => {
    const pill = pillRef.current;
    if (!pill) return onSort(null);
    pill.measureInWindow((x, y, width, height) =>
      onSort(width > 0 ? { x, y, width, height } : null),
    );
  };
  return (
    <Row
      style={{
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingTop: theme.spacing.md,
        paddingBottom: theme.spacing.sm,
      }}
    >
      <Text variant="subheading" style={{ fontWeight: '800' }}>
        {t.yourFriends}
      </Text>
      <View ref={pillRef} collapsable={false}>
        <Pressable
          onPress={openSort}
          accessibilityRole="button"
          accessibilityLabel={`${t.sort.by}: ${sortLabel(sortKey, t)}`}
          hitSlop={8}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            height: 32,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.surface,
            borderWidth: 1,
            borderColor: theme.color.border,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons name="reorder-three-outline" size={iconSize.sm} color={theme.color.textMuted} />
          <Text variant="caption" numberOfLines={1} style={{ fontWeight: '600' }}>
            {t.sort.by}: {sortLabel(sortKey, t)}
          </Text>
          <Ionicons
            name={sortDir === SortDir.Asc ? 'chevron-up' : 'chevron-down'}
            size={iconSize.sm}
            color={theme.color.textMuted}
          />
        </Pressable>
      </View>
    </Row>
  );
}

/** A compact search box under "Your friends": filters the list by name as you type. */
function FriendsSearch({
  value,
  onChange,
  t,
}: {
  value: string;
  onChange: (next: string) => void;
  t: UiStrings;
}): React.JSX.Element {
  const theme = useTheme();
  return (
    <Row
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        height: 40,
        marginBottom: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
      }}
    >
      <Ionicons name="search-outline" size={iconSize.md} color={theme.color.textMuted} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t.tabs.searchFriends}
        placeholderTextColor={theme.color.textFaint}
        accessibilityLabel={t.tabs.searchFriends}
        returnKeyType="search"
        autoCorrect={false}
        style={{ flex: 1, fontSize: 15, color: theme.color.text, paddingVertical: 0 }}
      />
      {value ? (
        <Pressable
          onPress={() => onChange('')}
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
          hitSlop={10}
        >
          <Ionicons name="close-circle" size={iconSize.md} color={theme.color.textFaint} />
        </Pressable>
      ) : null}
    </Row>
  );
}

/**
 * The screen with nothing on it — which is two screens, not one.
 *
 * Somebody who has never added anyone and somebody who has ten friends and is
 * square with all of them both arrive here with no rows, and they need opposite
 * things said to them. "All square" is a small congratulation, and showing it to
 * a person with no friends at all is a category error: they are not square, they
 * are empty. So the first state names that and the second keeps the
 * congratulation for the people who earned it.
 *
 * The two states are drawn differently on purpose. "All square" stays a small
 * congratulation — the shared `EmptyState` glyph, no button, nothing to escape.
 * "No friends" is a first run, the emptiest the app ever looks, and the finance
 * apps in the category (Splitwise, Venmo, Wise) all meet that moment with a
 * warm hero and a way in rather than a lone stroke icon — so it gets its own
 * `NoFriendsHero`: two faces to say "people", and both ways to add one (type a
 * name, or pull from contacts) where a first-timer is actually looking, since
 * the header icons are easy to miss on an otherwise blank page.
 */
function EmptyFriends({ hasPeople, t }: { hasPeople: boolean; t: UiStrings }): React.JSX.Element {
  const theme = useTheme();

  if (!hasPeople) return <NoFriendsHero t={t} />;

  return (
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <EmptyState
        title={t.tabs.allSquare}
        body={t.tabs.allSquareBody}
        icon={
          <Ionicons name="checkmark-done-outline" size={iconSize.xxl} color={theme.color.brand} />
        }
      />
    </View>
  );
}

/**
 * The first-run hero: two overlapping faces with a small plus, then the two
 * ways to add someone. The back face wears a pastel sky tint and the front the
 * brand, so the pair reads as two different people at a glance rather than one
 * icon doubled; the plus badge sits on the seam where a new person would join.
 * The whole mark is Views and Ionicons — the app has no illustration pipeline,
 * and a built medallion themes itself in dark mode for free.
 */
function NoFriendsHero({ t }: { t: UiStrings }): React.JSX.Element {
  const theme = useTheme();
  const sky = theme.tint.sky;
  const D = 68; // one face

  return (
    <View
      style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: theme.spacing.sm }}
    >
      {/* The face pair — two overlapping people, no plus badge. The badge read as
          a tappable "+" it never was; the real ways in are the labelled buttons
          below, so the medallion is now pure illustration. */}
      <View style={{ width: D * 1.7, height: D, marginBottom: theme.spacing.lg }}>
        <Face x={0} d={D} bg={sky.bg} ink={sky.ink} borderColor={theme.color.surface} />
        <Face
          x={D * 0.7}
          d={D}
          bg={theme.color.brandSoft}
          ink={theme.color.brand}
          borderColor={theme.color.surface}
        />
      </View>

      <Text variant="heading" align="center">
        {t.tabs.noFriends}
      </Text>
      <Text variant="body" tone="muted" align="center" style={{ maxWidth: 300 }}>
        {t.tabs.noFriendsBody}
      </Text>
      {/* Both ways in, where a first-timer is actually looking — the header `+`
          is easy to miss on an otherwise blank page. Primary types a name;
          secondary pulls from the phone's contacts. */}
      <View style={{ alignSelf: 'stretch', gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
        <Button
          label={t.tabs.addSomeone}
          onPress={() => router.push('/friends/add-person' as never)}
          fullWidth
        />
        <Button
          label={t.tabs.fromContacts}
          variant="secondary"
          onPress={() => router.push('/friends/contacts')}
          fullWidth
        />
      </View>
    </View>
  );
}

/** One circular face in the hero pair. */
function Face({
  x,
  d,
  bg,
  ink,
  borderColor,
}: {
  x: number;
  d: number;
  bg: string;
  ink: string;
  borderColor: string;
}): React.JSX.Element {
  return (
    <View
      style={{
        position: 'absolute',
        left: x,
        width: d,
        height: d,
        borderRadius: d / 2,
        backgroundColor: bg,
        borderWidth: 3,
        borderColor,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name="person" size={d * 0.5} color={ink} />
    </View>
  );
}

/**
 * One person, one compact row on the shared list card — an avatar, the name over
 * its direction line, the balance to the right (the dashboard's group row, applied
 * to people). Direction lives in the caption ("Owes you" / "You owe") so the right
 * edge is just the coloured amount, and the invite/remind actions shrink to a
 * single round glyph beside it rather than a text pill that padded the row out.
 * A person unsettled in two currencies is one row with both nets stacked.
 *
 * Memoized: it lives in a virtualized list, and a recycled row that lands on the
 * same person with the same selection state does no work when the parent
 * re-renders. Every prop is a primitive or a reference the screen keeps stable
 * (`t` is static per locale, the two handlers are `useCallback`), so the shallow
 * compare holds and a fast fling never re-runs a row it already drew.
 */
const PersonRow = memo(function PersonRow({
  person,
  locale,
  t,
  hidden,
  position,
  duplicate,
  selectMode,
  selected,
  onEnterSelect,
  onToggleSelect,
}: {
  person: PersonGroup;
  locale: string;
  t: ReturnType<typeof useStrings>['t'];
  /** The eye toggle's state, shared with the balance card above: masks this
      row's amounts (and their accessibility labels) the same way. */
  hidden: boolean;
  /** Which slice of the one card the row draws. */
  position: 'first' | 'middle' | 'last' | 'only';
  /** This guest shares a name with another — wears a quiet "seen twice" mark. */
  duplicate: boolean;
  selectMode: boolean;
  selected: boolean;
  onEnterSelect: (personKey: string) => void;
  onToggleSelect: (personKey: string) => void;
}): React.JSX.Element {
  const theme = useTheme();
  const { isBlocked } = useBlockedUsers();
  // A blocked person is hidden behind the ghost name and avatar here too, so
  // their identity never surfaces on the list — the amounts are unchanged; only
  // who the row names is.
  const blocked = isBlocked(person.profile_id);
  const shownName = blocked ? t.misc.someone : person.display_name;
  // Only a guest can be merged — a real account is already one identity across
  // every group — so only guest rows take part in a selection.
  const selectable = person.is_ghost;

  const entries = person.entries;
  // A member's profile photo, resolved from the private bucket path to a signed
  // URL the avatar can show. Suppressed for a blocked person — their identity is
  // hidden behind the ghost name and face, so a photo must not leak it. The
  // `avatar_url` is the same across a person's rows, so the first carries it.
  const photoUrl = useAvatarUrl(blocked ? null : (entries[0]?.avatar_url ?? null));
  // One common group can explain several currency rows for the same person: a
  // traveller may owe a guest in INR and USD from one trip, and that is still one
  // group to invite them to. Differing or missing group ids go to the person
  // page, where the full split is visible. A nudge is narrower — see `rowAction`.
  const single = entries.length === 1 ? entries[0] : null;
  const soloGroup = commonOnlyGroupId(entries);

  // Always the person page (Remind / Settle / Add expense, groups as chips there).
  const navigate = () =>
    router.push(
      `/friends/person/${encodeURIComponent(person.person_key)}?name=${encodeURIComponent(
        shownName,
      )}` as never,
    );

  const onPress = selectMode
    ? selectable
      ? () => onToggleSelect(person.person_key)
      : undefined
    : navigate;
  const onLongPress =
    !selectMode && selectable ? () => onEnterSelect(person.person_key) : undefined;

  // The group scope, only when it earns a mention (a person spread over more than
  // one group). One group is the default and says nothing.
  const scope =
    single && single.group_count > 1
      ? plural(locale, single.group_count, t.tabs.acrossGroups)
      : null;
  // The caption folds direction and scope onto one line, so the right edge no
  // longer stacks a micro-label over the amount.
  //
  // Direction is knowable whenever every currency points the same way, not only
  // when there is one of them — somebody who owes you in rupees and in dollars
  // still simply owes you. Gating this on `single` left every multi-currency
  // person with no caption at all, so a dense list alternated between rows with
  // a second line and rows without, and the names stopped sitting on a common
  // grid. A genuinely mixed balance still says nothing: no word is true of both
  // halves, and the coloured amounts are the honest answer there.
  const action = selectMode ? null : rowAction(person);
  const runs = personDirection(entries);
  const direction = runs === 'owed' ? t.tabs.owesYou : runs === 'owing' ? t.tabs.youOweThem : null;
  const caption = [direction, scope].filter(Boolean).join(' · ') || null;

  // What a screen reader hears: who, then each currency's spoken direction and
  // amount, the group scope, and — for a guest — that they have not joined.
  const moneyLabels = hidden
    ? [BALANCE_MASK]
    : entries.map((e) =>
        moneyAccessibilityLabel(
          { minor: BigInt(e.net), currency: e.currency },
          balanceDirection(BigInt(e.net)),
          copyFor(locale).money,
          { locale },
        ),
      );
  const statusPart = person.is_ghost ? (soloGroup ? t.people.invite : t.tabs.notJoined) : '';
  const rowA11yLabel = [shownName, ...moneyLabels, scope ?? '', statusPart]
    .filter(Boolean)
    .join('. ');

  // At most two amounts per row, and never at the cost of a direction: a balance
  // that runs both ways always shows both colours. The rest are counted.
  const { shown: shownEntries, hidden: hiddenCurrencies } = shownAmounts(
    entries,
    MAX_STACKED_AMOUNTS,
  );

  // The row is a ListItem; this outer Pressable owns what ListItem has no slot for: the
  // long-press that starts a selection, the checkbox role and a picked row's accent bar.
  // A flat opacity dip, deliberately: a per-row Reanimated spring made scrolling less buttery.
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={250}
      // In selection mode a selectable row is a checkbox; a non-selectable one
      // (a real account — already one identity, nothing to merge) is inert, so it
      // announces neither role nor tap and reads as disabled. Outside selection
      // mode every row is the usual button into the person.
      disabled={selectMode && !selectable}
      accessibilityRole={selectMode ? (selectable ? 'checkbox' : 'none') : 'button'}
      accessibilityState={
        selectMode ? (selectable ? { checked: selected } : { disabled: true }) : undefined
      }
      accessibilityLabel={selectMode ? shownName : rowA11yLabel}
      style={({ pressed }) => ({
        opacity: pressed ? 0.6 : 1,
        // A non-selectable row reads as unavailable while a selection runs.
        ...(selectMode && !selectable ? { opacity: 0.4 } : null),
      })}
    >
      <ListItem
        position={position}
        title={shownName}
        subtitle={caption ?? undefined}
        leading={
          <>
            {selectMode ? (
              <Ionicons
                name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                size={iconSize.xl}
                color={selected ? theme.color.brand : theme.color.textFaint}
              />
            ) : null}
            <View>
              <VividAvatar
                name={shownName}
                size={LIST_TILE}
                ghost={person.is_ghost || blocked}
                photoUrl={photoUrl}
              />
              {/* The "seen twice" mark — a small merge glyph on the avatar corner, so
                  a duplicate the strip counted can also be spotted in the list itself. */}
              {duplicate && !selectMode ? (
                <View
                  style={{
                    position: 'absolute',
                    right: -3,
                    bottom: -3,
                    width: 18,
                    height: 18,
                    borderRadius: theme.radius.pill,
                    backgroundColor: theme.color.brand,
                    borderWidth: 2,
                    borderColor: theme.color.surface,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name="git-merge" size={10} color={theme.color.onBrand} />
                </View>
              ) : null}
            </View>
          </>
        }
        titleAccessory={
          <>
            {person.is_demo ? (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 1,
                  borderRadius: 6,
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <Text variant="micro" tone="muted" style={{ fontWeight: '700' }}>
                  {t.demo.badge}
                </Text>
              </View>
            ) : null}
            {action === 'invite' && soloGroup ? (
              // A guest with no account yet: the useful action is the invite link
              // that also lets them claim this balance (A25). One group, one link.
              <RowAction
                icon="paper-plane-outline"
                label={t.people.invite}
                onPress={() => router.push(`/group/${soloGroup}/invite`)}
              />
            ) : action === 'remind' && single ? (
              // They owe you and one group explains it — a single pair to nudge,
              // kept honest by the server at one a day (ADR-010).
              <RemindButton row={single} />
            ) : null}
          </>
        }
        amount={
          // The first amount is always the same size, whether the person holds one
          // currency or four; the currencies under it are the detail. Never summed.
          <View style={{ alignItems: 'flex-end', maxWidth: '100%' }}>
            {entries.length === 0 ? (
              <Text variant="caption" tone="muted">
                {t.tabs.settledChip}
              </Text>
            ) : hidden ? (
              <Text variant="subheading" style={{ fontWeight: '600' }}>
                {BALANCE_MASK}
              </Text>
            ) : (
              shownEntries.map((entry, index) => (
                <MoneyText
                  key={entry.currency}
                  amount={BigInt(entry.net)}
                  currency={entry.currency}
                  locale={locale}
                  variant={index === 0 ? 'subheading' : 'caption'}
                  mode="balance"
                  // Every line, not only the lead: a wrapped amount anywhere in the
                  // stack grows the row — the exact thing this list was fixed to stop doing.
                  numberOfLines={1}
                  ellipsizeMode="tail"
                />
              ))
            )}
            {!hidden && hiddenCurrencies > 0 ? (
              <Text variant="micro" tone="faint">
                {plural(locale, hiddenCurrencies, t.tabs.moreCurrencies)}
              </Text>
            ) : null}
          </View>
        }
        // The row opens onto the person (or their one group); in selection mode its
        // "button" is the checkbox at the lead edge instead.
        chevron={!selectMode}
      />
      {/* A slim brand bar down the leading edge of a picked row. */}
      {selected ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width: 3,
            backgroundColor: theme.color.brand,
          }}
        />
      ) : null}
    </Pressable>
  );
});

/**
 * The vivid avatar disc — a saturated fill keyed off the person's
 * stable tint, with white initials, the pop the Monzo / Mesh / Satispay people
 * lists get from colour. A member's profile photo, once resolved to a signed
 * URL, fills the disc instead. A guest (a ghost, ADR-006) stays deliberately
 * quieter — the soft pastel with a dashed ring — so "not joined yet" still reads
 * apart from a full member at a glance. The colour is the person's own stable
 * tint, so it matches them everywhere else in the app.
 *
 * A flat saturated fill, deliberately — not a per-row native gradient. This disc
 * is drawn once for every visible row of a virtualized list, and a native
 * LinearGradient view per row is a real cost on a fast fling; a solid `ink` with
 * white initials reads all but identically and stays cheap.
 */
function VividAvatar({
  name,
  size,
  ghost,
  photoUrl,
}: {
  name: string;
  size: number;
  ghost: boolean;
  /** A resolved, displayable URL (the caller signs the private bucket path). */
  photoUrl?: string | null;
}): React.JSX.Element {
  const theme = useTheme();
  const pair = theme.tint[tintForKey(name)];
  // An expired or refused photo URL falls back to initials, not a blank disc.
  const [broken, setBroken] = useState<string | null>(null);

  if (photoUrl && broken !== photoUrl) {
    return (
      <Image
        source={{ uri: photoUrl }}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        resizeMode="cover"
        accessibilityLabel={name}
        onError={() => setBroken(photoUrl)}
      />
    );
  }

  if (ghost) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pair.bg,
          borderWidth: 1.5,
          borderColor: pair.ink,
          borderStyle: 'dashed',
        }}
      >
        <Text variant="caption" style={{ color: pair.ink, fontWeight: '700' }}>
          {initialsOf(name)}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pair.ink,
      }}
    >
      <Text style={{ color: theme.color.onBrand, fontWeight: '800', fontSize: size * 0.38 }}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

/**
 * A single round action glyph on a person row — the invite send button, sized to
 * a thumb but not to a text pill's width. A soft brand disc that dips under the
 * finger. Its own pressable, so a tap fires the action rather than opening the
 * person behind it.
 */
function RowAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}): React.JSX.Element {
  const theme = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      // Drawn small to sit on the name's line; the slop keeps a 44pt touch.
      hitSlop={10}
      style={{
        width: 26,
        height: 26,
        borderRadius: theme.radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Ionicons name={icon} size={iconSize.sm} color={theme.color.brand} />
    </PressableScale>
  );
}

/**
 * The one-tap nudge for somebody who owes you — a round bell glyph matching the
 * invite action's shape.
 *
 * Once tapped it does not offer to be tapped again — it settles into a quiet
 * "Reminded", and if the server says the daily limit is already spent it says
 * "Nudged today" in the same muted voice rather than an error. Being told off
 * for caring twice is exactly the collections-agency feeling ADR-010 forbids,
 * so a rate limit reads here as reassurance that it already went, not a wall.
 * Its own Pressable, so a tap nudges rather than opening the group behind it.
 */
/** The nudge's row-local state, kept as one value so a single recycling reset
    clears it. `done` shows a glyph; the full phrase rides the a11y label. */
type NudgeState =
  { phase: 'idle' } | { phase: 'pending' } | { phase: 'done'; ok: boolean; label: string };

function RemindButton({ row }: { row: PersonBalanceRow }): React.JSX.Element | null {
  const theme = useTheme();
  const { t } = useStrings();
  // FlashList recycles this row's whole tree, so a naive useState would carry
  // one person's "Reminded" tick — or a stale spinner — onto the next person the
  // row is reused for. `useRecyclingState` resets to idle whenever the row's
  // identity (the pair being nudged) changes, so the button always reflects the
  // person now under it. One value holds the whole lifecycle, so the reset is
  // atomic. A request generation guards the async gap: a nudge that settles
  // after the row has been recycled onto someone else is a stale reply for a
  // person no longer here, so its `setState` is dropped (the reset bumps the
  // generation; each `run` captures its own and checks it before applying).
  const genRef = useRef(0);
  const [state, setState] = useRecyclingState<NudgeState>(
    { phase: 'idle' },
    [row.member_id, row.only_group_id, row.currency],
    () => {
      genRef.current += 1;
    },
  );

  const run = (): void => {
    const gen = (genRef.current += 1);
    const fresh = (): boolean => genRef.current === gen;
    setState({ phase: 'pending' });
    void sendNudge(
      { groupId: row.only_group_id ?? '', memberId: row.member_id, currency: row.currency },
      t,
    ).then((result) => {
      // The row may have been recycled onto someone else while this was out.
      if (fresh()) setState({ phase: 'done', ok: result.ok, label: result.label });
    });
  };

  if (state.phase === 'done') {
    // A verdict, not a sentence — one glyph, sized to the fixed action slot; the
    // full phrase (a whole sentence in the error case) rides the a11y label.
    return (
      <View
        accessible
        accessibilityLabel={state.label}
        // The disc's own 26: the verdict replaces it on the name's line, and a
        // bigger glyph there would push the caption down as it lands.
        style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons
          name={state.ok ? 'checkmark-circle' : 'alert-circle-outline'}
          size={iconSize.md}
          color={state.ok ? theme.color.positive : theme.color.negative}
        />
      </View>
    );
  }
  if (state.phase === 'pending')
    return (
      <View style={{ width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator size="small" color={theme.color.brand} />
      </View>
    );

  return <RowAction icon="notifications-outline" label={t.people.remind} onPress={run} />;
}

/**
 * The "Add people" menu, dropped from its pill: pull from contacts, or find
 * by address or number. Scanning an invite QR used to be a third row here;
 * it now has its own tile in the balance card's round-button row instead
 * (`FriendsQuickActions`, `t.misc.scanToJoin`), reachable without opening
 * this menu first, so it was dropped from here rather than offered twice.
 * Typing a bare name is the first row: the most obvious way to add a friend
 * should not hide behind the address book.
 */
function AddMenu({
  open,
  anchor,
  onClose,
  t,
}: {
  open: boolean;
  /** The pill it opens from; null falls back to the header corner. */
  anchor: MenuAnchor | null;
  onClose: () => void;
  t: UiStrings;
}): React.JSX.Element {
  const theme = useTheme();
  // The shadow's shape, not a card: the card is the StandardCard inside.
  const shadowRadius = theme.radius.lg;
  const insets = useSafeAreaInsets();
  const { width: windowW } = useWindowDimensions();
  // Dropped from the pill it belongs to, its leading edge under the pill's,
  // pulled back in if that would run it off the far side (the pill sits on the
  // right under RTL). Window coordinates, so the Modal below is drawn
  // edge-to-edge (translucent bars) to share the same origin.
  // `measureInWindow` is physical (from the left edge) while `start` is
  // logical, so under RTL the pill's leading edge is its distance from the
  // right: the window width less its far edge.
  const leading = anchor ? (I18nManager.isRTL ? windowW - (anchor.x + anchor.width) : anchor.x) : 0;
  const place = anchor
    ? {
        top: anchor.y + anchor.height + theme.spacing.sm,
        start: Math.max(
          theme.spacing.lg,
          Math.min(leading, windowW - ADD_MENU_WIDTH - theme.spacing.lg),
        ),
      }
    : { top: insets.top + 56, end: theme.spacing.xl };

  const go = (path: string): void => {
    onClose();
    router.push(path as never);
  };

  const items: {
    key: string;
    label: string;
    icon: React.ReactNode;
    onPress: () => void;
  }[] = [
    {
      key: 'name',
      label: t.tabs.addSomeone,
      icon: <Ionicons name="create-outline" size={iconSize.lg} color={theme.color.text} />,
      onPress: () => go('/friends/add-person'),
    },
    {
      key: 'contacts',
      label: t.tabs.fromContacts,
      icon: (
        <MaterialCommunityIcons
          name="book-account-outline"
          size={iconSize.lg}
          color={theme.color.text}
        />
      ),
      onPress: () => go('/friends/contacts'),
    },
    {
      // Sits after the address book because it is the narrower tool: this one
      // needs the exact address or number, and only finds somebody who has
      // allowed being found that way.
      key: 'find',
      label: t.person.findTitle,
      icon: <Ionicons name="search-outline" size={iconSize.lg} color={theme.color.text} />,
      onPress: () => go('/friends/find'),
    },
  ];

  return (
    <Modal
      supportedOrientations={MODAL_ORIENTATIONS}
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={{ flex: 1 }}>
        {/* A sibling of the card, not its parent: a Pressable is one accessible element on iOS
            and would hide the rows inside it from VoiceOver. */}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t.common.close}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.12)' }]}
        />
        <View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={{
            position: 'absolute',
            ...place,
            minWidth: ADD_MENU_WIDTH,
            borderRadius: shadowRadius,
            ...theme.shadow.lifted,
          }}
        >
          <StandardCard flush style={{ paddingVertical: theme.spacing.xs }}>
            <Text
              variant="micro"
              tone="faint"
              style={{ paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.xs }}
            >
              {t.tabs.addSomeone}
            </Text>
            {items.map((item) => (
              <Pressable
                key={item.key}
                onPress={item.onPress}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.md,
                  paddingHorizontal: theme.spacing.lg,
                  paddingVertical: theme.spacing.md,
                  backgroundColor: pressed ? theme.color.surfaceMuted : 'transparent',
                })}
              >
                {item.icon}
                <Text variant="body" style={{ flex: 1 }}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </StandardCard>
        </View>
      </View>
    </Modal>
  );
}

export default withScenic(FriendsScreen);
