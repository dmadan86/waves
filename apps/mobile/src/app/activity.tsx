import { withScenic } from '@/components/ScenicScope';
import { activityLabels, resplitActivityLabel } from '@/data/activityLabels';
import { AdSlot } from '@/components/AdSlot';
import { placeSlots } from '@/lib/adPlanPure';
import { useAdPlan } from '@/lib/useAdPlan';
import { memo, useCallback, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { LinearGradient } from 'expo-linear-gradient';
import { type Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  I18nManager,
  Image,
  Pressable,
  RefreshControl,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';

import {
  Badge,
  Button,
  ChipRow,
  directionalIcon,
  EmptyState,
  iconSize,
  Row,
  Screen,
  Text,
  type TintName,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';
import { format as formatMoney, money } from '@waves/core';

import {
  activityDateSpan,
  type ActivityLabels,
  activityHeadline,
  activityTarget,
  describeActivity,
  filterByDayRange,
  groupByDay,
  parseMoney,
} from '@/data/activity';
import { resplitBatchId, restorableDeletes } from '@/data/recentActivity';
import { actorName } from '@/data/types';
import { GroupMark } from '@/components/GroupMark';
import { ListItem, RowTile } from '@/components/standard';
import { useGroupTypeTagLabels } from '@/components/GroupTypeTag';
import { useHeroStatusBar } from '@/components/ScenicScreenHero';
import { HERO_TEXT_SHADOW } from '@/components/person/pairParts';
import {
  scrimColorsFor,
  HERO_SCRIM_LOCATIONS,
  HOME_HERO_PHOTOS,
} from '@/components/home/HomeHeroBackground';
import { useBlockedUsers } from '@/data/blocked';
import { ActivityDateFilter, type DateRange } from '@/components/ActivityDateFilter';
import { FeedSkeleton } from '@/components/Skeletons';
import { ActivityEmptyIllustration } from '@/components/ActivityEmptyIllustration';
import { useTransitionSettled } from '@/lib/useTransitionSettled';
import { markActivitySeen } from '@/lib/activitySeen';
import {
  activityAmountStyle,
  activityCategory,
  activityTileGlyph,
  type GlyphFamily,
} from '@/lib/activityRowPure';
import {
  ACTIVITY_FILTERS,
  activityKind,
  type ActivityFilter,
  type ActivityKind,
  countByFilter,
  dayTitle,
  headlineParts,
  isDayExpanded,
  matchesFilter,
  memberChange,
  previousAmounts,
} from '@/lib/activityFilterPure';
import {
  groupTypeTag,
  type GroupTypeTag as GroupTypeTagValue,
  type GroupTypeTagLabels,
} from '@/lib/groupTypeTag';
import { useHomeHero } from '@/lib/useHomeHero';
import { useMarkGroupSeen } from '@/lib/useGroupUnread';
import {
  useGroups,
  useRecentActivity,
  useRestoreExpense,
  useUndoResplit,
  type RecentActivityRow,
} from '@/data/hooks';
import { plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { router, useGoBack } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';
import { useToast } from '@/lib/toast';
import { SyncStatus, useSync } from '@/sync';

// The day-grouped feed flattened for FlashList, which has no section API: a
// `header` item per day, then that day's `entry` rows. Headers scroll inline
// with their rows (not pinned — sticky headers on this long, variable-height
// feed left blank gaps and misaligned on a fast fling). `firstOfDay` and
// `lastOfDay` shape the day's rows into one card under its header bar.
//
// A row carries a fully pre-computed `RowView`, not the raw entry: the localized
// sentence, actor, group label, clock time, tint and formatted amounts are all
// resolved once when the list is built (see `toRowView`), never per render. On a
// fast fling FlashList recycles a cell onto a new row constantly, so the mount
// has to be near-free — recomputing all of that per mount is what let a hard
// fling outrun the recycler into a blank screen.
type RowView = {
  undoBatchId: string | null;
  /** The expense a "deleted" row can bring back: only while the delete is its newest event. */
  restoreId: string | null;
  href: Href;
  /** The whole event as one sentence — the spoken (screen-reader) label. */
  label: string;
  /** The visible title as plain text, event-first so the feed is skimmable. */
  headline: string;
  /**
   * The two-tone headline ("Added" coloured, then "expense") for the kinds the
   * mockup draws that way: bills added / edited / deleted / split, and people
   * joining or leaving. Null for every other event, which keeps its own line.
   */
  parts: { verb: string; noun: string } | null;
  /** The ink of the coloured verb: a pastel's ink, or the money red for a removal. */
  verbInk: TintName | 'negative' | null;
  /** What the event is about, first on the sub-line ("Petrol", "Joseph joined"). */
  detail: string | null;
  who: string | null;
  groupId: string | null;
  /** The group's name, shown consistently across activity kinds. */
  groupName: string | null;
  /** The group's tag pill, same as Home's: its own tag, else its type. */
  groupTag: GroupTypeTagValue | null;
  /** The cross-group feed names the group; one group's own feed does not. */
  showGroup: boolean;
  timestamp: string;
  /** The round tile's pastel; null is the neutral grey of a member removed. */
  tintKey: TintName | null;
  glyph: { family: GlyphFamily; name: string };
  /** What the meta line names between the actor and the time: the expense's
   *  category, else the group's kind ("Trip"), each with its small icon. */
  tag: { family: GlyphFamily; name: string; label: string; tint: TintName | null } | null;
  /** The bill's amount, formatted once and isolated so it keeps its order in an RTL line. */
  amountText: string | null;
  /** What an edit changed the amount FROM, formatted the same way; null when it did not move. */
  prevAmountText: string | null;
  amountStrike: boolean;
  archived: boolean;
  unavailable: boolean;
};

type FeedRow =
  | { kind: 'ad'; key: string; slot: number }
  | {
      kind: 'header';
      key: string;
      day: string;
      /** "Today · Dec 7, 2026", worded once at build time. */
      title: string;
      /** "8 activities" — the rows under the current chip on this day. */
      count: string;
      expanded: boolean;
    }
  | { kind: 'row'; key: string; firstOfDay: boolean; lastOfDay: boolean; view: RowView };

type RowContext = {
  locale: string;
  t: ReturnType<typeof useStrings>['t'];
  myProfileId: string | null;
  blockedIds: ReturnType<typeof useBlockedUsers>['blockedIds'];
  /** One clock formatter for the whole feed; the day header above already says which day. */
  clock: Intl.DateTimeFormat;
  labels: ActivityLabels;
  labelForBuiltin: (id: string) => string | undefined;
  groupTagLabels: GroupTypeTagLabels;
  groupCurrencies: ReadonlyMap<string, string>;
  /** Opened from one group: the group kind is redundant on every row. */
  scoped: boolean;
  /** Ids of the "deleted" rows that are still restorable. */
  restorable: ReadonlySet<string>;
  /** What each edit changed the amount from, by edit row id. */
  previous: ReadonlyMap<string, string>;
};

/** Left-to-right isolate: an amount keeps its digit order inside an Arabic line. */
const LRI = '⁦';
const PDI = '⁩';

/** The tile and verb colour of each two-tone kind — the mockup's green add, purple
 *  edit, red delete, blue split. Pastel keys, so light and dark both come from the theme. */
const KIND_LOOK: Record<
  ActivityKind,
  { icon: string; tint: TintName; verb: TintName | 'negative' }
> = {
  added: { icon: 'add', tint: 'mint', verb: 'mint' },
  edited: { icon: 'pencil', tint: 'lilac', verb: 'lilac' },
  deleted: { icon: 'trash-outline', tint: 'coral', verb: 'negative' },
  split: { icon: 'swap-horizontal', tint: 'sky', verb: 'sky' },
};

/** A chip's small leading glyph; All has none. */
const CHIP_ICON: Record<ActivityKind, keyof typeof Ionicons.glyphMap> = {
  added: 'add',
  edited: 'pencil',
  deleted: 'trash-outline',
  split: 'swap-horizontal',
};

/** Minor units as a display amount, wrapped in an LTR isolate; null when it will not parse. */
function moneyText(minor: string | bigint, currency: string, locale: string): string | null {
  try {
    const value = typeof minor === 'bigint' ? minor : BigInt(minor.trim());
    const shown = formatMoney(money(value < 0n ? -value : value, currency as never), {
      locale,
      trimZeros: true,
    });
    return `${LRI}${shown}${PDI}`;
  } catch {
    return null;
  }
}

// Resolve everything a row shows, once, at list-build time. `describeActivity`
// is called once for the spoken label; the visible title uses the lighter
// `activityHeadline`; `clock` is the hoisted formatter, never rebuilt per row.
/**
 * The meta tag of a row in one group's own feed, where the group's kind says
 * nothing: the expense's description ("petrol"), else its category, else none.
 */
function scopedTag(
  description: string,
  category: ReturnType<typeof activityCategory>,
): RowView['tag'] {
  const text = description.trim();
  if (text) {
    return category
      ? { ...category.glyph, label: text }
      : { family: 'ion', name: 'pricetag-outline', label: text, tint: null };
  }
  return category ? { ...category.glyph, label: category.label } : null;
}

function toRowView(entry: RecentActivityRow, ctx: RowContext): RowView {
  const g = entry.group;
  const f = ctx.t.activityFeed;
  const description =
    typeof entry.payload.description === 'string' ? entry.payload.description : '';
  const isExpense = entry.object_type === 'expense';
  const category = isExpense
    ? activityCategory(description, entry.category, ctx.labelForBuiltin)
    : null;
  const glyph = activityTileGlyph(
    entry.verb,
    entry.object_type,
    category,
    typeof entry.payload.field === 'string' ? entry.payload.field : null,
  );
  // The group's own cover is a mark the app draws (`GroupMark`), not text: set
  // as a raw emoji it printed the plate (🍽️), which the system font lacks, as a
  // broken box. So the meta names the category, or else the kind of group.
  const groupTag =
    g && !ctx.scoped
      ? groupTypeTag(g.type, g.event_template, ctx.groupTagLabels, g.custom_tag)
      : null;
  const amount = activityAmountStyle(entry.verb);
  const resplit = resplitActivityLabel(
    entry,
    ctx.locale,
    ctx.t.departedExpenses,
    ctx.t.misc.someone,
  );
  const plainHeadline =
    resplit ??
    activityHeadline(
      entry,
      ctx.labels,
      category?.label ?? ctx.t.activityScreen.anExpense,
      ctx.blockedIds,
      ctx.t.misc.someone,
    );
  const tag: RowView['tag'] = ctx.scoped
    ? scopedTag(description, category)
    : category
      ? { ...category.glyph, label: category.label }
      : null;

  // The mockup's two-tone rows: a bill added / edited / deleted / split, or a
  // person joining or leaving, reads "<verb> <noun>" with the verb coloured and
  // what it was about moved to the sub-line. Everything else keeps the one-tone
  // headline the feed has always used, so no event loses its wording.
  const kind = activityKind(entry.verb);
  const member = memberChange(entry.verb);
  let parts: RowView['parts'] = null;
  let detail: string | null = null;
  let verbInk: RowView['verbInk'] = null;
  let tintKey: TintName | null = glyph.tint;
  let tile: RowView['glyph'] = glyph;
  if (kind) {
    const look = KIND_LOOK[kind];
    tintKey = look.tint;
    verbInk = look.verb;
    tile = { family: 'ion', name: look.icon };
    if (kind === 'split') {
      parts =
        entry.verb === 'resplit'
          ? { verb: f.verbResplit, noun: f.nounExpenses }
          : entry.verb === 'resplit_undone'
            ? { verb: f.verbUndid, noun: f.nounResplit }
            : { verb: f.verbSplit, noun: f.nounExpense };
      // The re-split sentence ("3 expenses · Joseph's share …") and "Ravi left
      // out of Dinner" already say what happened; they become the sub-line.
      detail = plainHeadline;
    } else {
      parts = {
        verb: kind === 'added' ? f.verbAdded : kind === 'edited' ? f.verbEdited : f.verbDeleted,
        noun: f.nounExpense,
      };
      // An offline-sync conflict has no bill name worth leading with; its
      // own "Edit replaced" line says what it is.
      detail =
        entry.verb === 'superseded'
          ? plainHeadline
          : description.trim() || category?.label || ctx.t.activityScreen.anExpense;
    }
  } else if (member) {
    parts = { verb: member === 'added' ? f.verbAdded : f.verbRemoved, noun: f.nounMember };
    verbInk = member === 'added' ? 'sky' : 'negative';
    // A removal wears the neutral grey tile, the mockup's quiet "someone left".
    tintKey = member === 'added' ? 'sky' : null;
    tile = {
      family: 'ion',
      name: member === 'added' ? 'person-add-outline' : 'person-remove-outline',
    };
    detail = plainHeadline;
  } else if (tag && !plainHeadline.includes(tag.label)) {
    // A one-tone row names its category only when the headline doesn't already.
    detail = tag.label;
  }

  const parsed = parseMoney(entry.payload, ctx.groupCurrencies.get(entry.group_id) || undefined);
  // A re-split's sentence already counts its bills; a total on top reads as noise.
  const amountText =
    parsed && kind !== 'split' ? moneyText(parsed.amount, parsed.currency, ctx.locale) : null;
  const prev = ctx.previous.get(entry.id);
  const prevAmountText = prev && parsed ? moneyText(prev, parsed.currency, ctx.locale) : null;
  const headline = parts
    ? headlineParts(f.headline, parts.verb, parts.noun)
        .map((p) => p.text)
        .join('')
    : plainHeadline;
  const parsedAt = Date.parse(String(entry.created_at));

  return {
    undoBatchId: resplitBatchId(entry),
    restoreId: ctx.restorable.has(entry.id) ? (entry.object_id ?? null) : null,
    href: activityTarget(entry) as Href,
    label:
      resplit ??
      describeActivity(entry, ctx.myProfileId, ctx.blockedIds, ctx.t.misc.someone, ctx.labels),
    headline,
    parts,
    verbInk,
    detail,
    // Nobody did an auto-event, so it carries no actor — omit it rather than say
    // "Someone". A blocked or since-left actor still resolves through actorName.
    who: entry.actor
      ? actorName(entry.actor, ctx.myProfileId, ctx.blockedIds, ctx.t.misc.someone)
      : null,
    groupId: g?.id ?? null,
    groupName: g?.name?.trim() || null,
    groupTag,
    showGroup: !ctx.scoped,
    // The clock time alone: the day header above each card already places the day.
    timestamp: Number.isFinite(parsedAt)
      ? ctx.clock.format(new Date(parsedAt))
      : String(entry.created_at),
    tintKey,
    glyph: tile,
    tag,
    amountText,
    prevAmountText,
    amountStrike: amount.strike,
    archived: !!g?.archived_at,
    unavailable: !g,
  };
}

/** An icon from either family the feed draws with. */
function GlyphIcon({
  family,
  name,
  size,
  color,
}: {
  family: GlyphFamily;
  name: string;
  size: number;
  color: string;
}) {
  return family === 'mci' ? (
    <MaterialCommunityIcons
      name={name as keyof typeof MaterialCommunityIcons.glyphMap}
      size={size}
      color={color}
    />
  ) : (
    <Ionicons name={name as keyof typeof Ionicons.glyphMap} size={size} color={color} />
  );
}

/**
 * One row of the virtualized activity feed — purely presentational over a
 * pre-computed `RowView`, and memoized so a recycled cell that lands on the same
 * row does no work. The render is just JSX assembly (no string-building, no
 * parsing), which is what keeps a hard fling from outrunning the recycler.
 */
const ActivityFeedRow = memo(function ActivityFeedRow({
  view,
  first,
  last,
  t,
  theme,
}: {
  view: RowView;
  first: boolean;
  last: boolean;
  t: ReturnType<typeof useStrings>['t'];
  theme: ReturnType<typeof useTheme>;
}) {
  // The mockup's row: a round tile tinted by the kind of event, a headline
  // whose verb wears that kind's colour, then "what • amount • by whom" under
  // it, the clock time and a chevron at the end. The whole row is one button
  // that opens what the event is about.
  const undo = useUndoResplit(view.groupId ?? '');
  const tile = view.tintKey
    ? theme.tint[view.tintKey]
    : { bg: theme.color.surfaceMuted, ink: theme.color.textMuted };
  const verbColor =
    view.verbInk === 'negative'
      ? theme.color.negativeText
      : view.verbInk
        ? theme.tint[view.verbInk].ink
        : undefined;
  const muted = theme.color.textMuted;

  // The sub-line as one Text of spans, so it truncates as a single line and an
  // RTL reader gets the pieces in their own order. A dot between each piece.
  const pieces: React.ReactNode[] = [];
  if (view.groupName && view.showGroup) {
    // The cross-group feed leads with where it happened; one group's own feed
    // (opened from its hero) already says which group it is.
    pieces.push(
      <Text key="group" style={{ fontWeight: '700', color: theme.color.text }}>
        {view.groupName}
      </Text>,
    );
  }
  if (view.detail) pieces.push(<Text key="detail">{view.detail}</Text>);
  if (view.amountText) {
    pieces.push(
      view.prevAmountText ? (
        // "₹1,200 → ₹1,400": the arrow points the way the line reads.
        <Text key="amount">
          {`${view.prevAmountText} ${I18nManager.isRTL ? '←' : '→'} ${view.amountText}`}
        </Text>
      ) : view.amountStrike ? (
        // A deleted bill's amount is struck through in red: it no longer counts.
        <Text
          key="amount"
          style={{
            color: theme.color.negativeText,
            fontWeight: '700',
            textDecorationLine: 'line-through',
          }}
        >
          {view.amountText}
        </Text>
      ) : (
        <Text key="amount">{view.amountText}</Text>
      ),
    );
  }
  if (view.who) {
    pieces.push(<Text key="who">{t.activityFeed.by.replaceAll('{who}', view.who)}</Text>);
  }
  const subtitle = pieces.length ? (
    <Text numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: muted }}>
      {pieces.flatMap((piece, i) =>
        i === 0 ? [piece] : [<Text key={`dot${i}`}> • </Text>, piece],
      )}
    </Text>
  ) : undefined;

  return (
    <ListItem
      position={first && last ? 'only' : first ? 'first' : last ? 'last' : 'middle'}
      // One button per row: the whole sentence, then when.
      accessibilityLabel={`${view.label}, ${view.timestamp}`}
      onPress={view.unavailable ? undefined : () => router.push(view.href)}
      chevron={!view.unavailable}
      leading={
        <RowTile tint={tile.bg}>
          <GlyphIcon family={view.glyph.family} name={view.glyph.name} size={22} color={tile.ink} />
        </RowTile>
      }
      title={view.headline}
      richTitle={
        view.parts
          ? headlineParts(t.activityFeed.headline, view.parts.verb, view.parts.noun).map(
              (part, i) => (
                <Text
                  key={i}
                  style={part.verb && verbColor ? { color: verbColor, fontWeight: '700' } : null}
                >
                  {part.text}
                </Text>
              ),
            )
          : undefined
      }
      titleAccessory={
        view.archived ? (
          <Badge label={t.misc.archivedGroup} tone="neutral" />
        ) : view.unavailable ? (
          <Badge label={t.misc.unavailableGroup} tone="neutral" />
        ) : undefined
      }
      subtitle={subtitle}
      caption={view.timestamp}
      trailing={
        (view.undoBatchId && view.groupId) || undo.error || (view.restoreId && view.groupId) ? (
          <>
            {view.restoreId && view.groupId ? (
              <RestoreButton
                key={view.restoreId}
                groupId={view.groupId}
                expenseId={view.restoreId}
              />
            ) : null}
            {view.undoBatchId && view.groupId ? (
              <Button
                label={t.departedExpenses.undo}
                variant="secondary"
                disabled={undo.isPending}
                onPress={() => undo.mutate({ batchId: view.undoBatchId! })}
              />
            ) : null}
            {undo.error ? <MetaText>{undo.error.message}</MetaText> : null}
          </>
        ) : undefined
      }
    />
  );
});

/**
 * A day's header bar: "Today · Dec 7, 2026", how many events it holds, and a
 * chevron. Tapping folds the day away or opens it, so a long history reads as
 * a column of days rather than one endless list.
 */
function DayHeader({
  title,
  count,
  expanded,
  first,
  onToggle,
  hint,
  theme,
}: {
  title: string;
  count: string;
  expanded: boolean;
  first: boolean;
  onToggle: () => void;
  hint: string;
  theme: ReturnType<typeof useTheme>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${title}, ${count}`}
      accessibilityHint={hint}
      onPress={onToggle}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        minHeight: 44,
        paddingHorizontal: theme.spacing.md,
        marginTop: first ? theme.spacing.md : theme.spacing.sm,
        marginBottom: expanded ? theme.spacing.xs : 0,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.brandSoft,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: '700' }}>
        {title}
      </Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {count}
      </Text>
      {/* Up and down read the same either way round, so no RTL mirroring. */}
      <Ionicons
        name={expanded ? 'chevron-up' : 'chevron-down'}
        size={iconSize.sm}
        color={theme.color.textMuted}
      />
    </Pressable>
  );
}

/** Brings a deleted expense back, through the same restore the delete's Undo toast uses. */
function RestoreButton({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const { t } = useStrings();
  const toast = useToast();
  const restore = useRestoreExpense(groupId);
  // The feed only learns of the restore on the next sync; until then the button must not offer it twice.
  if (restore.isSuccess) return null;
  return (
    <Button
      label={t.expense.restore}
      variant="secondary"
      disabled={restore.isPending}
      onPress={() =>
        restore.mutate(expenseId, {
          onError: () => toast.show(t.expense.restoreFailed, 'negative'),
          onSuccess: () => toast.show(t.expense.restoredToast),
        })
      }
    />
  );
}

/** One small word of a row's meta line. */
function MetaText({ children, shrink = 1 }: { children: string; shrink?: number }) {
  const theme = useTheme();
  return (
    <Text
      numberOfLines={1}
      style={{ fontSize: 12, lineHeight: 16, color: theme.color.textMuted, flexShrink: shrink }}
    >
      {children}
    </Text>
  );
}

/** Home's photographs share one 2.25:1 frame. */
const PHOTO_W = 1440;
const PHOTO_H = 640;
/** The band's height below the status bar, and how far the sheet rides over it. */
const HERO_BODY = 112;
const SHEET_OVERLAP = 20;

function ActivityScreen() {
  const [adVisible, setAdVisible] = useState(false);
  const theme = useTheme();
  const pull = usePullRefresh();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const { session } = useAuth();
  const myProfileId = session?.user.id ?? null;
  const { blockedIds } = useBlockedUsers();

  // The feed is read straight from the mirror, so it is here offline and the
  // moment the screen opens; `hydrated` is the one wait — the first read of the
  // on-disk mirror at cold start, not a network call. If that read itself fails
  // (`status` goes to Error while still unhydrated), a retry re-runs it via
  // `flush`, so the screen offers a way out rather than a skeleton forever.
  const { hydrated: mirrorHydrated, deferredLoaded, status, flush } = useSync();
  // The feed reads activity_log, one of the deferred tables.
  const hydrated = mirrorHydrated && deferredLoaded;
  // The feed is built once the slide-in has finished, not during it: building
  // it walks the whole local history, and doing that on the push's frames made
  // the slide stall halfway and then jump. Until then the skeleton shows.
  const settled = useTransitionSettled();
  const feed = useRecentActivity(myProfileId, settled);
  // Opened from a group's hero, the feed is that group's alone.
  const params = useLocalSearchParams<{ group?: string }>();
  const onlyGroup = typeof params.group === 'string' && params.group ? params.group : null;
  // Looking at the whole feed reads everything in it, so the dashboard bell's
  // dot goes out — up to the newest row here or now, whichever is later, so a
  // server clock a little ahead of the phone's cannot leave it lit. Re-marked
  // as rows arrive while the screen is open. One group's slice of the feed
  // (opened from a group's hero) is not the whole of it, so it leaves the dot.
  useFocusEffect(
    useCallback(() => {
      if (onlyGroup) return;
      const newest = feed[0] ? Date.parse(String(feed[0].created_at)) || 0 : 0;
      markActivitySeen(Math.max(Date.now(), newest));
    }, [feed, onlyGroup]),
  );
  // That one group's slice does count as reading that group, though: its
  // unread dot on Home and Groups goes out, as if the group had been opened.
  useMarkGroupSeen(onlyGroup);
  const allEntries = useMemo(
    () => (onlyGroup ? feed.filter((entry) => entry.group_id === onlyGroup) : feed),
    [feed, onlyGroup],
  );
  // Whether the account has any live group at all — decides the empty-state's
  // next step. A brand-new account with nothing starts a group; an account that
  // has groups but no activity yet wants to add an expense, not make another
  // group. `materialiseGroups` already hides archived trips, so an account left
  // with only archived groups is treated as having none — start-a-group is still
  // the right nudge there.
  const groups = useGroups().data;
  const hasGroups = groups.length > 0;
  const shownGroup = onlyGroup ? groups.find((g) => g.id === onlyGroup) : undefined;

  // Filtering a long feed to a date span. The whole history is on the phone, so
  // this is a pure client-side cut — no fetch. `range` is the committed filter
  // (null = the full feed); `filterOpen` toggles the range-picker sheet.
  const [range, setRange] = useState<DateRange | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  // The feed's own start and end, in the phone's timezone. Clamps the picker so
  // a day outside the activity's span cannot be chosen. Null when the feed is
  // empty — there is then nothing to filter and no button to offer.
  const span = useMemo(() => activityDateSpan(allEntries), [allEntries]);

  // The rows actually shown: the whole feed, or the slice inside the range.
  const visibleEntries = useMemo(() => {
    return range ? filterByDayRange(allEntries, range.start, range.end) : allEntries;
  }, [allEntries, range]);

  // The kind chips (All / Added / Edited / Deleted / Split) narrow what the
  // date range left. Counted on the date-cut feed, so a chip's number is what
  // tapping it will show.
  const [kindFilter, setKindFilter] = useState<ActivityFilter>('all');
  const counts = useMemo(() => countByFilter(visibleEntries), [visibleEntries]);
  const shownEntries = useMemo(
    () =>
      kindFilter === 'all'
        ? visibleEntries
        : visibleEntries.filter((entry) => matchesFilter(entry.verb, kindFilter)),
    [visibleEntries, kindFilter],
  );
  // Days the reader folded or opened by hand, by day key. Untouched days follow
  // `isDayExpanded`'s default: the newest two open, older ones folded.
  const [dayOverrides, setDayOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const toggleDay = useCallback(
    (day: string, open: boolean) => setDayOverrides((prev) => ({ ...prev, [day]: open })),
    [],
  );

  // One clock formatter for the whole feed, rebuilt only when the locale
  // changes — handed to `toRowView` so no `Intl.DateTimeFormat` is ever built
  // per row. Declared before the list so the build below can use it.
  const clock = useMemo(
    () => new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }),
    [locale],
  );
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);

  // The whole history is already on the phone (the mirror), so there is no page
  // to fetch — the list is fully known. `FlashList` virtualizes it: only the
  // rows near the viewport are mounted, and they recycle as the feed scrolls, so
  // a heavy account's memory and mount cost stay bounded no matter how far back
  // it goes. FlashList has no sections, so the day cut is flattened into `header`
  // items that scroll inline with their rows (like the group ledger's months).
  //
  // Each row's display is pre-computed here via `toRowView` so a recycled cell
  // mounts with no work. This whole pass only reruns when the data, filter or
  // locale changes — never on scroll — so the up-front cost is paid off-fling.
  const groupTagLabels = useGroupTypeTagLabels();
  const adHandle = useAdPlan('activity', {
    rowCount: shownEntries.length,
    listKey: onlyGroup ? String(onlyGroup) : '',
    surfaceState: { sheetOpen: filterOpen },
  });
  const adPlan = adHandle.plan;
  const adSlotsKey = adPlan.slots.join(',');
  const listData = useMemo(() => {
    const ctx: RowContext = {
      locale,
      t,
      myProfileId,
      blockedIds,
      clock,
      labels: activityLabels(locale, t.activityScreen, {
        trip: t.extras.typeTrip,
        home: t.extras.typeHome,
        couple: t.extras.typeCouple,
        event: t.extras.typeEvent,
        friends: t.extras.typeFriends,
        other: t.extras.typeOther,
      }),
      labelForBuiltin: (id) => (t.categories as Record<string, string | undefined>)[id],
      groupTagLabels,
      groupCurrencies: new Map(groups.map((group) => [group.id, group.default_currency ?? ''])),
      scoped: !!onlyGroup,
      restorable: restorableDeletes(allEntries),
      // From the whole feed, not the cut: the bill's previous figure may sit
      // outside the picked dates or under another chip.
      previous: previousAmounts(allEntries),
    };
    const rows: FeedRow[] = [];
    groupByDay(shownEntries).forEach((section, dayIndex) => {
      const expanded = isDayExpanded(dayIndex, dayOverrides[section.key]);
      rows.push({
        kind: 'header',
        key: `day-${section.key}`,
        day: section.key,
        title: dayTitle(locale, section.entries[0]!.created_at),
        count: plural(locale, section.entries.length, t.activityFeed.dayCount),
        expanded,
      });
      // A folded day is just its bar: its rows are not in the list at all, so
      // FlashList never lays them out.
      if (!expanded) return;
      section.entries.forEach((entry, index) => {
        rows.push({
          kind: 'row',
          key: entry.id,
          firstOfDay: index === 0,
          lastOfDay: index === section.entries.length - 1,
          view: toRowView(entry, ctx),
        });
      });
    });
    return placeSlots(rows, adPlan.slots, undefined, undefined, adHandle.minGap) as FeedRow[];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adPlan.slots is the only part of the plan used
  }, [
    shownEntries,
    allEntries,
    dayOverrides,
    locale,
    t,
    myProfileId,
    blockedIds,
    clock,
    groupTagLabels,
    groups,
    onlyGroup,
    adSlotsKey,
  ]);

  // The active range worded for the chip: one date when start and end share a
  // day, "start – end" otherwise. Formatted in the current locale.
  const showDay = (value: Date): string =>
    value.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const sameDay = (a: Date, b: Date): boolean =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const rangeLabel = range
    ? sameDay(range.start, range.end)
      ? showDay(range.start)
      : `${showDay(range.start)} – ${showDay(range.end)}`
    : '';

  // Home's scene, with white ink over the same top scrim at every hour.
  const hero = useHomeHero();
  useHeroStatusBar('light');
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const photoH = insets.top + HERO_BODY;
  // `cover` by hand, anchored to the bottom, as Home's hero does.
  const scale = Math.max(windowWidth / PHOTO_W, photoH / PHOTO_H);
  const heroInk = '#FFFFFF';
  const goBack = useGoBack('/');
  const circle = (
    label: string,
    onPress: () => void,
    children: React.ReactNode,
    tinted = false,
  ) => (
    <Pressable
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tinted ? theme.color.brandSoft : 'rgba(255,255,255,0.92)',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {children}
    </Pressable>
  );

  const heroBand = (
    <View style={{ height: photoH }}>
      <Image
        source={HOME_HERO_PHOTOS[hero]}
        accessibilityIgnoresInvertColors
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={{
          position: 'absolute',
          width: PHOTO_W * scale,
          height: PHOTO_H * scale,
          left: (windowWidth - PHOTO_W * scale) / 2,
          top: photoH - PHOTO_H * scale,
        }}
      />
      <LinearGradient
        pointerEvents="none"
        colors={scrimColorsFor(hero)}
        locations={HERO_SCRIM_LOCATIONS}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: photoH * 0.7 }}
      />
      <Row
        style={{
          paddingTop: insets.top + theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          alignItems: 'center',
          gap: theme.spacing.md,
        }}
      >
        {/* Activity is pushed, so it carries its own way back — mirrored with
            the writing direction, the same as `groups.tsx`'s header. */}
        {circle(
          t.common.back,
          goBack,
          <Ionicons name={directionalIcon('chevron-back')} size={iconSize.lg} color="#1B1840" />,
        )}
        <View style={{ flex: 1 }}>
          {shownGroup ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
              <GroupMark emoji={shownGroup.cover_emoji} size={24} color={heroInk} />
              <Text
                numberOfLines={1}
                style={{
                  flexShrink: 1,
                  fontSize: 24,
                  lineHeight: 30,
                  fontWeight: '800',
                  color: heroInk,
                  ...HERO_TEXT_SHADOW,
                }}
              >
                {shownGroup.name}
              </Text>
            </Row>
          ) : (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 24,
                lineHeight: 30,
                fontWeight: '800',
                color: heroInk,
                ...HERO_TEXT_SHADOW,
              }}
            >
              {t.activity}
            </Text>
          )}
          <Text
            numberOfLines={1}
            style={{ fontSize: 13, lineHeight: 18, color: heroInk, ...HERO_TEXT_SHADOW }}
          >
            {shownGroup ? t.activity : t.activityScreen.subtitle}
          </Text>
        </View>
        {/* A long feed is easier to read a day or a span at a time — the
            calendar opens a range picker clamped to the feed's own start and
            end. A filled glyph in the brand tint marks an active range. */}
        {span
          ? circle(
              t.activityFilter.open,
              () => setFilterOpen(true),
              <Ionicons
                name={range ? 'calendar' : 'calendar-outline'}
                size={iconSize.lg}
                color={range ? theme.color.brand : '#1B1840'}
              />,
              !!range,
            )
          : null}
      </Row>
    </View>
  );

  // The list sheet: rounded top corners riding up over the band's foot.
  const sheetStyle = {
    flex: 1,
    marginTop: -SHEET_OVERLAP,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: theme.color.bg,
    overflow: 'hidden' as const,
  };

  const header = (
    <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.lg }}>
      {/* The active range as a clearable pill: tap the body to adjust it, the ✕
          to drop back to the full feed. Visible state so a narrowed feed never
          looks like a short one. */}
      {range ? (
        <Row>
          <Row
            style={{
              alignItems: 'center',
              gap: theme.spacing.xs,
              paddingLeft: theme.spacing.md,
              paddingRight: theme.spacing.xs,
              paddingVertical: 4,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t.activityFilter.open}: ${rangeLabel}`}
              onPress={() => setFilterOpen(true)}
              style={({ pressed }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.xs,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name="calendar" size={iconSize.sm} color={theme.color.brand} />
              <Text variant="caption" style={{ color: theme.color.brand }}>
                {rangeLabel}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t.activityFilter.clearFilter}
              onPress={() => setRange(null)}
              hitSlop={8}
              style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
            >
              <Ionicons name="close-circle" size={iconSize.md} color={theme.color.brand} />
            </Pressable>
          </Row>
        </Row>
      ) : null}
      {/* The kind chips, each with its count. Shown once there is anything to
          sort, and kept while a chip is on so the way back to All never
          disappears with the rows. The row scrolls sideways when the chips
          outgrow the screen; the chosen one is scrolled into view. */}
      {visibleEntries.length > 0 || kindFilter !== 'all' ? (
        <ChipRow
          variant="brand"
          value={kindFilter}
          onChange={setKindFilter}
          options={ACTIVITY_FILTERS.map((filter) => ({
            value: filter,
            label: t.activityFeed.chipCount
              .replaceAll('{label}', t.activityFeed[filter])
              .replaceAll('{n}', numbers.format(counts[filter])),
            icon:
              filter === 'all'
                ? undefined
                : (color: string) => (
                    <Ionicons name={CHIP_ICON[filter]} size={iconSize.sm} color={color} />
                  ),
          }))}
        />
      ) : null}
    </View>
  );

  // The states the feed can be in when there are no rows to show — mounted as
  // the list's empty component so the header, pull-to-refresh and centred layout
  // all still apply exactly as with a feed present.
  const empty =
    !hydrated || !settled ? (
      hydrated === false && status === SyncStatus.Error ? (
        // The mirror read itself failed (a corrupt or unreadable local DB). Rare,
        // but without this branch the skeleton would sit forever — so offer a
        // retry, which re-runs hydration through a flush.
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <EmptyState
            title={t.loadError}
            body={t.loadErrorBody}
            icon={
              <Ionicons
                name="cloud-offline-outline"
                size={iconSize.xxl}
                color={theme.color.brand}
              />
            }
            action={<Button label={t.retry} variant="secondary" onPress={() => void flush()} />}
          />
        </View>
      ) : (
        // The ordinary wait: the first read of the on-disk mirror at cold start.
        // An empty feed after it lands is "nothing yet", not "failed".
        <FeedSkeleton />
      )
    ) : kindFilter !== 'all' ? (
      // A chip is on and nothing of its kind is here: the way out is All.
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <EmptyState
          title={t.activityFeed.noneTitle}
          body={t.activityFeed.noneBody}
          icon={<Ionicons name="pulse-outline" size={iconSize.xxl} color={theme.color.brand} />}
          action={
            <Button
              label={t.activityFeed.showAll}
              variant="secondary"
              onPress={() => setKindFilter('all')}
            />
          }
        />
      </View>
    ) : range ? (
      // A range is in force and nothing fell in it — distinct from "nothing yet",
      // and the way out is to widen or clear the filter, not to start a group.
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <EmptyState
          title={t.activityFilter.noneTitle}
          body={t.activityFilter.noneBody}
          icon={<Ionicons name="calendar-outline" size={iconSize.xxl} color={theme.color.brand} />}
          action={
            <Button
              label={t.activityFilter.clear}
              variant="secondary"
              onPress={() => setRange(null)}
            />
          }
        />
      </View>
    ) : (
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <ActivityEmptyIllustration height={170} />
        <EmptyState
          title={t.nothingYet}
          body={t.tabs.activityEmptyBody}
          action={
            onlyGroup || hasGroups ? (
              // Two ways in, stacked: type it, or say it. Inside one group both
              // land in that group; from Home they ask which.
              <View style={{ alignSelf: 'stretch', gap: theme.spacing.md }}>
                <Button
                  label={t.addExpense}
                  size="lg"
                  fullWidth
                  icon={<Ionicons name="add" size={iconSize.md} color={theme.color.onBrand} />}
                  onPress={() =>
                    onlyGroup
                      ? router.push(`/group/${onlyGroup}/add-expense`)
                      : router.push('/capture')
                  }
                />
                <Button
                  label={t.activityFeed.addWithVoice}
                  variant="secondary"
                  size="lg"
                  fullWidth
                  icon={
                    <Ionicons name="mic-outline" size={iconSize.md} color={theme.color.brand} />
                  }
                  onPress={() =>
                    router.push(
                      onlyGroup ? { pathname: '/voice', params: { group: onlyGroup } } : '/voice',
                    )
                  }
                />
              </View>
            ) : (
              <Button label={t.newGroup} onPress={() => router.push('/new-group')} />
            )
          }
        />
      </View>
    );

  // The range picker, over the feed. Rendered only when open and only when there
  // is a span to clamp to, so it can seed the picker from real dates.
  const picker =
    filterOpen && span ? (
      <ActivityDateFilter
        earliest={span.earliest}
        latest={span.latest}
        locale={locale}
        initial={range}
        onApply={setRange}
        onClear={() => setRange(null)}
        onClose={() => setFilterOpen(false)}
      />
    ) : null;

  // With no rows, FlashList's empty slot renders inside an unbounded scroll view,
  // so a `flex: 1` centre is meaningless there — the header and the centred empty
  // state are laid out directly instead, keeping the same padding the feed uses.
  if (listData.length === 0) {
    return (
      <Screen edges={[]}>
        {heroBand}
        {/* The same bottom clearance the feed's rows get. Without it this box
            runs on underneath the tab bar, and centring inside it puts the
            artwork below the middle of the part you can actually see — the
            further down the screen, the more of the box is hidden. */}
        <View
          style={[sheetStyle, { paddingHorizontal: theme.spacing.xl, paddingBottom: clearance }]}
        >
          {header}
          {empty}
        </View>
        {picker}
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      {heroBand}
      {/* A feed broken into days: each event is an icon in a soft tile, the
          sentence beside it and the actor/group/time beneath. The day headings
          are what make a long feed skimmable — without them every row had to be
          read to place it in time. */}
      <View style={sheetStyle}>
        {/* The filters are a fixed sibling above the feed, so only the rows
            scroll under them. Padded to line up with the feed rows below. */}
        <View style={{ paddingHorizontal: theme.spacing.lg }}>{header}</View>
        <FlashList
          // Sort, filter and search swap rows under a scrolled list; FlashList v2's
          // default anchoring then chases a row and scrolls the screen away.
          maintainVisibleContentPosition={{ disabled: true }}
          data={listData}
          // Too short for a native slot: one inline banner at the foot instead.
          ListFooterComponent={
            adPlan.footerBanner ? (
              <AdSlot
                handle={adHandle}
                format="inline_banner"
                slot={0}
                style={{ marginVertical: theme.spacing.lg }}
              />
            ) : null
          }
          onViewableItemsChanged={({ viewableItems }) =>
            setAdVisible(
              (seen) =>
                seen ||
                viewableItems.some(({ index }) => {
                  const slot = listData.findIndex((row) => row.kind === 'ad');
                  return slot >= 0 && index !== null && index >= slot - 1;
                }),
            )
          }
          // The row text is locale-formatted and the row's colours come from the
          // theme, so a language or light/dark switch has to re-run renderItem
          // even though the data array is unchanged.
          extraData={`${locale}|${theme.scheme}|${adVisible}`}
          keyExtractor={(item) => item.key}
          // Day headings and event rows are structurally different subtrees;
          // typing them lets FlashList recycle like with like.
          getItemType={(item) => item.kind}
          // Render well beyond the viewport so a fast fling never outruns
          // recycling into blank rows (default 250px clears in a frame).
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
          renderItem={({ item, index }) =>
            item.kind === 'ad' ? (
              <AdSlot
                handle={adHandle}
                format="native"
                slot={item.slot}
                visible={adVisible}
                rowGap={theme.spacing.sm}
                precedingGap={theme.spacing.sm}
              />
            ) : item.kind === 'header' ? (
              <DayHeader
                title={item.title}
                count={item.count}
                expanded={item.expanded}
                first={index === 0}
                hint={t.activityFeed.dayToggleHint}
                onToggle={() => toggleDay(item.day, !item.expanded)}
                theme={theme}
              />
            ) : (
              // A day's rows draw one card between them under its header bar.
              <ActivityFeedRow
                view={item.view}
                first={item.firstOfDay}
                last={item.lastOfDay}
                t={t}
                theme={theme}
              />
            )
          }
        />
      </View>
      {picker}
    </Screen>
  );
}

export default withScenic(ActivityScreen);
