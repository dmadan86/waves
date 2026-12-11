import { withScenic } from '@/components/ScenicScope';
import { activityLabels, resplitActivityLabel } from '@/data/activityLabels';
import { AdSlot } from '@/components/AdSlot';
import { placeSlots } from '@/lib/adPlanPure';
import { useAdPlan } from '@/lib/useAdPlan';
import { memo, useCallback, useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { type Href, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { I18nManager, Pressable, RefreshControl, View, type ViewStyle } from 'react-native';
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
  usePressWash,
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
} from '@/data/activity';
import { actorName } from '@/data/types';
import { GroupMark } from '@/components/GroupMark';
import { PersonAvatar } from '@/components/PersonAvatar';
import { PlainHeader } from '@/components/standard';
import { useBlockedUsers } from '@/data/blocked';
import { ActivityDateFilter, type DateRange } from '@/components/ActivityDateFilter';
import { FeedSkeleton } from '@/components/Skeletons';
import { ActivityEmptyIllustration } from '@/components/ActivityEmptyIllustration';
import { useTransitionSettled } from '@/lib/useTransitionSettled';
import { markActivitySeen } from '@/lib/activitySeen';
import { activityCategory, activityTileGlyph, type GlyphFamily } from '@/lib/activityRowPure';
import {
  ACTIVITY_FILTERS,
  activityKind,
  type ActivityFilter,
  type ActivityKind,
  countByFilter,
  dayTitle,
  feedDays,
  headlineParts,
  isDayExpanded,
  memberChange,
  previousAmounts,
  priorFigures,
  type PriorFigures,
  rowAmount,
} from '@/lib/activityFilterPure';
import { useMarkGroupSeen } from '@/lib/useGroupUnread';
import { useGroups, useRecentActivity, type RecentActivityRow } from '@/data/hooks';
import { plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { router, useGoBack } from '@/lib/navigation';
import { usePullRefresh } from '@/lib/pullRefresh';
import { SyncStatus, useSync } from '@/sync';
import { formatDayShort, formatTime } from '@/lib/dates/format';

// The day-grouped feed flattened for FlashList, which has no section API: a
// `header` item per day, then that day's `entry` rows. Headers scroll inline
// with their rows (not pinned — sticky headers on this long, variable-height
// feed left blank gaps and misaligned on a fast fling). `firstOfDay` and
// `lastOfDay` shape the day's rows into one timeline card under its header bar.
//
// A row carries a fully pre-computed `RowView`, not the raw entry: the localized
// sentence, actor, group label, clock time, pill and formatted amounts are all
// resolved once when the list is built (see `toRowView`), never per render. On a
// fast fling FlashList recycles a cell onto a new row constantly, so the mount
// has to be near-free — recomputing all of that per mount is what let a hard
// fling outrun the recycler into a blank screen.

/** The colour family of a row's status pill. */
type PillTone = 'added' | 'edited' | 'deleted' | 'split' | 'member' | 'removed';

type RowView = {
  href: Href;
  /** The whole event as one sentence — the spoken (screen-reader) label. */
  label: string;
  /** The first line: who did it ("You" for the reader), or the event itself when nobody did. */
  name: string;
  /** The face beside the row; null for an auto-event, which wears its glyph instead. */
  avatar: { name: string; url: string | null; ghost: boolean } | null;
  /** The status pill after the name: "+ Added", "Deleted", "Re-split expenses". */
  pill: { label: string; icon: keyof typeof Ionicons.glyphMap | null; tone: PillTone } | null;
  /** The second line: "Expense · Lunch · Goa trip", or the event's own sentence. */
  meta: string;
  /** The small tile leading the second line: the bill's category, else the event's glyph. */
  metaGlyph: { family: GlyphFamily; name: string; tint: TintName | null } | null;
  /** The glyph drawn in the avatar's place when nobody did the event. */
  glyph: { family: GlyphFamily; name: string; tint: TintName | null };
  /** The group's name, shown consistently across activity kinds. */
  groupName: string | null;
  /** The cross-group feed names the group; one group's own feed does not. */
  showGroup: boolean;
  timestamp: string;
  /** The bill's amount, formatted once and isolated so it keeps its order in an RTL line. */
  amountText: string | null;
  /** What an edit changed the amount FROM, formatted the same way; null when it did not move. */
  prevAmountText: string | null;
  amountStrike: boolean;
  /** A deleted bill: the row sits on a light red wash. */
  deleted: boolean;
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
  labels: ActivityLabels;
  labelForBuiltin: (id: string) => string | undefined;
  groupCurrencies: ReadonlyMap<string, string>;
  /** Opened from one group: the group's name is redundant on every row. */
  scoped: boolean;
  /** What each edit changed the amount from, by edit row id. */
  previous: ReadonlyMap<string, string>;
  /** What each deleted bill last looked like, by delete row id. */
  prior: ReadonlyMap<string, PriorFigures>;
};

/** Left-to-right isolate: an amount keeps its digit order inside an Arabic line. */
const LRI = '\u2066';
const PDI = '\u2069';

/** The pill of each chip kind, and the chip's own leading glyph. */
const KIND_ICON: Record<ActivityKind, keyof typeof Ionicons.glyphMap> = {
  added: 'add',
  edited: 'pencil',
  deleted: 'trash-outline',
  split: 'swap-horizontal',
};

/** Width of the timeline gutter, with its line and hollow dot. */
const RAIL = 28;
const AVATAR = 44;

/** A theme colour at a fraction of its strength, for a wash under its own ink. */
function wash(hex: string, alpha: number): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return hex;
  const a = Math.round(Math.min(1, Math.max(0, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}

/** Minor units as a display amount, wrapped in an LTR isolate; null when it will not parse. */
function moneyText(minor: bigint, currency: string, locale: string): string | null {
  try {
    const shown = formatMoney(money(minor < 0n ? -minor : minor, currency as never), {
      locale,
      trimZeros: true,
    });
    return `${LRI}${shown}${PDI}`;
  } catch {
    return null;
  }
}

/**
 * The meta tag of a row in one group's own feed, where the group's name says
 * nothing: the expense's description ("petrol"), else its category, else none.
 */
function scopedTag(
  description: string,
  category: ReturnType<typeof activityCategory>,
): { label: string } | null {
  const text = description.trim();
  if (text) return { label: text };
  return category ? { label: category.label } : null;
}

// Resolve everything a row shows, once, at list-build time. `describeActivity`
// is called once for the spoken label; the visible lines use the lighter
// `activityHeadline`.
function toRowView(entry: RecentActivityRow, ctx: RowContext): RowView {
  const g = entry.group;
  const f = ctx.t.activityFeed;
  const prior = entry.verb === 'deleted' ? ctx.prior.get(entry.id) : undefined;
  const description =
    typeof entry.payload.description === 'string' && entry.payload.description.trim()
      ? entry.payload.description
      : (prior?.description ?? '');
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
  const tag: { label: string } | null = ctx.scoped
    ? scopedTag(description, category)
    : category
      ? { label: category.label }
      : null;
  const groupName = g?.name?.trim() || null;
  const showGroup = !ctx.scoped;

  // Who did it: "You" for the reader, a blocked or since-left actor through
  // actorName. Nobody did an auto-event, so it carries no actor and no face.
  const actor = entry.actor;
  const blocked = !!actor?.profile_id && !!ctx.blockedIds?.has(actor.profile_id);
  const who = actor ? actorName(actor, ctx.myProfileId, ctx.blockedIds, ctx.t.misc.someone) : null;
  const avatar: RowView['avatar'] = actor
    ? {
        // The face keeps the person's own initials even where the name reads "You".
        name: blocked
          ? (who ?? ctx.t.misc.someone)
          : actor.profile?.display_name?.trim() || actor.ghost_name?.trim() || who || '',
        url: blocked ? null : (actor.profile?.avatar_url ?? null),
        ghost: !actor.profile_id,
      }
    : null;

  // The status pill and what the second line says. A bill added / edited /
  // deleted reads "Expense · <what> · <group>" under a one-word pill; a re-split
  // or a member change keeps its own sentence under a "<verb> <noun>" pill.
  const kind = activityKind(entry.verb);
  const member = memberChange(entry.verb);
  const twoWord = (verb: string, noun: string) =>
    headlineParts(f.headline, verb, noun)
      .map((p) => p.text)
      .join('');
  let pill: RowView['pill'] = null;
  let pieces: string[];
  if (kind === 'split') {
    const words =
      entry.verb === 'resplit'
        ? twoWord(f.verbResplit, f.nounExpenses)
        : entry.verb === 'resplit_undone'
          ? twoWord(f.verbUndid, f.nounResplit)
          : twoWord(f.verbSplit, f.nounExpense);
    pill = { label: words, icon: KIND_ICON.split, tone: 'split' };
    pieces = [plainHeadline];
  } else if (kind) {
    pill = {
      label: kind === 'added' ? f.verbAdded : kind === 'edited' ? f.verbEdited : f.verbDeleted,
      icon: KIND_ICON[kind],
      tone: kind,
    };
    // An offline-sync conflict has no bill name worth leading with; its own
    // "Edit replaced" line says what it is.
    pieces =
      entry.verb === 'superseded'
        ? [plainHeadline]
        : [f.rowExpense, description.trim() || category?.label || ctx.t.activityScreen.anExpense];
  } else if (member) {
    pill = {
      label: twoWord(member === 'added' ? f.verbAdded : f.verbRemoved, f.nounMember),
      icon: member === 'added' ? 'person-add-outline' : 'person-remove-outline',
      tone: member === 'added' ? 'member' : 'removed',
    };
    pieces = [plainHeadline];
  } else {
    // Every other event keeps the one-line wording the feed has always used,
    // naming its category only when the sentence doesn't already.
    pieces = [plainHeadline];
    if (tag && !plainHeadline.includes(tag.label)) pieces.push(tag.label);
  }
  if (groupName && showGroup) pieces.push(groupName);
  // With nobody to name, the event's sentence is the first line instead.
  const name = who ?? plainHeadline;
  if (!who && pieces[0] === plainHeadline) pieces.shift();

  const amount = rowAmount(
    entry,
    ctx.groupCurrencies.get(entry.group_id) || undefined,
    ctx.previous,
    ctx.prior,
  );
  const amountText = amount ? moneyText(amount.amount, amount.currency, ctx.locale) : null;
  const prevAmountText =
    amount?.previous != null ? moneyText(amount.previous, amount.currency, ctx.locale) : null;

  const deleted = entry.verb === 'deleted';
  const spoken =
    resplit ??
    describeActivity(entry, ctx.myProfileId, ctx.blockedIds, ctx.t.misc.someone, ctx.labels);

  return {
    href: activityTarget(entry) as Href,
    label: amountText ? `${spoken}, ${amountText}` : spoken,
    name,
    avatar,
    pill,
    meta: pieces.join(' · '),
    // The design's deleted row carries no tile: the pill and the struck amount say it.
    metaGlyph: deleted
      ? null
      : category
        ? category.glyph
        : actor
          ? { family: glyph.family, name: glyph.name, tint: glyph.tint }
          : null,
    glyph: { family: glyph.family, name: glyph.name, tint: glyph.tint },
    groupName,
    showGroup,
    // The clock time alone: the day header above each card already places the day.
    timestamp: formatTime(String(entry.created_at), ctx.locale),
    amountText,
    prevAmountText,
    amountStrike: !!amount?.strike,
    deleted,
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

/** A pill's ink and fill, from the theme so light and dark both follow it. */
function pillColours(tone: PillTone, theme: ReturnType<typeof useTheme>) {
  switch (tone) {
    case 'added':
      return { ink: theme.color.incomeText, bg: wash(theme.color.incomeText, 0.12) };
    case 'deleted':
    case 'removed':
      return { ink: theme.color.negativeText, bg: wash(theme.color.negativeText, 0.12) };
    case 'edited':
      return { ink: theme.tint.peach.ink, bg: theme.tint.peach.bg };
    case 'split':
    case 'member':
      return { ink: theme.tint.sky.ink, bg: theme.tint.sky.bg };
  }
}

/**
 * One row of the timeline — purely presentational over a pre-computed
 * `RowView`, and memoized so a recycled cell that lands on the same row does
 * no work. The render is just JSX assembly (no string-building, no parsing),
 * which is what keeps a hard fling from outrunning the recycler.
 *
 * The rail on the start side carries a thin line and a hollow dot per event;
 * then the face, the name with its status pill, "Expense · what · group"
 * under it, and at the end the time over the amount and a chevron. The whole
 * row is one button that opens what the event is about.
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
  const press = usePressWash();
  const muted = theme.color.textMuted;
  const pill = view.pill ? pillColours(view.pill.tone, theme) : null;
  const glyphTint = view.glyph.tint
    ? theme.tint[view.glyph.tint]
    : { bg: theme.color.surfaceMuted, ink: muted };
  const metaTint = view.metaGlyph?.tint
    ? theme.tint[view.metaGlyph.tint]
    : { bg: theme.color.surfaceMuted, ink: muted };

  const card: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'stretch',
    backgroundColor: theme.color.surface,
    paddingEnd: theme.spacing.xs,
    borderTopLeftRadius: first ? theme.radius.lg : 0,
    borderTopRightRadius: first ? theme.radius.lg : 0,
    borderBottomLeftRadius: last ? theme.radius.lg : 0,
    borderBottomRightRadius: last ? theme.radius.lg : 0,
    overflow: 'hidden',
  };
  const line: ViewStyle = {
    position: 'absolute',
    top: first ? '50%' : 0,
    bottom: last ? '50%' : 0,
    width: 1,
    backgroundColor: theme.color.border,
  };
  const dot: ViewStyle = {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: theme.color.textFaint,
    backgroundColor: theme.color.surface,
  };
  const separator: ViewStyle = {
    position: 'absolute',
    top: 0,
    start: RAIL + AVATAR,
    end: 0,
    height: 1,
    backgroundColor: theme.color.border,
  };
  const body: ViewStyle = {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    marginStart: theme.spacing.sm,
    marginVertical: theme.spacing.xs,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.radius.md,
    backgroundColor: view.deleted ? wash(theme.color.negativeText, 0.07) : undefined,
  };
  const faceless: ViewStyle = {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: glyphTint.bg,
  };
  const tile: ViewStyle = {
    width: 22,
    height: 22,
    borderRadius: theme.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: metaTint.bg,
  };
  const pillStyle: ViewStyle = {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 2,
    borderRadius: theme.radius.pill,
    backgroundColor: pill?.bg,
    flexShrink: 1,
  };
  const divider: ViewStyle = {
    width: 1,
    alignSelf: 'stretch',
    marginHorizontal: theme.spacing.sm,
    backgroundColor: theme.color.border,
  };

  return (
    <Pressable
      accessibilityRole="button"
      // One button per row: the whole sentence, the amount, then when.
      accessibilityLabel={`${view.label}, ${view.timestamp}`}
      onPress={view.unavailable ? undefined : () => router.push(view.href)}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      style={card}
    >
      {press.wash}
      {first ? null : <View style={separator} />}
      <View style={{ width: RAIL, alignItems: 'center', justifyContent: 'center' }}>
        <View style={line} />
        <View style={dot} />
      </View>
      <View style={{ justifyContent: 'center' }}>
        {view.avatar ? (
          <PersonAvatar
            name={view.avatar.name}
            avatarUrl={view.avatar.url}
            ghost={view.avatar.ghost}
            size={AVATAR}
          />
        ) : (
          <View style={faceless}>
            <GlyphIcon
              family={view.glyph.family}
              name={view.glyph.name}
              size={20}
              color={glyphTint.ink}
            />
          </View>
        )}
      </View>
      <View style={body}>
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <Text
              numberOfLines={1}
              style={{ flexShrink: 1, fontSize: 16, lineHeight: 21, fontWeight: '700' }}
            >
              {view.name}
            </Text>
            {view.pill && pill ? (
              <View style={pillStyle}>
                {view.pill.icon ? (
                  <Ionicons name={view.pill.icon} size={13} color={pill.ink} />
                ) : null}
                <Text
                  numberOfLines={1}
                  style={{ fontSize: 12, lineHeight: 16, fontWeight: '700', color: pill.ink }}
                >
                  {view.pill.label}
                </Text>
              </View>
            ) : null}
            {view.archived ? (
              <Badge label={t.misc.archivedGroup} tone="neutral" />
            ) : view.unavailable ? (
              <Badge label={t.misc.unavailableGroup} tone="neutral" />
            ) : null}
          </Row>
          {view.meta ? (
            <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
              {view.metaGlyph ? (
                <View style={tile}>
                  <GlyphIcon
                    family={view.metaGlyph.family}
                    name={view.metaGlyph.name}
                    size={14}
                    color={metaTint.ink}
                  />
                </View>
              ) : null}
              <Text
                numberOfLines={1}
                style={{ flex: 1, fontSize: 13, lineHeight: 18, color: muted }}
              >
                {view.meta}
              </Text>
            </Row>
          ) : null}
        </View>
        <View style={divider} />
        <View style={{ alignItems: 'flex-end', justifyContent: 'center', maxWidth: '42%' }}>
          <Text numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: muted }}>
            {view.timestamp}
          </Text>
          {view.amountText ? (
            <Text
              numberOfLines={1}
              style={{
                fontSize: 16,
                lineHeight: 21,
                fontWeight: '800',
                // A deleted bill's amount is struck through in red: it no longer counts.
                ...(view.amountStrike
                  ? { color: theme.color.negativeText, textDecorationLine: 'line-through' }
                  : null),
              }}
            >
              {view.prevAmountText
                ? // "₹1,200 → ₹1,400": the arrow points the way the line reads.
                  `${view.prevAmountText} ${I18nManager.isRTL ? '←' : '→'} ${view.amountText}`
                : view.amountText}
            </Text>
          ) : null}
        </View>
        {view.unavailable ? null : (
          <Ionicons
            name={directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={muted}
            style={{ marginStart: theme.spacing.xs }}
          />
        )}
      </View>
    </Pressable>
  );
});

/**
 * A day's header card: a calendar glyph, "Today · Dec 7, 2026", how many
 * events it holds, and a chevron. Tapping folds the day away or opens it, so a
 * long history reads as a column of days rather than one endless list.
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
  const press = usePressWash();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${title}, ${count}`}
      accessibilityHint={hint}
      onPress={onToggle}
      onPressIn={press.handlers.onPressIn}
      onPressOut={press.handlers.onPressOut}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        minHeight: 52,
        paddingHorizontal: theme.spacing.md,
        marginTop: first ? theme.spacing.md : theme.spacing.lg,
        marginBottom: expanded ? theme.spacing.sm : 0,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.brandSoft,
        overflow: 'hidden',
      }}
    >
      {press.wash}
      <Ionicons name="calendar-outline" size={iconSize.md} color={theme.color.brand} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: '800' }}>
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
  const groups = useGroups().data;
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
  // The chip's rows cut into days. Each day's header counts the same section
  // its rows come from, so the number always matches what is under it.
  const days = useMemo(() => feedDays(visibleEntries, kindFilter), [visibleEntries, kindFilter]);
  const shownCount = counts[kindFilter];
  // Days the reader folded or opened by hand, by day key. Untouched days follow
  // `isDayExpanded`'s default: the newest two open, older ones folded.
  const [dayOverrides, setDayOverrides] = useState<Readonly<Record<string, boolean>>>({});
  const toggleDay = useCallback(
    (day: string, open: boolean) => setDayOverrides((prev) => ({ ...prev, [day]: open })),
    [],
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
  const adHandle = useAdPlan('activity', {
    rowCount: shownCount,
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
      labels: activityLabels(locale, t.activityScreen, {
        trip: t.extras.typeTrip,
        home: t.extras.typeHome,
        couple: t.extras.typeCouple,
        event: t.extras.typeEvent,
        friends: t.extras.typeFriends,
        other: t.extras.typeOther,
      }),
      labelForBuiltin: (id) => (t.categories as Record<string, string | undefined>)[id],
      groupCurrencies: new Map(groups.map((group) => [group.id, group.default_currency ?? ''])),
      scoped: !!onlyGroup,
      // From the whole feed, not the cut: the bill's previous figure may sit
      // outside the picked dates or under another chip.
      previous: previousAmounts(allEntries),
      prior: priorFigures(allEntries),
    };
    const rows: FeedRow[] = [];
    days.forEach((section, dayIndex) => {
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
    days,
    allEntries,
    dayOverrides,
    locale,
    t,
    myProfileId,
    blockedIds,
    groups,
    onlyGroup,
    adSlotsKey,
  ]);

  // The active range worded for the chip: one date when start and end share a
  // day, "start – end" otherwise. Formatted in the phone's format.
  const sameDay = (a: Date, b: Date): boolean =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const rangeLabel = range
    ? sameDay(range.start, range.end)
      ? formatDayShort(range.start, locale)
      : `${formatDayShort(range.start, locale)} – ${formatDayShort(range.end, locale)}`
    : '';

  const goBack = useGoBack('/');

  // A long feed is easier to read a day or a span at a time — the calendar
  // opens a range picker clamped to the feed's own start and end. A filled
  // glyph on the brand wash marks an active range.
  const calendarButton = span ? (
    <Pressable
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={t.activityFilter.open}
      accessibilityState={{ selected: !!range }}
      onPress={() => setFilterOpen(true)}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: range ? theme.color.brandSoft : theme.color.surface,
        borderWidth: 1,
        borderColor: range ? theme.color.brand : theme.color.border,
      }}
    >
      <Ionicons
        name={range ? 'calendar' : 'calendar-outline'}
        size={iconSize.md}
        color={range ? theme.color.brand : theme.color.text}
      />
    </Pressable>
  ) : null;

  // Activity is pushed, so it carries its own way back. Opened from a group's
  // hero, the title is that group, with its mark before the subtitle.
  const topBar = (
    <PlainHeader
      title={shownGroup?.name || t.activity}
      subtitle={shownGroup ? t.activity : t.activityScreen.subtitle}
      subtitleIcon={
        shownGroup ? (
          <GroupMark emoji={shownGroup.cover_emoji} size={14} color={theme.color.textMuted} />
        ) : undefined
      }
      onBack={goBack}
      trailing={calendarButton}
    />
  );

  const header = (
    <View style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.xs }}>
      {/* The active range as a clearable pill: tap the body to adjust it, the ✕
          to drop back to the full feed. Visible state so a narrowed feed never
          looks like a short one. */}
      {range ? (
        <Row>
          <Row
            style={{
              alignItems: 'center',
              gap: theme.spacing.xs,
              paddingStart: theme.spacing.md,
              paddingEnd: theme.spacing.xs,
              paddingVertical: 4,
              borderRadius: theme.radius.pill,
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${t.activityFilter.open}: ${rangeLabel}`}
              onPress={() => setFilterOpen(true)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}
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
            >
              <Ionicons name="close-circle" size={iconSize.md} color={theme.color.brand} />
            </Pressable>
          </Row>
        </Row>
      ) : null}
      {/* The kind chips, each with its icon and count. Shown once there is
          anything to sort, and kept while a chip is on so the way back to All
          never disappears with the rows. The row scrolls sideways when the
          chips outgrow the screen; the chosen one is scrolled into view. */}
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
                    <Ionicons
                      name={KIND_ICON[filter]}
                      size={iconSize.sm}
                      // Off, each chip wears its kind's colour; on, the chip's own ink.
                      color={filter === kindFilter ? color : pillColours(filter, theme).ink}
                    />
                  ),
          }))}
        />
      ) : null}
    </View>
  );

  // The states the feed can be in when there are no rows to show.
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
        <EmptyState title={t.nothingYet} body={t.tabs.activityEmptyBody} />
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
        {topBar}
        {/* The same bottom clearance the feed's rows get, so the artwork is
            centred in the part of the screen you can actually see. */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
          }}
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
      {topBar}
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
            // A day's rows draw one timeline card between them under its header.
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
      {picker}
    </Screen>
  );
}

export default withScenic(ActivityScreen);
