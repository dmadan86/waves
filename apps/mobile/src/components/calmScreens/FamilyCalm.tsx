/**
 * The Family home, calm assistant-style (behind the `calm_screens` tester flag). Family looks and
 * works exactly like Personal (owner rule): the same figure, week bars, month-end card, Coming up,
 * tiles, today's entries, voice bar and Ask button, drawn by the same `CalmSections` pieces, with
 * the family's own shared expenses, bills and income in place of the owner's ledger.
 *
 * It is a variant of `HouseholdScreen`'s overview, not a rewrite: that screen computes the data
 * and keeps its writes (mark a bill paid, recategorise, settle up); this only draws it. The old
 * overview stays as it is. Nothing here reads a server.
 */

import { useMemo } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { iconSize, Row, Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';
import type { CurrencyCode, PersonalTxn } from '@waves/core';

import type { PeriodScope } from '@/components/personal/PersonalToday';
import { HouseholdTabHeader } from '@/components/household/HouseholdTabHeader';
import { RemindersRow } from '@/components/household/RemindersRow';
import { MINUS } from '@/components/personal/TxnRow';
import { StandardCard } from '@/components/standard';
import type { MemberRow } from '@/data/types';
import { plural, useStrings } from '@/i18n';
import { WEEK_START } from '@/lib/calendarGrid';
import { addDays } from '@/lib/calm/weekPace';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { router } from '@/lib/navigation';
import { periodOf } from '@/lib/period';
import { periodFigures } from '@/lib/personalPeriod';
import { usePullRefresh } from '@/lib/pullRefresh';
import { useMonthVerdict } from '@/lib/useMonthVerdict';

import { SerifText, useCalmAccent } from './CalmKit';
import {
  ActivityCard,
  CalmFigure,
  CalmTiles,
  ComingUpStrip,
  MembersRow,
  MonthCard,
  WeekBars,
  type CalmTileData,
} from './CalmSections';

export function FamilyCalm({
  groupId,
  today,
  currency,
  scope,
  members,
  viewerId,
  nameOf,
  tiles,
  fmt,
  onBell,
  overlays,
}: {
  groupId: string;
  today: string;
  currency: string;
  /** The same bundle the old overview feeds `PersonalToday`: entries, budgets, bills, income, needs. */
  scope: PeriodScope;
  members: readonly MemberRow[];
  viewerId: string | null;
  nameOf: (member: MemberRow) => string;
  /** The family's own stats (spent, income, bills due, who owes whom), as tiles. */
  tiles: readonly CalmTileData[];
  fmt: (minor: bigint, currency?: string) => string;
  onBell: () => void;
  /** The recategorise sheet and anything else the overview carries, kept in the same place. */
  overlays?: React.ReactNode;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const k = t.calmScreens;
  const pull = usePullRefresh();
  const verdict = useMonthVerdict(today, currency, {
    txns: scope.txns,
    budgets: scope.budgets,
    upcoming: scope.upcoming,
    monthlyIncome: scope.monthlyIncome,
  });

  const left = verdict.safeToday;
  const daysLeft = verdict.daysInMonth - verdict.dayOfMonth;
  const statusChip =
    verdict.status === 'onTrack'
      ? { label: k.statusOnTrack, tone: 'positive' as const }
      : verdict.status === 'heading'
        ? { label: k.statusHeading, tone: 'muted' as const }
        : verdict.status === 'over'
          ? { label: k.statusOver, tone: 'muted' as const }
          : null;

  const period = useMemo(() => periodOf('week', today, WEEK_START), [today]);
  const figures = useMemo(
    () =>
      periodFigures({
        txns: scope.txns,
        budgets: scope.budgets,
        currency: currency as CurrencyCode,
        period,
        weekStart: WEEK_START,
      }),
    [scope.txns, scope.budgets, currency, period],
  );
  const bars = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(period.from, i);
    const spent = figures.byDay[date] ?? 0n;
    const day = new Date(`${date}T00:00:00Z`);
    return {
      date,
      spent,
      today: date === today,
      letter: dateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(day),
      label: `${dateTimeFormat(locale, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone: 'UTC',
      }).format(day)}, ${fmt(spent, currency)}`,
    };
  });

  const month = today.slice(0, 7);
  const billsLeft = scope.upcoming
    .filter((b) => b.currency === currency && b.date.slice(0, 7) === month)
    .reduce((sum, b) => sum + b.amount, 0n);
  const comingUp = scope.upcoming
    .filter((b) => b.currency === currency && b.inDays >= 0)
    .slice(0, 6)
    .map((b) => ({ key: b.key, date: b.date, title: b.title, amount: fmt(b.amount, b.currency) }));
  const todays = scope.txns
    .filter((x: PersonalTxn) => x.date === today && x.currency === currency)
    .slice(0, 4)
    .map((x: PersonalTxn) => {
      const category = x.category
        ? (t.categories[x.category as keyof typeof t.categories] ?? null)
        : null;
      return {
        id: x.id,
        category: x.category,
        title: x.note?.trim() || category || t.personal.expense,
        subtitle: category ?? '',
        amount: `${x.kind === 'income' ? '+' : MINUS}${fmt(x.amount, x.currency)}`,
        onPress: () => scope.go.entry(x.id),
      };
    });

  return (
    <Screen edges={[]}>
      <HouseholdTabHeader groupId={groupId} onBell={onBell} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={pull.onRefresh} />}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
          paddingBottom: clearance + 72,
          gap: theme.spacing.md,
        }}
      >
        <SerifText accessibilityRole="header" size={28} numberOfLines={1} adjustsFontSizeToFit>
          {k.familyTitle}
        </SerifText>
        <MembersRow
          members={members}
          viewerId={viewerId}
          nameOf={nameOf}
          onPress={() => router.push(`/group/${groupId}/members` as never)}
        />

        <View style={{ gap: theme.spacing.sm }}>
          <CalmFigure
            text={fmt(left !== null ? left : verdict.spent, currency)}
            label={left !== null ? k.leftToday : t.period.spentMonth}
            chips={[
              ...(statusChip ? [statusChip] : []),
              ...(daysLeft > 0 ? [{ label: plural(locale, daysLeft, k.daysLeft) }] : []),
            ]}
          />
          <WeekBars bars={bars} onPress={() => scope.go.transactions()} />
        </View>

        {verdict.projection !== null && scope.monthlyIncome > 0n ? (
          <MonthCard
            monthEnd={verdict.monthEnd}
            projection={verdict.projection}
            spent={verdict.spent}
            bills={billsLeft}
            income={scope.monthlyIncome}
            fmt={(n) => fmt(n, currency)}
          />
        ) : null}

        {scope.needs}

        <CalmTiles tiles={tiles} />

        <ComingUpStrip items={comingUp} onSeeAll={scope.go.calendar} onItem={scope.go.calendar} />

        <RemindersRow groupId={groupId} />

        <ActivityCard rows={todays} onAll={scope.go.transactions} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={k.voiceTitle}
          onPress={() => router.push({ pathname: '/voice', params: { group: groupId } })}
        >
          <StandardCard style={{ paddingVertical: theme.spacing.sm }}>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: theme.radius.pill,
                  backgroundColor: accent,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="mic" size={iconSize.lg} color={theme.color.fixedWhite} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontWeight: '600', fontSize: 15 }}>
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
                onPress={() => router.push(`/capture?scan=${Date.now()}&group=${groupId}` as never)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: theme.radius.pill,
                  backgroundColor: theme.color.surfaceMuted,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="scan-outline" size={iconSize.md} color={theme.color.text} />
              </Pressable>
            </Row>
          </StandardCard>
        </Pressable>
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={k.askFab}
        onPress={() => router.push(`/personal/ask?space=${groupId}` as never)}
        style={({ pressed }) => ({
          position: 'absolute',
          end: theme.spacing.lg,
          bottom: clearance + theme.spacing.sm,
          width: 52,
          height: 52,
          borderRadius: theme.radius.pill,
          backgroundColor: accent,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.85 : 1,
          ...theme.shadow.lifted,
        })}
      >
        <Ionicons name="sparkles" size={iconSize.xl} color={theme.color.fixedWhite} />
      </Pressable>
      {overlays}
    </Screen>
  );
}
