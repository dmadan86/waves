/**
 * Forecast (Personal): today's target, the next 90 days as a balance band, goals with levers,
 * the income behind it, and how it is all worked out. Everything runs on this phone.
 */

import { useEffect, useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import type { ExplainLine, Goal, IncomeStream } from '@waves/core';
import { IconButton, iconSize, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { ForecastChart } from '@/components/forecast/ForecastChart';
import { GoalDetailSheet } from '@/components/forecast/GoalDetailSheet';
import { GoalSheet } from '@/components/forecast/GoalSheet';
import { CashSheet, IncomeSheet } from '@/components/forecast/IncomeSheet';
import { OverflowMenu } from '@/components/OverflowMenu';
import { PersonalGuard } from '@/components/PersonalGuard';
import {
  ListCard,
  ListItem,
  ListPill,
  SectionHeader,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, plural, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { showDate } from '@/lib/expenseDay';
import { useForecastEnabled } from '@/lib/forecast/enabled';
import { confirmStream } from '@/lib/forecast/incomeForm';
import { forecastStore } from '@/lib/forecast/storeDb';
import { useForecast } from '@/lib/forecast/useForecast';
import { type Ask, type GoalRow } from '@/lib/forecast/viewModel';
import { useViewerId } from '@/lib/auth';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { useRowAnchors } from '@/lib/useOverflowAnchor';

type Range = 'd90' | 'd365';
type Sheeting = null | 'income' | 'goal' | 'cash';

function ForecastBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const f = t.forecast;
  const fmt = useWealthMoney();
  const toast = useToast();
  const ownerId = useViewerId() ?? '';
  const [range, setRange] = useState<Range>('d90');
  const fc = useForecast(range === 'd365' ? 365 : 90);
  const { view, currency, today } = fc;
  const [sheet, setSheet] = useState<Sheeting>(null);
  const [editStream, setEditStream] = useState<IncomeStream | null>(null);
  const [editGoal, setEditGoal] = useState<Goal | null>(null);
  const [detail, setDetail] = useState<GoalRow | null>(null);
  const [explain, setExplain] = useState(false);
  const [menu, setMenu] = useState(false);
  const anchors = useRowAnchors<'menu'>();
  const params = useLocalSearchParams<{ open?: string }>();
  const handledOpen = useRef(false);

  const fail = () => toast.show(t.couldNotSave, 'negative');
  const run = (job: Promise<unknown>, done?: () => void) => job.then(() => done?.(), fail);

  const openIncome = (stream: IncomeStream | null) => {
    setEditStream(stream);
    setSheet('income');
  };
  useEffect(() => {
    if (fc.loaded && params.open === 'income' && !handledOpen.current) {
      handledOpen.current = true;
      openIncome(null);
    }
  }, [fc.loaded, params.open]);
  const openGoal = (goal: Goal | null) => {
    setDetail(null);
    setEditGoal(goal);
    setSheet('goal');
  };
  const closeSheet = () => setSheet(null);

  const act = (ask: Ask) => {
    if (ask.kind === 'income') openIncome(null);
    else if (ask.kind === 'cash') setSheet('cash');
    else router.push({ pathname: '/personal/entry', params: { kind: 'expense' } });
  };

  const explainText = (line: ExplainLine): string =>
    fill(f.explain[line.key], {
      amount: line.amount === null ? '' : fmt(line.amount, currency),
      date: line.date ? showDate(line.date, locale) : '',
      days: line.days ?? '',
    });

  const statusLabel = (g: GoalRow): string =>
    g.status === 'done'
      ? f.goals.done
      : g.status === 'short'
        ? f.goals.short
        : g.status === 'tight'
          ? f.goals.tight
          : f.goals.onTrack;

  const statusColor = (g: GoalRow): string =>
    g.status === 'onTrack' || g.status === 'done' ? theme.color.positive : theme.color.warning;

  const streams = [...fc.declaredStreams, ...fc.detectedStreams];
  const target = view.target;

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={f.title}
        onBack={() => router.back()}
        collapse={collapse}
        trailing={
          <View ref={anchors.ref('menu')} collapsable={false}>
            <IconButton label={f.menu} onPress={() => anchors.open('menu', () => setMenu(true))}>
              <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.textMuted} />
            </IconButton>
          </View>
        }
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={f.title} />

        {target ? (
          <StandardCard style={{ gap: theme.spacing.xs }}>
            <Text variant="caption" tone="muted">
              {f.todayTarget}
            </Text>
            <Text variant="display" testID="forecast-target">
              {fmt(target.today, currency)}
            </Text>
            <Text tone="muted">
              {target.over
                ? f.overToday
                : fill(f.leftToday, { amount: fmt(target.left, currency) })}
              {' · '}
              {fill(f.thisWeek, { amount: fmt(target.week, currency) })}
            </Text>
            <Text variant="caption" tone="faint">
              {f.confidence[target.confidence]}
            </Text>
            <ListPill label={f.explainLink} onPress={() => setExplain(true)} />
          </StandardCard>
        ) : null}

        {view.asks.length > 0 ? (
          <ListCard>
            {view.asks.map((ask, i) => {
              const copy = ask.kind === 'history' ? f.asks.history : f.asks[ask.kind];
              const title =
                ask.kind === 'history'
                  ? plural(locale, ask.weeks, f.asks.history.title)
                  : f.asks[ask.kind].title;
              const body =
                ask.kind === 'history'
                  ? plural(locale, ask.weeks, f.asks.history.body)
                  : f.asks[ask.kind].body;
              return (
                <ListItem
                  key={ask.kind}
                  testID={`forecast-ask-${ask.kind}`}
                  divider={i > 0}
                  title={title}
                  subtitle={body}
                  chevron
                  accessibilityLabel={copy.action}
                  onPress={() => act(ask)}
                />
              );
            })}
          </ListCard>
        ) : null}

        {view.chart ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader
              title={range === 'd90' ? f.chart.d90 : f.chart.d365}
              subtitle={fill(f.chart.lowest, {
                amount: fmt(view.chart.lowest.low, currency),
                date: showDate(view.chart.lowest.date, locale),
              })}
            />
            <SegmentedPills<Range>
              value={range}
              onChange={(next) => {
                if (next === 'd365' && !fc.isPro) router.push('/paywall');
                else setRange(next);
              }}
              options={[
                { value: 'd90', label: f.chart.d90 },
                { value: 'd365', label: f.chart.d365 },
              ]}
            />
            <StandardCard>
              <ForecastChart
                points={view.chart.points}
                lowestDate={view.chart.lowest.date}
                summary={fill(f.chart.lowest, {
                  amount: fmt(view.chart.lowest.low, currency),
                  date: showDate(view.chart.lowest.date, locale),
                })}
              />
            </StandardCard>
            {!view.chart.openingKnown ? (
              <Text variant="caption" tone="muted">
                {f.chart.noCash}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={{ gap: theme.spacing.sm }}>
          <SectionHeader
            title={f.goals.title}
            action={{ label: f.goals.add, onPress: () => openGoal(null) }}
          />
          {view.goals.length === 0 ? (
            <ListCard>
              <ListItem
                testID="forecast-add-goal"
                title={f.goals.none}
                chevron
                onPress={() => openGoal(null)}
              />
            </ListCard>
          ) : (
            <ListCard>
              {view.goals.map((g, i) => (
                <ListItem
                  key={g.id}
                  testID={`forecast-goal-${g.id}`}
                  divider={i > 0}
                  leading={
                    <Ionicons
                      name={(g.icon ?? 'flag-outline') as keyof typeof Ionicons.glyphMap}
                      size={iconSize.md}
                      color={theme.color.brand}
                    />
                  }
                  title={g.name}
                  subtitle={fill(f.goals.byDate, {
                    amount: fmt(g.target, currency),
                    date: showDate(g.dueDate, locale),
                  })}
                  caption={
                    g.shortBy > 0n
                      ? fill(f.goals.shortBy, { amount: fmt(g.shortBy, currency) })
                      : statusLabel(g)
                  }
                  captionColor={statusColor(g)}
                  chevron
                  onPress={() => setDetail(g)}
                />
              ))}
            </ListCard>
          )}
          {fc.forecast.goalsLocked > 0 ? (
            <ListCard>
              <ListItem
                title={plural(locale, fc.forecast.goalsLocked, f.goals.locked)}
                titleLines={3}
                chevron
                accessibilityLabel={f.goals.unlock}
                onPress={() => router.push('/paywall')}
              />
            </ListCard>
          ) : null}
        </View>

        <View style={{ gap: theme.spacing.sm }}>
          <SectionHeader
            title={f.income.streams}
            action={{ label: f.income.add, onPress: () => openIncome(null) }}
          />
          {streams.length > 0 ? (
            <ListCard>
              {streams.map((s, i) => {
                const unconfirmed = s.source !== 'declared';
                const amount = s.shape === 'irregular' ? s.expected : s.amount;
                return (
                  <ListItem
                    key={s.id}
                    divider={i > 0}
                    title={
                      unconfirmed
                        ? fill(f.income.found, {
                            name: s.name,
                            amount: amount === null ? '' : fmt(amount, currency),
                          })
                        : s.name
                    }
                    titleLines={3}
                    subtitle={f.income.shapes[s.shape]}
                    amount={!unconfirmed && amount !== null ? fmt(amount, currency) : undefined}
                    trailing={
                      unconfirmed ? (
                        <ListPill
                          label={f.income.yes}
                          filled
                          onPress={() => run(forecastStore.putStream(ownerId, confirmStream(s)))}
                        />
                      ) : undefined
                    }
                    chevron={!unconfirmed}
                    onPress={() => openIncome(s)}
                  />
                );
              })}
            </ListCard>
          ) : null}
        </View>

        <Text
          variant="caption"
          tone="muted"
          style={{ textAlign: 'center' }}
          testID="forecast-local"
        >
          {f.local}
        </Text>
      </ScrollView>

      <IncomeSheet
        key={`income-${editStream?.id ?? 'new'}-${sheet === 'income'}`}
        visible={sheet === 'income'}
        stream={editStream}
        currency={currency}
        today={today}
        onClose={closeSheet}
        onSave={(s) => run(forecastStore.putStream(ownerId, s), closeSheet)}
        onRemove={(id) => run(forecastStore.removeStream(ownerId, id), closeSheet)}
      />
      <GoalSheet
        key={`goal-${editGoal?.id ?? 'new'}-${sheet === 'goal'}`}
        visible={sheet === 'goal'}
        goal={editGoal}
        currency={currency}
        today={today}
        onClose={closeSheet}
        onSave={(g) => run(forecastStore.putGoal(ownerId, g), closeSheet)}
        onDelete={(id) => run(forecastStore.removeGoal(ownerId, id), closeSheet)}
      />
      <CashSheet
        key={`cash-${sheet === 'cash'}`}
        visible={sheet === 'cash'}
        cash={fc.cash}
        currency={currency}
        onClose={closeSheet}
        onSave={(cash) =>
          run(forecastStore.setCash(ownerId, cash, cash === null ? null : today), closeSheet)
        }
      />
      <GoalDetailSheet
        key={detail?.id ?? 'none'}
        goal={detail}
        currency={currency}
        onClose={() => setDetail(null)}
        onEdit={(id) => openGoal(fc.declaredGoals.find((g) => g.id === id) ?? null)}
      />
      <Sheet visible={explain} onClose={() => setExplain(false)} closeLabel={t.common.close}>
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title">{f.explainTitle}</Text>
          {fc.forecast.target?.explain.map((line, i) => (
            <Text key={i} tone="muted">
              {explainText(line)}
            </Text>
          ))}
          <Text variant="caption" tone="faint">
            {f.local}
          </Text>
        </View>
      </Sheet>
      <OverflowMenu
        visible={menu}
        anchor={anchors.anchor}
        onClose={() => setMenu(false)}
        items={[
          { icon: 'cash-outline', label: f.income.add, onPress: () => openIncome(null) },
          { icon: 'flag-outline', label: f.goals.add, onPress: () => openGoal(null) },
          { icon: 'wallet-outline', label: f.income.cashTitle, onPress: () => setSheet('cash') },
        ]}
      />
    </Screen>
  );
}

export default function ForecastScreen() {
  const on = useForecastEnabled();
  return <PersonalGuard>{on ? <ForecastBody /> : null}</PersonalGuard>;
}
