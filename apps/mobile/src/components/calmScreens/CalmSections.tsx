/**
 * The sections below the fold of the calm Today, shared by Personal's and Family's Today so the
 * two look and work the same (owner rule): the hero figure and week bars, the month-end card,
 * Coming up, the space tiles, goals and today's entries. They only draw what they are handed;
 * each screen computes its own figures from its own data (nothing here reads a ledger).
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { iconSize, Row, Text, useTheme, type TintName } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { PersonAvatar } from '@/components/PersonAvatar';
import { usePersonalHeader } from '@/components/personal/PersonalTabHeader';
import { setCalmPanel } from '@/lib/calmDockStore';
import { useProfileForDisplay } from '@/lib/profileCache';
import { ListRow, StandardCard } from '@/components/standard';
import { isViewer, type MemberRow } from '@/data/types';
import { router } from '@/lib/navigation';
import { fill, plural, useStrings } from '@/i18n';
import { relationshipLabel } from '@/lib/familyPeople';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

import {
  CalmLabel,
  CalmRoundButton,
  CapsuleChip,
  SerifText,
  useCalmAccent,
  useCalmPalette,
} from './CalmKit';

/** The big figure and its caption, with the status chips under it. */
export function CalmFigure({
  text,
  label,
  chips,
}: {
  text: string;
  label: string;
  chips: readonly { label: string; tone?: 'muted' | 'positive' | 'accent' }[];
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ alignItems: 'baseline', gap: theme.spacing.sm }}>
        <SerifText size={64} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }}>
          {text}
        </SerifText>
        <Text variant="caption" tone="muted" style={{ flexShrink: 1 }}>
          {label}
        </Text>
      </Row>
      <Row style={{ gap: theme.spacing.xs, flexWrap: 'wrap' }}>
        {chips.map((chip) => (
          <CapsuleChip key={chip.label} label={chip.label} tone={chip.tone} />
        ))}
      </Row>
    </View>
  );
}

/** Seven rounded bars, one per day, as tall as that day's spend, with the day letter under each. */
export function WeekBars({
  bars,
  onPress,
}: {
  bars: readonly { date: string; letter: string; spent: bigint; today: boolean; label: string }[];
  onPress: (date: string) => void;
}) {
  const theme = useTheme();
  const pal = useCalmPalette();
  const max = bars.reduce((m, b) => (b.spent > m ? b.spent : m), 0n);
  return (
    <Row style={{ gap: theme.spacing.sm, alignItems: 'flex-end' }}>
      {bars.map((b) => {
        const px =
          max > 0n && b.spent > 0n ? Math.max(8, Math.round(Number((b.spent * 48n) / max))) : 6;
        return (
          <Pressable
            key={b.date}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            onPress={() => onPress(b.date)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={{ flex: 1, alignItems: 'center', gap: 4 }}
          >
            <View
              style={{ width: '100%', height: px, borderRadius: 6, backgroundColor: pal.bar }}
            />
            <Text
              variant="micro"
              tone={b.today ? 'default' : 'muted'}
              style={{ fontSize: 10, fontWeight: b.today ? '700' : '400' }}
            >
              {b.letter}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );
}

const share = (part: bigint, whole: bigint): number =>
  whole > 0n ? Math.max(0, Math.min(100, Number((part * 100n) / whole))) : 0;

/** "By 31 December you should have $1,420 left", with spent and bills against income. */
export function MonthCard({
  monthEnd,
  projection,
  spent,
  bills,
  income,
  fmt,
}: {
  /** YYYY-MM-DD, the month's last day. */
  monthEnd: string;
  projection: bigint;
  spent: bigint;
  bills: bigint;
  income: bigint;
  fmt: (minor: bigint) => string;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const pal = useCalmPalette();
  const { t, locale } = useStrings();
  const k = t.calmScreens;
  const date = dateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${monthEnd}T00:00:00Z`),
  );
  const under = projection >= 0n;
  return (
    <StandardCard style={{ gap: theme.spacing.sm }}>
      <View style={{ gap: 2 }}>
        <Text variant="caption" tone="muted">
          {fill(k.todayMonthBy, { date })}
        </Text>
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            fontWeight: '700',
            fontSize: 24,
            color: under ? theme.color.text : theme.color.negative,
          }}
        >
          {fill(under ? k.todayMonthLeft : k.todayMonthOver, {
            amount: fmt(under ? projection : -projection),
          })}
        </Text>
      </View>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: 100, now: share(spent, income) }}
        style={{
          flexDirection: 'row',
          height: 10,
          borderRadius: 5,
          overflow: 'hidden',
          backgroundColor: pal.track,
        }}
      >
        <View style={{ width: `${share(spent, income)}%`, backgroundColor: accent }} />
        <View style={{ width: `${share(bills, income)}%`, backgroundColor: pal.bar }} />
      </View>
      <Row style={{ justifyContent: 'space-between', gap: theme.spacing.sm, flexWrap: 'wrap' }}>
        <Text variant="micro" tone="muted">
          {fill(k.todayMonthSpent, { amount: fmt(spent) })}
        </Text>
        <Text variant="micro" tone="muted">
          {fill(k.todayMonthBills, { amount: fmt(bills) })}
        </Text>
        <Text variant="micro" tone="muted">
          {fill(k.todayMonthIncome, { amount: fmt(income) })}
        </Text>
      </Row>
    </StandardCard>
  );
}

/** Coming up: the next bills as small cards you swipe along; the day on a tinted tile. */
export function ComingUpStrip({
  items,
  onSeeAll,
  onItem,
}: {
  items: readonly { key: string; date: string; title: string; amount: string }[];
  onSeeAll: () => void;
  onItem: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const tints: readonly TintName[] = ['sky', 'lilac', 'mint', 'peach'];
  if (items.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <CalmLabel
        title={t.calmScreens.todayComingUp}
        action={{ label: t.calmScreens.todaySeeAll, onPress: onSeeAll }}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ marginHorizontal: -theme.spacing.lg }}
        contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.sm }}
      >
        {items.map((item, index) => {
          const day = new Date(`${item.date}T12:00:00Z`);
          const tint = theme.tint[tints[index % tints.length]!];
          return (
            <Pressable
              key={item.key}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}, ${item.amount}`}
              onPress={onItem}
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <StandardCard style={{ width: 120, gap: theme.spacing.xs }}>
                <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                  <View
                    style={{
                      width: 30,
                      height: 30,
                      borderRadius: theme.radius.sm,
                      backgroundColor: tint.bg,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Text variant="micro" style={{ fontWeight: '700', color: tint.ink }}>
                      {dateTimeFormat(locale, { day: 'numeric', timeZone: 'UTC' }).format(day)}
                    </Text>
                  </View>
                  <Text variant="micro" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {dateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(day)}
                  </Text>
                </Row>
                <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 13 }}>
                  {item.title}
                </Text>
                <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 15 }}>
                  {item.amount}
                </Text>
              </StandardCard>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export interface CalmTileData {
  readonly key: string;
  readonly tint: TintName;
  readonly label: string;
  readonly value: string;
  readonly sub?: string;
  readonly onPress: () => void;
}

/** Two tinted tiles to a row, each a figure and where it goes: spaces on Today, stats on Family. */
export function CalmTiles({ tiles }: { tiles: readonly CalmTileData[] }) {
  const theme = useTheme();
  const pal = useCalmPalette();
  return (
    <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
      {tiles.map((tile) => {
        const tint = theme.tint[tile.tint];
        const bg = pal.tiles
          ? (pal.tiles[tile.tint as keyof typeof pal.tiles] ?? tint.bg)
          : tint.bg;
        return (
          <Pressable
            key={tile.key}
            accessibilityRole="button"
            accessibilityLabel={[tile.label, tile.value, tile.sub].filter(Boolean).join(', ')}
            onPress={tile.onPress}
            style={({ pressed }) => ({
              flexBasis: '48%',
              flexGrow: 1,
              minWidth: 140,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <View
              style={{
                backgroundColor: bg,
                borderRadius: 18,
                height: 88,
                paddingVertical: 12,
                paddingHorizontal: 14,
                gap: 2,
                justifyContent: 'center',
              }}
            >
              <Text
                variant="caption"
                numberOfLines={1}
                style={{ color: pal.tiles ? '#334155' : tint.ink }}
              >
                {tile.label}
              </Text>
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{ fontWeight: '700', fontSize: 19, marginTop: 2 }}
              >
                {tile.value}
              </Text>
              {tile.sub ? (
                <Text variant="micro" tone="muted" numberOfLines={1}>
                  {tile.sub}
                </Text>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </Row>
  );
}

/** Saved against target, one bar per goal. */
export function GoalsCard({
  goals,
  fmt,
  onOpen,
}: {
  goals: readonly { id: string; name: string; saved: bigint; target: bigint }[];
  fmt: (minor: bigint) => string;
  onOpen: () => void;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const { t } = useStrings();
  if (goals.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <CalmLabel
        title={t.calmScreens.todayGoals}
        action={{ label: t.calmScreens.todaySeeAll, onPress: onOpen }}
      />
      <StandardCard style={{ gap: theme.spacing.md }}>
        {goals.map((goal) => (
          <Pressable
            key={goal.id}
            accessibilityRole="button"
            onPress={onOpen}
            style={{ gap: theme.spacing.xs }}
          >
            <Row style={{ justifyContent: 'space-between', gap: theme.spacing.sm }}>
              <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 14, flexShrink: 1 }}>
                {goal.name}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {fill(t.calmScreens.todayGoalOf, {
                  saved: fmt(goal.saved),
                  target: fmt(goal.target),
                })}
              </Text>
            </Row>
            <View
              style={{
                height: 6,
                borderRadius: 3,
                backgroundColor: theme.color.surfaceMuted,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${share(goal.saved, goal.target)}%`,
                  height: 6,
                  backgroundColor: accent,
                }}
              />
            </View>
          </Pressable>
        ))}
      </StandardCard>
    </View>
  );
}

/** Today's entries as plain list rows in one card. */
export function ActivityCard({
  rows,
  onAll,
}: {
  rows: readonly {
    id: string;
    category: string | null;
    title: string;
    subtitle: string;
    amount: string;
    onPress: () => void;
  }[];
  onAll: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  if (rows.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <CalmLabel
        title={t.calmScreens.todayToday}
        action={{ label: t.calmScreens.todayAllActivity, onPress: onAll }}
      />
      <StandardCard style={{ paddingVertical: theme.spacing.xs }}>
        {rows.map((row, index) => (
          <ListRow
            key={row.id}
            leading={<CategoryBadge category={row.category} description={row.title} size={32} />}
            title={row.title}
            subtitle={row.subtitle}
            amount={row.amount}
            onPress={row.onPress}
            divider={index < rows.length - 1}
          />
        ))}
      </StandardCard>
    </View>
  );
}

const FACES = 5;

/** The people of a shared space as round faces with their first names. */
export function MembersRow({
  members,
  viewerId,
  nameOf,
  onPress,
}: {
  members: readonly MemberRow[];
  viewerId: string | null;
  nameOf: (member: MemberRow) => string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const ownName = (useProfileForDisplay()?.display_name ?? '').trim();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={plural(locale, members.length, t.memberCount)}
      onPress={onPress}
      style={{ flexDirection: 'row', gap: theme.spacing.md }}
    >
      {members.slice(0, FACES).map((member) => {
        const viewer = isViewer(member, viewerId);
        const name = viewer && ownName ? ownName : nameOf(member);
        const sub = viewer
          ? t.calmScreens.familyYou
          : (relationshipLabel(member.relationship, t.familyPeople) ?? '');
        return (
          <View key={member.id} style={{ alignItems: 'center', gap: 2, width: 60 }}>
            <PersonAvatar member={member} name={name} size={40} />
            <Text variant="caption" numberOfLines={1} style={{ fontWeight: '600' }}>
              {name.split(/\s+/)[0]}
            </Text>
            <Text variant="micro" tone="muted" numberOfLines={1}>
              {sub && sub.toLocaleLowerCase() !== name.toLocaleLowerCase() ? sub : ' '}
            </Text>
          </View>
        );
      })}
      {members.length > FACES ? (
        <View style={{ justifyContent: 'center' }}>
          <Ionicons name="ellipsis-horizontal" size={iconSize.md} color={theme.color.textMuted} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** "Say it, scan it or type it": a plain card, the words centred, the scan button on the right. */
export function CalmVoiceBar({ group }: { group: string | undefined }) {
  const theme = useTheme();
  const pal = useCalmPalette();
  const { t } = useStrings();
  const k = t.calmScreens;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={k.voiceTitle}
      onPress={() =>
        router.push(
          group
            ? { pathname: '/voice', params: { group } }
            : { pathname: '/voice', params: { scope: 'personal' } },
        )
      }
    >
      <StandardCard style={{ paddingVertical: theme.spacing.md }}>
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <View style={{ width: 40 }} />
          <View style={{ flex: 1, minWidth: 0, alignItems: 'center' }}>
            <Text numberOfLines={1} style={{ fontWeight: '700', fontSize: 15 }}>
              {k.voiceTitle}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {k.voiceExample}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={k.scanLabel}
            hitSlop={6}
            onPress={() =>
              router.push(`/capture?scan=${Date.now()}${group ? `&group=${group}` : ''}` as never)
            }
            style={{
              width: 40,
              height: 40,
              borderRadius: theme.radius.pill,
              backgroundColor: pal.chipMutedBg,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="scan-outline" size={iconSize.md} color={theme.color.text} />
          </Pressable>
        </Row>
      </StandardCard>
    </Pressable>
  );
}

/** Personal Today's header. */
export function CalmTodayHeader({ trailing }: { trailing?: React.ReactNode } = {}) {
  const { t } = useStrings();
  const { bell } = usePersonalHeader();
  const profile = useProfileForDisplay();
  return (
    <CalmSpaceHeader
      label={t.spaces.personal}
      letter={(profile?.display_name ?? t.spaces.personal).trim().slice(0, 1).toLocaleUpperCase()}
      bell={bell}
      trailing={trailing}
    />
  );
}

/** A small "A Personal" pill that opens Spaces, and one bell in a white circle. */
export function CalmSpaceHeader({
  label,
  letter,
  bell,
  trailing,
}: {
  label: string;
  letter: string;
  bell: { label: string; dot: boolean; onPress: () => void };
  /** Anything a screen cannot lose that the mockup's header has no room for (a group's ⋮). */
  trailing?: React.ReactNode;
}) {
  const theme = useTheme();
  const pal = useCalmPalette();
  const insets = useSafeAreaInsets();
  return (
    <Row
      style={{
        paddingTop: insets.top + theme.spacing.sm,
        paddingHorizontal: theme.spacing.xl,
        paddingBottom: theme.spacing.xs,
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={{ top: 6, bottom: 6 }}
        onPress={() => setCalmPanel('spaces')}
        style={{
          height: 34,
          borderRadius: 17,
          paddingStart: 6,
          paddingEnd: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          backgroundColor: theme.color.surface,
        }}
      >
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            backgroundColor: pal.avatarBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 11, fontWeight: '600', color: pal.avatarInk }}>{letter}</Text>
        </View>
        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '500', maxWidth: 200 }}>
          {label}
        </Text>
        <Ionicons name="chevron-down" size={12} color={theme.color.text} />
      </Pressable>
      <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
        {trailing}
        <CalmRoundButton label={bell.label} onPress={bell.onPress}>
          <Ionicons name="notifications-outline" size={iconSize.md} color={theme.color.text} />
          {bell.dot ? (
            <View
              style={{
                position: 'absolute',
                top: 9,
                end: 10,
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: '#E5484D',
              }}
            />
          ) : null}
        </CalmRoundButton>
      </Row>
    </Row>
  );
}
