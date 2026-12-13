/**
 * Personal Today, calm assistant-style (behind the `calm_screens` tester flag): a greeting, the
 * one figure that matters (what is left to spend today), a few status chips, the week in seven
 * bars, what needs you, one nudge, and the say-it/scan-it/type-it bar, with an Ask Waves button.
 *
 * It is a variant of `PersonalToday`, not a rewrite: the same ledger, verdict, needs and writes
 * (post a bill, record rent, pick a category), only drawn differently. The old screen stays as
 * it is. Everything is computed on the phone; nothing here reads personal money from a server.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { iconSize, Row, Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { CategorizeSheet, RentNeedRow } from '@/components/personal/PersonalToday';
import { useRentActions } from '@/components/calm/useRentActions';
import { PersonalTabHeader } from '@/components/personal/PersonalTabHeader';
import { SectionHeader, StandardCard } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { usePersonalWealth } from '@/data/personalWealth';
import { useGroups, usePeopleBalances } from '@/data/hooks';
import { usePersonalLedger, useUpsertPersonalRecord } from '@/data/personal';
import { usePostRecurring } from '@/data/postRecurring';
import { fill, plural, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { WEEK_START } from '@/lib/calendarGrid';
import { budgetNudge } from '@/lib/calm/budgetNudge';
import { openPlanning } from '@/lib/openPlanning';
import { needsYou, uncategorizedTxns } from '@/lib/calm/needsYou';
import { rentItems } from '@/lib/calm/rentDue';
import { addDays } from '@/lib/calm/weekPace';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { router } from '@/lib/navigation';
import { periodOf } from '@/lib/period';
import { entryRecord } from '@/lib/personalEntry';
import { periodFigures } from '@/lib/personalPeriod';
import { billRows } from '@/lib/personalUpcoming';
import { usePullRefresh } from '@/lib/pullRefresh';
import { useAttempt } from '@/lib/useAttempt';
import { useMonthVerdict } from '@/lib/useMonthVerdict';
import { useForecast } from '@/lib/forecast/useForecast';
import { useForecastEnabled } from '@/lib/forecast/enabled';
import { MINUS } from '@/components/personal/TxnRow';
import {
  hasHouseholdHome,
  ledgerIncomeAndBills,
  type CurrencyCode,
  type PersonalTxn,
} from '@waves/core';

import { AskSheetCalm } from './AskSheetCalm';
import { CapsuleButton, SerifText, useCalmAccent } from './CalmKit';
import {
  ActivityCard,
  CalmFigure,
  CalmTiles,
  ComingUpStrip,
  GoalsCard,
  MonthCard,
  WeekBars,
  type CalmTileData,
} from './CalmSections';

/** One thing that needs the person: a tinted glyph, a title, a line under it and its buttons. */
function NeedCard({
  icon,
  title,
  subtitle,
  subtitleNegative,
  actions,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  subtitleNegative?: boolean;
  actions: readonly { label: string; primary?: boolean; onPress: () => void }[];
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  return (
    <StandardCard style={{ gap: theme.spacing.md }}>
      <Row style={{ gap: theme.spacing.md, alignItems: 'flex-start' }}>
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={iconSize.md} color={accent} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ fontWeight: '600', fontSize: 15 }}>{title}</Text>
          {subtitle ? (
            <Text variant="caption" tone={subtitleNegative ? 'negative' : 'muted'}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </Row>
      <Row style={{ gap: theme.spacing.sm, flexWrap: 'wrap' }}>
        {actions.map((a) => (
          <CapsuleButton
            key={a.label}
            label={a.label}
            variant={a.primary === false ? 'ghost' : 'dark'}
            onPress={a.onPress}
          />
        ))}
      </Row>
    </StandardCard>
  );
}

/** Goals from the on-device forecast (behind its own flag); the hook runs only when it is on. */
function TodayGoals({ fmt }: { fmt: (minor: bigint) => string }) {
  const { allGoals } = useForecast();
  return (
    <GoalsCard
      goals={allGoals.slice(0, 3)}
      fmt={fmt}
      onOpen={() => router.push('/personal/forecast')}
    />
  );
}

export function PersonalTodayCalm({
  today,
  currency,
  name,
  intro,
  overlays,
}: {
  today: string;
  currency: string;
  /** The person's first name for the greeting; empty says it without one. */
  name: string;
  /** The tab's intro sheet and other overlays Today already carries, kept in the same place. */
  intro?: React.ReactNode;
  overlays?: React.ReactNode;
}) {
  const theme = useTheme();
  const accent = useCalmAccent();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const c = t.calm;
  const k = t.calmScreens;
  const fmt = useWealthMoney();
  const pull = usePullRefresh();
  const ledger = usePersonalLedger();
  const wealth = usePersonalWealth();
  const upsert = useUpsertPersonalRecord();
  const attempt = useAttempt('personal.categorize');
  const { post } = usePostRecurring();
  const rentActions = useRentActions(undefined, today);
  const verdict = useMonthVerdict(today, currency);
  const viewerId = useViewerId();
  const groups = useGroups();
  const owed = usePeopleBalances(viewerId).data;
  const [expanded, setExpanded] = useState(false);
  const [categorizing, setCategorizing] = useState<PersonalTxn | null>(null);
  const [askOpen, setAskOpen] = useState(false);
  const [hour] = useState(() => new Date().getHours());
  const month = today.slice(0, 7);

  const greeting = (() => {
    const part = hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';
    if (name) return fill(k[`greet${part}`], { name });
    return k[`greet${part}Plain`];
  })();

  // The hero figure: what is left to spend today; with no income to measure against, the month so far.
  const left = verdict.safeToday;
  const heroText = left !== null ? fmt(left, currency) : fmt(verdict.spent, currency);
  const heroLabel = left !== null ? k.leftToday : t.period.spentMonth;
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
        txns: ledger.txns,
        budgets: ledger.budgets,
        currency,
        period,
        weekStart: WEEK_START,
      }),
    [ledger.txns, ledger.budgets, currency, period],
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

  const rent = rentItems({
    properties: wealth.properties,
    tenancies: wealth.tenancies,
    recurrings: ledger.recurrings,
    txns: ledger.txns,
    today,
    horizonDays: 0,
    fallbackCurrency: currency,
  });
  const items = needsYou({
    bills: billRows(ledger.txns, ledger.recurrings, currency, today, 0),
    recurrings: ledger.recurrings,
    rent,
    uncategorized: uncategorizedTxns(ledger.txns, month, currency),
  });
  // One card at first (the mockup's single Needs you); the rest behind Show more.
  const shown = expanded ? items : items.slice(0, 1);
  const hidden = items.length - shown.length;
  const nudge = budgetNudge(ledger.budgets, ledger.txns, currency, today);

  const sourceLabel = (category: string | null | undefined): string | null =>
    category ? (t.categories[category as keyof typeof t.categories] ?? null) : null;

  // Below the fold: the month's end, the next bills, your spaces, goals and today's entries.
  const { income, billsDue } = useMemo(
    () => ledgerIncomeAndBills(ledger.txns, ledger.recurrings, today, currency as CurrencyCode),
    [ledger.txns, ledger.recurrings, today, currency],
  );
  const comingUp = billRows(ledger.txns, ledger.recurrings, currency, today, 30)
    .filter((row) => row.kind === 'bill' && row.date && row.amount !== undefined && row.inDays >= 0)
    .slice(0, 6)
    .map((row) => ({
      key: row.key,
      date: row.date!,
      title: row.title?.trim() || sourceLabel(row.category) || t.personal.expense,
      amount: fmt(row.amount!, (row.currency ?? currency) as CurrencyCode),
    }));
  const owedTotal = (owed ?? [])
    .filter((row) => row.currency === currency && BigInt(row.net) > 0n)
    .reduce((sum, row) => sum + BigInt(row.net), 0n);
  const family = groups.data?.find((g) => hasHouseholdHome(g));
  const sharedGroups = (groups.data ?? []).filter((g) => !hasHouseholdHome(g));
  const openLoans = ledger.loans.filter((loan) => loan.status !== 'closed').length;
  const tiles: CalmTileData[] = [
    ...(sharedGroups.length > 0
      ? [
          {
            key: 'groups',
            tint: 'sky' as const,
            label: t.allActions.tiles.groups,
            value:
              owedTotal > 0n
                ? `+${fmt(owedTotal, currency as CurrencyCode)}`
                : plural(locale, sharedGroups.length, k.todayGroupsCount),
            sub:
              owedTotal > 0n
                ? `${k.todayOwedToYou} · ${plural(locale, sharedGroups.length, k.todayGroupsCount)}`
                : undefined,
            onPress: () => router.push('/groups'),
          },
        ]
      : []),
    ...(family
      ? [
          {
            key: 'family',
            tint: 'mint' as const,
            label: family.name?.trim() || t.allActions.tiles.groups,
            value: k.todayFamilySub,
            onPress: () => router.push(`/group/${family.id}` as never),
          },
        ]
      : []),
    ...(openLoans > 0
      ? [
          {
            key: 'loans',
            tint: 'peach' as const,
            label: t.allActions.tiles.loans,
            value: plural(locale, openLoans, k.todayLoansCount),
            sub: k.todayLoansSub,
            onPress: () => openPlanning('loans'),
          },
        ]
      : []),
  ];
  const forecastOn = useForecastEnabled();
  const todays = ledger.txns
    .filter((x) => x.date === today && x.currency === currency)
    .slice(0, 4)
    .map((x) => ({
      id: x.id,
      category: x.category,
      title: x.note?.trim() || sourceLabel(x.category) || t.personal.expense,
      subtitle: sourceLabel(x.category) ?? '',
      amount: `${x.kind === 'income' ? '+' : MINUS}${fmt(x.amount, x.currency)}`,
      onPress: () => router.push({ pathname: '/personal/entry', params: { id: x.id } }),
    }));

  // The biggest amount somebody owes the person, in this currency; Remind lives in that group's Balances.
  const owes = (owed ?? [])
    .filter((row) => row.currency === currency && BigInt(row.net) > 0n)
    .sort((a, b) => (BigInt(a.net) < BigInt(b.net) ? 1 : -1))[0];
  const owesGroup = owes?.only_group_id
    ? groups.data?.find((g) => g.id === owes.only_group_id)
    : undefined;

  const goDay = (date: string): void =>
    router.push({
      pathname: '/personal/transactions',
      params: { kind: 'expense', currency, from: date, to: date, loans: 'none' },
    });

  return (
    <Screen edges={[]}>
      <PersonalTabHeader />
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
          {greeting}
        </SerifText>

        <View style={{ gap: theme.spacing.sm }}>
          <CalmFigure
            text={heroText}
            label={heroLabel}
            chips={[
              ...(statusChip ? [statusChip] : []),
              ...(daysLeft > 0 ? [{ label: plural(locale, daysLeft, k.daysLeft) }] : []),
            ]}
          />
          <WeekBars bars={bars} onPress={goDay} />
        </View>

        {verdict.projection !== null && income > 0n ? (
          <MonthCard
            monthEnd={verdict.monthEnd}
            projection={verdict.projection}
            spent={verdict.spent}
            bills={billsDue}
            income={income}
            fmt={(n) => fmt(n, currency)}
          />
        ) : null}

        {items.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Text accessibilityRole="header" style={{ fontWeight: '700', fontSize: 17 }}>
              {k.needsYou}
            </Text>
            {shown.map((item) => {
              if (item.kind === 'rent') {
                const r = rent.find((x) => x.key === item.key)!;
                // Rent keeps its own row (Remind, Mark received) inside the same card.
                return (
                  <StandardCard key={item.key}>
                    <RentNeedRow item={r} actions={rentActions} />
                  </StandardCard>
                );
              }
              if (item.kind === 'bill') {
                const title =
                  item.rule.note?.trim() || sourceLabel(item.rule.category) || t.personal.expense;
                const amount = fmt(item.rule.amount, item.rule.currency);
                return (
                  <NeedCard
                    key={item.key}
                    icon="flash-outline"
                    title={title}
                    subtitle={
                      item.inDays < 0
                        ? plural(locale, -item.inDays, c.billOverdue).replaceAll('{amount}', amount)
                        : fill(c.billDueToday, { amount })
                    }
                    subtitleNegative={item.inDays < 0}
                    actions={[
                      { label: c.markPaid, onPress: () => void post(item.rule, item.date) },
                    ]}
                  />
                );
              }
              return (
                <NeedCard
                  key={item.key}
                  icon="pricetag-outline"
                  title={plural(locale, item.txns.length, c.uncatTitle)}
                  subtitle={item.txns
                    .slice(0, 2)
                    .map((x) => `${x.note?.trim() || '—'} ${fmt(x.amount, x.currency)}`)
                    .join(' · ')}
                  actions={[
                    { label: c.pickCategory, onPress: () => setCategorizing(item.txns[0]!) },
                  ]}
                />
              );
            })}
            {hidden > 0 || (expanded && items.length > 1) ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => setExpanded((x) => !x)}
                hitSlop={8}
                style={{ alignSelf: 'flex-start' }}
              >
                <Text tone="brand" style={{ fontWeight: '600' }}>
                  {expanded ? c.showLess : fill(c.showMore, { n: String(hidden) })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {owes ? (
          <StandardCard>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ fontWeight: '600', fontSize: 14 }}>
                  {fill(k.owesYou, {
                    name: owes.display_name,
                    amount: fmt(BigInt(owes.net), owes.currency),
                  })}
                </Text>
                {owesGroup?.name ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {owesGroup.name}
                  </Text>
                ) : null}
              </View>
              <CapsuleButton
                label={k.owesOpen}
                variant="ghost"
                onPress={() =>
                  owes.only_group_id
                    ? router.push(`/group/${owes.only_group_id}?tab=balances` as never)
                    : router.push('/groups')
                }
              />
            </Row>
          </StandardCard>
        ) : nudge ? (
          <StandardCard>
            <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={2} style={{ fontWeight: '600', fontSize: 14 }}>
                  {fill(c.budgetUsed, {
                    name: nudge.category
                      ? (t.categories[nudge.category as keyof typeof t.categories] ??
                        nudge.category)
                      : t.personal.overall,
                    pct: String(nudge.percent),
                  })}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {nudge.remaining < 0n
                    ? fill(c.budgetOver, { amount: fmt(-nudge.remaining, currency) })
                    : fill(c.budgetLeft, { amount: fmt(nudge.remaining, currency) })}
                </Text>
              </View>
              <CapsuleButton
                label={c.review}
                variant="ghost"
                onPress={() => openPlanning('budgets')}
              />
            </Row>
          </StandardCard>
        ) : null}

        <ComingUpStrip
          items={comingUp}
          onSeeAll={() => router.push('/personal/upcoming')}
          onItem={() => router.push('/personal/upcoming')}
        />

        {tiles.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader title={k.todaySpaces} />
            <CalmTiles tiles={tiles} />
          </View>
        ) : null}

        {forecastOn ? <TodayGoals fmt={(n) => fmt(n, currency as CurrencyCode)} /> : null}

        <ActivityCard rows={todays} onAll={() => router.push('/personal/transactions')} />

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={k.voiceTitle}
          onPress={() => router.push({ pathname: '/voice', params: { scope: 'personal' } })}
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
                onPress={() => router.push(`/capture?scan=${Date.now()}` as never)}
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
        onPress={() => setAskOpen(true)}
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

      <AskSheetCalm visible={askOpen} onClose={() => setAskOpen(false)} />
      <CategorizeSheet
        visible={categorizing !== null}
        onClose={() => setCategorizing(null)}
        onPick={(key) => {
          const txn = categorizing;
          setCategorizing(null);
          if (!txn) return;
          attempt(
            upsert.mutateAsync(
              entryRecord({ ...txn, category: key, note: txn.note ?? null }, null, { txn }),
            ),
          );
        }}
      />
      {overlays}
      {intro}
    </Screen>
  );
}
