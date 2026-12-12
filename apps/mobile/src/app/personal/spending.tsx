/**
 * Spending (A48): a month of your own money, taken apart.
 *
 * The Me tab already says income, expense, net. That is a true summary and a
 * poor answer, because it puts the rent and the restaurants in one number. This
 * screen splits the month instead — income, bills and subscriptions, everything
 * else, and what was left — so the one figure a person can actually act on
 * (what they *chose* to spend) stops hiding behind the one they cannot.
 *
 * Three decisions worth keeping in view:
 *
 * **"Left over" is not "saved".** The app cannot see a savings account. It
 * knows only that some money was not spent; whether any of it was put away is
 * not something this ledger witnessed. The row says what is true.
 *
 * **No bills row or switch.** The app cannot yet tell a bill from everyday spend, so
 * Reports shows one spend figure and a by-category list instead of a row that reads zero.
 *
 * **Nothing is converted.** One currency is summed (ADR-003), the default one,
 * and if the ledger holds entries in others the screen says so in words rather
 * than quietly leaving them out of a total that looks complete.
 *
 * The chart is a row of plain views, like every other chart in the app — see
 * the note atop @waves/ui's Chart. This one draws two columns per month
 * (earned, spent) which that primitive does not do, so it is local; everything
 * else on the screen is the shared kit.
 *
 * All the arithmetic is in @waves/core (personal/spending), computed on the
 * device from the mirror like the rest of the section. Nothing here adds up
 * money.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';

import {
  computePersonalSpending,
  format,
  minorUnitScale,
  money,
  personalSpendingCurrencies,
  personalSpendingTrend,
  recentMonths,
  spentInMonth,
  type PersonalMonthSplit,
} from '@waves/core';
import { iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { todayIso, usePersonalLedger } from '@/data/personal';
import { useDefaultCurrency } from '@/lib/currency';
import { fill, useStrings } from '@/i18n';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { router } from '@/lib/navigation';
import {
  ListCard,
  ListItem,
  MonthSwitcher,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { PersonalTabScreen } from '@/components/personal/PersonalTabScreen';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PersonalGuard } from '@/components/PersonalGuard';
import { useBottomClearance } from '@/lib/clearance';
import { CategoryRows } from '@/components/personal/CategoryRows';
import { useSourceLabel } from '@/components/IncomeSource';
import { WEEK_START } from '@/lib/calendarGrid';
import { periodOf } from '@/lib/period';
import { periodFigures } from '@/lib/personalPeriod';
import { personalTxnCategoryLabel } from '@/lib/personalTxnCategoryLabel';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

/** How many columns the chart draws. Six is two quarters: long enough for a
 *  quarterly bill to appear twice, short enough to read at phone width. */
const WINDOW = 6;

function SpendingScreenBody() {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const dc = useDefaultCurrency();
  const { txns } = usePersonalLedger();
  const sourceLabel = useSourceLabel();

  // The window ends at the month the person is in and does not move. A chart
  // that slid under a finger every time a column was tapped would make the
  // columns harder to compare, which is the only thing a chart is for.
  const [thisMonth] = useState(() => todayIso().slice(0, 7));
  const months = useMemo(() => recentMonths(thisMonth, WINDOW), [thisMonth]);
  // The dashboard's "See all" opens on the month its card showed, if it is in the window.
  const { month: monthParam, returnTo } = useLocalSearchParams<{
    month?: string;
    returnTo?: string;
  }>();
  const [month, setMonth] = useState(() =>
    typeof monthParam === 'string' && months.includes(monthParam) ? monthParam : thisMonth,
  );

  // Bills cannot be told apart from everyday spend yet (no classifier), so Reports shows one spend figure.
  const spendTxns = txns;
  const trend = useMemo(
    () => personalSpendingTrend(spendTxns, months, dc),
    [spendTxns, months, dc],
  );
  const split = useMemo(
    () => computePersonalSpending(spendTxns, month, dc),
    [spendTxns, month, dc],
  );
  const categories = useMemo(
    () =>
      periodFigures({
        txns,
        budgets: [],
        currency: dc,
        period: periodOf('month', `${month}-01`, WEEK_START),
        weekStart: WEEK_START,
      }).categories,
    [txns, month, dc],
  );
  const categoryLabel = (id: string | null): string =>
    id === null
      ? t.categories.other
      : (personalTxnCategoryLabel(
          id,
          (k) => t.categories[k as keyof typeof t.categories] ?? null,
        ) ??
        sourceLabel(id) ??
        t.categories.other);
  const others = useMemo(
    () => personalSpendingCurrencies(txns, dc).filter((code) => code !== dc),
    [txns, dc],
  );

  const openMonth = (kind: 'income' | 'expense'): void =>
    router.push({
      pathname: '/personal/transactions',
      params: {
        kind,
        month,
        currency: dc,
        returnTo: '/personal/spending',
        ...(kind === 'expense' ? { loans: 'none' } : {}),
      },
    });
  const index = months.indexOf(month);
  const fmt = (amount: bigint): string => format(money(amount, dc), { locale, trimZeros: true });
  const dcScale = minorUnitScale(dc);
  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;

  // The first card rides on the dashboard photo (the chart, or the first-run note); the rest
  // scrolls under it.
  const card =
    txns.length === 0 ? (
      <StandardCard>
        <PersonalEmpty
          title={t.personal.spendingEmpty}
          body={t.personal.spendingEmptyBody}
          action={t.personal.add}
          onAction={() => router.push({ pathname: '/personal/entry', params: { kind: 'expense' } })}
        />
      </StandardCard>
    ) : (
      <StandardCard style={{ gap: theme.spacing.sm }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: ink, flexShrink: 1 }}>
            {t.personal.last6Months}
          </Text>
          <Legend earned={t.personal.earned} spent={t.personal.spent} />
        </Row>

        <EarnedSpentChart
          trend={trend}
          selected={month}
          onSelect={setMonth}
          labelFor={(key) => monthShort(key, locale)}
          accessibleAmount={fmt}
          earnedLabel={t.personal.earned}
          spentLabel={t.personal.spent}
          scale={dcScale}
          locale={locale}
        />
      </StandardCard>
    );
  const body =
    txns.length === 0 ? null : (
      <>
        <MonthSwitcher
          label={monthLabel(month, locale)}
          prevLabel={t.personal.prevMonth}
          nextLabel={t.personal.nextMonth}
          prevDisabled={index <= 0}
          nextDisabled={index < 0 || index >= months.length - 1}
          onPrev={() => setMonth(months[index - 1] ?? month)}
          onNext={() => setMonth(months[index + 1] ?? month)}
        />

        <ListCard>
          <SplitRow
            divider={false}
            icon="wallet"
            tint={theme.tint.lilac}
            label={t.personal.income}
            sub={t.personal.incomeSub}
            amount={fmt(split.income)}
            onPress={() => openMonth('income')}
          />
          <SplitRow
            icon="cart"
            tint={theme.tint.coral}
            label={t.personal.everyday}
            sub={t.personal.everydaySub}
            amount={fmt(split.spending)}
            onPress={() => openMonth('expense')}
          />

          {/* Not "saved": the app cannot see a savings account, and the caption says so. */}
          <SplitRow
            icon="pie-chart"
            tint={{
              bg: dark ? 'rgba(40,180,110,0.18)' : '#DDF1E4',
              ink: LEFT_OVER_GREEN,
            }}
            label={t.personal.leftOver}
            sub={t.personal.leftOverHint}
            amount={`${split.leftOver < 0n ? '−' : ''}${fmt(
              split.leftOver < 0n ? -split.leftOver : split.leftOver,
            )}`}
            amountColor={split.leftOver < 0n ? theme.color.negative : LEFT_OVER_GREEN}
          />
        </ListCard>

        {categories.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader title={t.personal.byCategory} />
            <ListCard>
              <CategoryRows
                rows={categories}
                locale={locale}
                labelFor={categoryLabel}
                amountFor={fmt}
                onPressRow={(category) =>
                  router.push({
                    pathname: '/personal/transactions',
                    params: {
                      kind: 'expense',
                      month,
                      currency: dc,
                      loans: 'none',
                      returnTo: '/personal/spending',
                      ...(category === null ? { uncategorized: '1' } : { category }),
                    },
                  })
                }
              />
            </ListCard>
          </View>
        ) : null}

        {others.length > 0 ? (
          <Text variant="micro" tone="muted" align="center">
            {fill(t.personal.onlyCurrency, { currency: dc, others: others.join(', ') })}
          </Text>
        ) : null}
      </>
    );

  // Opened from another screen (returnTo) it keeps a back header on the plain page.
  if (returnTo)
    return (
      <Screen edges={[]}>
        <PlainHeader
          title={t.personalHome.navReports}
          subtitle={t.personalHome.reportsSub}
          collapse={collapse}
        />
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.xl,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <LargeTitle
            collapse={collapse}
            title={t.personalHome.navReports}
            subtitle={t.personalHome.reportsSub}
          />
          {card}
          {body}
        </ScrollView>
      </Screen>
    );

  // The tab root wears Personal Home's dashboard, like every Personal bar tab.
  return (
    <PersonalTabScreen title={t.personalHome.navReports} icon="bar-chart" card={() => card}>
      {body}
    </PersonalTabScreen>
  );
}

// ──────────────────────────────────────────────────────────────── chart ──

/** The chart's two series: violet for what came in, coral for what went out. */
const EARNED = ['#8C83FF', '#6C5CE7'] as const;
const SPENT = ['#F7A1A1', '#EB6B6B'] as const;
const LEFT_OVER_GREEN = '#1E9E5A';

/**
 * Six months, two columns each: what came in, and what went out — against a
 * scale with its figures on the left and dashed lines across.
 *
 * Both columns scale against the same rounded-up top of the scale, not their
 * own month — the comparison the chart exists to make is between months. A
 * column that rounds to nothing still gets a sliver, because "almost none" and
 * "none" are different answers.
 *
 * Tapping a month picks the one the card below reads; its name goes bold and
 * what it earned is tagged over its column.
 */
function EarnedSpentChart({
  trend,
  selected,
  onSelect,
  labelFor,
  accessibleAmount,
  earnedLabel,
  spentLabel,
  scale,
  locale,
}: {
  trend: readonly PersonalMonthSplit[];
  selected: string;
  onSelect: (month: string) => void;
  labelFor: (month: string) => string;
  accessibleAmount: (amount: bigint) => string;
  earnedLabel: string;
  spentLabel: string;
  /** Minor units per major unit of the currency, for the axis figures. */
  scale: bigint;
  locale: string;
}) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;
  const muted = dark ? theme.color.textMuted : SPEC_MUTED;
  const height = CHART_HEIGHT;

  const pairs = trend.map((split) => ({
    month: split.month,
    earned: split.income,
    spent: spentInMonth(split, true),
  }));
  const largest = pairs.reduce(
    (max, pair) => (pair.earned > max ? pair.earned : pair.spent > max ? pair.spent : max),
    0n,
  );
  const top = niceTop(largest, scale);
  // Integer percent off bigint; no float ever touches the money.
  const barHeight = (value: bigint): number =>
    top > 0n ? Math.max((Number((value * 1000n) / top) / 1000) * height, value > 0n ? 3 : 0) : 0;
  const ticks = [4, 3, 2, 1, 0].map((step) => (top * BigInt(step)) / 4n);
  const compact = (minor: bigint): string => {
    try {
      return new Intl.NumberFormat(locale, {
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(Number(minor / (scale > 0n ? scale : 1n)));
    } catch {
      return String(minor / (scale > 0n ? scale : 1n));
    }
  };
  const chosen = pairs.find((pair) => pair.month === selected);

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Row style={{ gap: theme.spacing.sm }}>
        {/* The scale's figures, top to bottom. */}
        <View style={{ height, justifyContent: 'space-between', width: AXIS_WIDTH }}>
          {ticks.map((tick, i) => (
            <Text
              key={i}
              numberOfLines={1}
              style={{ fontSize: 10, lineHeight: 14, color: muted, textAlign: 'right' }}
            >
              {compact(tick)}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1, height }}>
          {/* Dashed lines across at each figure. */}
          {ticks.map((_, i) => (
            <View
              key={i}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: (height * i) / 4 + 7,
                borderTopWidth: 1,
                borderStyle: i === 4 ? 'solid' : 'dashed',
                borderColor: theme.color.border,
              }}
            />
          ))}
          <Row style={{ flex: 1, alignItems: 'flex-end', paddingBottom: 0, marginTop: 7 }}>
            {pairs.map((pair) => {
              const isSelected = pair.month === selected;
              return (
                <Pressable
                  key={pair.month}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  accessibilityLabel={`${labelFor(pair.month)}. ${earnedLabel} ${accessibleAmount(
                    pair.earned,
                  )}. ${spentLabel} ${accessibleAmount(pair.spent)}`}
                  onPress={() => onSelect(pair.month)}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: height - 7,
                    justifyContent: 'flex-end',
                    opacity: pressed ? 0.6 : 1,
                  })}
                >
                  <Row style={{ alignItems: 'flex-end', gap: 4, justifyContent: 'center' }}>
                    <Bar colors={EARNED} height={barHeight(pair.earned)} ring={isSelected} />
                    <Bar colors={SPENT} height={barHeight(pair.spent)} />
                  </Row>
                </Pressable>
              );
            })}
          </Row>
          {/* The chosen month's earnings, tagged over its column. */}
          {chosen && chosen.earned > 0n ? (
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: Math.max(0, height - barHeight(chosen.earned) - 42),
                ...(pairs.indexOf(chosen) >= pairs.length / 2
                  ? {
                      right: `${((pairs.length - 1 - pairs.indexOf(chosen)) * 100) / pairs.length}%`,
                    }
                  : { left: `${(pairs.indexOf(chosen) * 100) / pairs.length}%` }),
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 10,
                backgroundColor: theme.color.surface,
                shadowColor: '#2A1E6B',
                shadowOpacity: 0.1,
                shadowRadius: 10,
                shadowOffset: { width: 0, height: 4 },
                elevation: 3,
              }}
            >
              <Text style={{ fontSize: 10, color: muted }}>{earnedLabel}</Text>
              <Text style={{ fontSize: 12, fontWeight: '700', color: ink }}>
                {accessibleAmount(chosen.earned)}
              </Text>
            </View>
          ) : null}
        </View>
      </Row>
      <Row style={{ gap: theme.spacing.sm }}>
        <View style={{ width: AXIS_WIDTH }} />
        <Row style={{ flex: 1 }}>
          {pairs.map((pair) => {
            const isSelected = pair.month === selected;
            return (
              <Text
                key={pair.month}
                numberOfLines={1}
                style={{
                  flex: 1,
                  textAlign: 'center',
                  fontSize: 12,
                  fontWeight: isSelected ? '800' : '400',
                  color: isSelected ? (dark ? theme.color.brand : SPEC_ACCENT) : muted,
                }}
              >
                {labelFor(pair.month)}
              </Text>
            );
          })}
        </Row>
      </Row>
    </View>
  );
}

/** One column: a rounded bar in its series' gradient. The chosen month's
 *  earned bar wears a small white bead at its top. */
function Bar({
  colors,
  height,
  ring = false,
}: {
  colors: readonly [string, string];
  height: number;
  ring?: boolean;
}) {
  if (height <= 0) return <View style={{ width: BAR_WIDTH }} />;
  return (
    <View style={{ width: BAR_WIDTH, height }}>
      <LinearGradient
        colors={colors}
        style={{ width: BAR_WIDTH, height, borderRadius: BAR_WIDTH / 2 }}
      />
      {ring ? (
        <View
          style={{
            position: 'absolute',
            top: 3,
            alignSelf: 'center',
            width: BAR_WIDTH - 6,
            height: BAR_WIDTH - 6,
            borderRadius: BAR_WIDTH,
            borderWidth: 2,
            borderColor: '#FFFFFF',
          }}
        />
      ) : null}
    </View>
  );
}

/** The top of the scale: the largest figure rounded up to a step that divides
 *  into four round figures (50K steps under 200K, and so on). */
function niceTop(largest: bigint, scale: bigint): bigint {
  const unit = scale > 0n ? scale : 1n;
  const major = largest / unit + (largest % unit > 0n ? 1n : 0n);
  if (major <= 0n) return 4n * unit;
  const raw = Number(major) / 4;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= raw) ?? raw;
  return BigInt(Math.ceil(step * 4)) * unit;
}

/** Which colour means what, in two dots. */
function Legend({ earned, spent }: { earned: string; spent: string }) {
  const theme = useTheme();
  const muted = theme.scheme === 'dark' ? theme.color.textMuted : SPEC_INK;
  const dot = (color: string, label: string) => (
    <Row style={{ alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <Text style={{ fontSize: 12, color: muted }}>{label}</Text>
    </Row>
  );
  return (
    <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
      {dot(EARNED[1], earned)}
      {dot(SPENT[1], spent)}
    </Row>
  );
}

const CHART_HEIGHT = 128;
const AXIS_WIDTH = 30;
const BAR_WIDTH = 9;

// ───────────────────────────────────────────────────────────────── rows ──

/**
 * One line of the split: its glyph on a tinted disc, the name over a line on
 * what it is, and the money. Tappable (with a chevron) when it has somewhere to go.
 */
function SplitRow({
  icon,
  tint,
  label,
  sub,
  amount,
  amountColor,
  onPress,
  divider = true,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  tint: { bg: string; ink: string };
  label: string;
  sub: string;
  amount: string;
  amountColor?: string;
  onPress?: () => void;
  divider?: boolean;
}) {
  return (
    <ListItem
      divider={divider}
      accessibilityLabel={`${label}, ${amount}`}
      onPress={onPress}
      leading={
        <RowTile tint={tint.bg}>
          <Ionicons name={icon} size={iconSize.md} color={tint.ink} />
        </RowTile>
      }
      title={label}
      subtitle={
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {sub}
        </Text>
      }
      amount={amount}
      amountColor={amountColor}
      chevron={!!onPress}
    />
  );
}

// ───────────────────────────────────────────────────────────── calendar ──

// The month in full (September 2026) and short (Sep), built from the first of
// the month with an explicit local time so no timezone can shift it a day back
// into the month before. Falls back to the raw key if the locale is unknown.
function monthLabel(month: string, locale: string): string {
  try {
    return dateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
      new Date(`${month}-01T00:00:00`),
    );
  } catch {
    return month;
  }
}

function monthShort(month: string, locale: string): string {
  try {
    return dateTimeFormat(locale, { month: 'short' }).format(new Date(`${month}-01T00:00:00`));
  } catch {
    return month;
  }
}

/**
 * Behind the section shield, like every other room under `personal/`: one
 * unlock covers the Me tab and all of them, so arriving here never asks again.
 */
export default function PersonalSpendingScreen() {
  return (
    <PersonalGuard>
      <SpendingScreenBody />
    </PersonalGuard>
  );
}
