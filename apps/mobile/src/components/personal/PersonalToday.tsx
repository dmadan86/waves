/**
 * Personal Home: the calm home. A Day | Week | Month | Year switch and ONE summary for it (spent,
 * the change on the period before, and what that period adds: category chips, per-day bars, the
 * budget and income, top categories, what is coming up, the day's entries), then what is done,
 * ONE "Needs you" card and one quiet nudge for now. Everything is computed on the device from the
 * mirror; every number follows the selected period.
 */

import { useMemo, useState, type ReactNode } from 'react';
import { I18nManager, Pressable, View } from 'react-native';

import { Row, Sheet, Text, useTheme } from '@waves/ui';
import { type HouseholdUpcoming, type PersonalBudget, type PersonalTxn } from '@waves/core';

import { CategoryBadge, CategoryPicker } from '@/components/Category';
import { AskCard } from '@/components/personal/AskCard';
import { CategoryRows } from '@/components/personal/CategoryRows';
import { PeriodArt } from '@/components/personal/PeriodArt';
import { VerdictCard, VerdictNudge } from '@/components/personal/VerdictCard';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { PeriodBars } from '@/components/personal/PeriodBars';
import { PeriodSwitch } from '@/components/personal/PeriodSwitch';
import { MINUS, TxnRow } from '@/components/personal/TxnRow';
import { CalmBar } from '@/components/calm/SummaryLine';
import { ListCard, SectionHeader, StandardCard, ValueTick } from '@/components/standard';
import { DoneLine } from '@/components/calm/DoneLine';
import { NeedRow, NeedsYouCard } from '@/components/calm/NeedsYouCard';
import { NudgeRow } from '@/components/calm/NudgeRow';
import { useRentActions } from '@/components/calm/useRentActions';
import { ComingUpList } from '@/components/calm/ComingUpList';
import { useWealthMoney } from '@/components/wealth/parts';
import { usePersonalWealth } from '@/data/personalWealth';
import { usePersonalLedger, useUpsertPersonalRecord } from '@/data/personal';
import { usePostRecurring } from '@/data/postRecurring';
import { fill, plural, useStrings } from '@/i18n';
import { chooseAskChips } from '@/lib/askChips';
import { budgetNudge } from '@/lib/calm/budgetNudge';
import { budgetsOverview } from '@/lib/budgetsOverview';
import { wholeAmount } from '@/lib/homeToday';
import { useAttempt } from '@/lib/useAttempt';
import { useViewerId } from '@/lib/auth';
import { useDismissed } from '@/lib/dismissed';
import { useMonthVerdict } from '@/lib/useMonthVerdict';
import { recentlyPaid } from '@/lib/calm/doneLine';
import { needsYou, uncategorizedTxns, visibleNeeds } from '@/lib/calm/needsYou';
import { rentItems, type RentItem } from '@/lib/calm/rentDue';
import { addDays } from '@/lib/calm/weekPace';
import { containsDay, monthsOf, periodOf, type Period } from '@/lib/period';
import { periodFigures } from '@/lib/personalPeriod';
import { personalTxnCategoryLabel } from '@/lib/personalTxnCategoryLabel';
import { WEEK_START } from '@/lib/calendarGrid';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { entryRecord } from '@/lib/personalEntry';
import { billRows } from '@/lib/personalUpcoming';
import { usePersonalUpcoming } from '@/components/personal/PersonalHomeParts';
import type { UpcomingRow } from '@/lib/personalUpcoming';
import { titleOf } from '@/lib/dateReminders/text';
import { useSourceLabel } from '@/components/IncomeSource';

const CHEVRON = I18nManager.isRTL ? '‹' : '›';

/**
 * A shared space (couple, family, home, pot) drawn with Personal's own Home: the same switch,
 * summary card, sections and spacing, fed by the group's expenses instead of the owner's ledger.
 * Everything that differs is here: the rows, the monthly income, the "Needs you" card and where
 * the taps go.
 */
export interface PeriodScope {
  readonly txns: readonly PersonalTxn[];
  readonly budgets: readonly PersonalBudget[];
  readonly upcoming: readonly HouseholdUpcoming[];
  /** What the space takes in each month (income plans + rent); 0 for none. */
  readonly monthlyIncome: bigint;
  /** What counts as paid for the Done line (a household has no posting rule, so every entry). */
  readonly paidTxns: readonly PersonalTxn[];
  /** The group's id: the Home ask card asks about this space instead of the owner's ledger. */
  readonly askSpace?: string;
  /** The "Needs you" card, or its all-set line. */
  readonly needs: ReactNode;
  readonly go: {
    readonly entry: (id: string) => void;
    readonly add: () => void;
    readonly transactions: () => void;
    readonly reports: () => void;
    /** Open the entries of one category in a period; absent in a shared space (no filtered list there). */
    readonly category?: (category: string | null, from: string, to: string) => void;
    readonly calendar: () => void;
    readonly budgets: () => void;
    /** Add the monthly income plan (a shared space has its own screen for it). */
    readonly income?: () => void;
  };
}

const billRow = (r: HouseholdUpcoming): UpcomingRow => ({
  key: r.key,
  kind: 'bill',
  tone: 'brand',
  inDays: r.inDays,
  date: r.date,
  title: r.title,
  amount: r.amount,
  currency: r.currency,
});

export function PersonalToday({
  today,
  currency,
  scope,
}: {
  today: string;
  currency: string;
  scope?: PeriodScope;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const c = t.calm;
  const fmt = useWealthMoney();
  const ledger = usePersonalLedger();
  const wealth = usePersonalWealth();
  const upsert = useUpsertPersonalRecord();
  const attempt = useAttempt('personal.categorize');
  const { post } = usePostRecurring();
  const rentActions = useRentActions(undefined, today);
  const sourceLabel = useSourceLabel();
  const [expanded, setExpanded] = useState(false);
  const [breakdown, setBreakdown] = useState(false);
  const toggleBreakdown = (): void => setBreakdown((x) => !x);
  // A shared space (household) wears its own Home look; Personal keeps its own.
  const shared = scope !== undefined;
  const [categorizing, setCategorizing] = useState<PersonalTxn | null>(null);
  const month = today.slice(0, 7);
  const txns = scope?.txns ?? ledger.txns;
  const budgets = scope?.budgets ?? ledger.budgets;
  const go = scope?.go ?? {
    entry: (id: string) => router.push({ pathname: '/personal/entry', params: { id } }),
    add: () => router.push({ pathname: '/personal/entry', params: { kind: 'expense' } }),
    transactions: () => router.push('/personal/transactions'),
    reports: () => router.push('/personal/spending'),
    category: (category: string | null, from: string, to: string) =>
      router.push({
        pathname: '/personal/transactions',
        params: {
          kind: 'expense',
          currency,
          from,
          to,
          loans: 'none',
          ...(category === null ? { uncategorized: '1' } : { category }),
        },
      }),
    calendar: () => router.push('/personal/calendar'),
    budgets: () => openPlanning('budgets'),
  };

  const space = useMemo(
    () =>
      scope
        ? {
            txns: scope.txns,
            budgets: scope.budgets,
            upcoming: scope.upcoming,
            monthlyIncome: scope.monthlyIncome,
          }
        : undefined,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope?.txns, scope?.budgets, scope?.upcoming, scope?.monthlyIncome],
  );
  const verdict = useMonthVerdict(today, currency, space);
  const viewerId = useViewerId();
  const nudgeSeen = useDismissed(`home.verdictNudge.${today}`, viewerId);
  const addIncome =
    go.income ??
    (() =>
      router.push({
        pathname: '/personal/entry',
        params: { kind: 'income', repeats: '1', addRecurring: '1' },
      }));
  const statementRoute = scope?.askSpace
    ? `/captures/statement?space=${scope.askSpace}`
    : '/captures/statement';
  const verdictNudge = (() => {
    const n = verdict.nudge;
    if (!n || nudgeSeen.dismissed !== false) return null;
    const v = t.verdict;
    if (n.kind === 'lighter') {
      return fill(v.nudgeLighter, { amount: fmt(n.amount, currency) });
    }
    const label = t.categories[n.category as keyof typeof t.categories] ?? n.category ?? '';
    return fill(n.fixes === true ? v.nudgeFix : v.nudgeOver, {
      category: label,
      amount: fmt(n.amount, currency),
      n: String(n.skip),
      typical: fmt(n.typical, currency),
    });
  })();

  const [period, setPeriod] = useState<Period>(() => periodOf('week', today, WEEK_START));
  const base = useMemo(
    () => periodFigures({ txns, budgets, currency, period, weekStart: WEEK_START }),
    [txns, budgets, currency, period],
  );
  // A shared space has income plans, not income entries: that month's plan counts for each month
  // of the period that has begun.
  const figures = useMemo(() => {
    const monthly = scope?.monthlyIncome ?? 0n;
    if (monthly <= 0n || (period.kind !== 'month' && period.kind !== 'year')) return base;
    const income = monthly * BigInt(monthsOf(period).filter((m) => m <= today.slice(0, 7)).length);
    return income > 0n ? { ...base, income, saved: income - base.spent } : base;
  }, [base, scope?.monthlyIncome, period, today]);
  const current = containsDay(period, today);
  const personalUpcoming = usePersonalUpcoming(
    { txns: ledger.txns, recurrings: ledger.recurrings, currency, today },
    0,
  );
  const upcoming = scope ? scope.upcoming.map(billRow) : personalUpcoming;
  // What needs the person.
  const rent = scope
    ? []
    : rentItems({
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
  const shown = visibleNeeds(items, expanded);
  const hidden = items.length - shown.length;

  const done = recentlyPaid(scope ? scope.paidTxns : ledger.txns, today);
  const nudge = budgetNudge(budgets, txns, currency, today);
  // Week only: what falls due inside the week shown (and, for this week, what is already late).
  const coming = upcoming
    .filter((r) => {
      const date = r.date ?? today;
      return !r.raise && ((date >= period.from && date <= period.to) || (current && r.inDays < 0));
    })
    .slice(0, 5);

  const rowDate = (iso: string): string =>
    dateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));
  const p = t.period;
  const categoryLabel = (id: string | null): string =>
    id === null
      ? t.categories.other
      : (personalTxnCategoryLabel(
          id,
          (k) => t.categories[k as keyof typeof t.categories] ?? null,
        ) ??
        sourceLabel(id) ??
        t.categories.other);
  const spentTitle = current
    ? { day: p.spentToday, week: p.spentWeek, month: p.spentMonth, year: p.spentYear }[period.kind]
    : p.spentPast;
  const vs = { day: p.vsDay, week: p.vsWeek, month: p.vsMonth, year: p.vsYear }[period.kind];
  const deltaText =
    figures.delta === null || figures.delta === 0n
      ? null
      : fill(figures.delta > 0n ? p.deltaMore : p.deltaLess, {
          amount: wholeAmount(
            figures.delta < 0n ? -figures.delta : figures.delta,
            currency,
            locale,
          ),
          vs,
        });
  const longDay = (iso: string): string =>
    dateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T00:00:00Z`));
  const weekBars = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(period.from, i);
    const spent = figures.byDay[date] ?? 0n;
    return {
      date,
      spent,
      future: date > today,
      today: date === today,
      letter: dateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
        new Date(`${date}T00:00:00Z`),
      ),
      label: `${longDay(date)}, ${fmt(spent, currency)}`,
    };
  });
  const askChips = useMemo(
    () =>
      chooseAskChips({
        txns,
        currency,
        today,
        hasRepeating: scope ? scope.upcoming.length > 0 : ledger.recurrings.length > 0,
      }),
    [txns, currency, today, scope, ledger.recurrings],
  );
  const hasEntries = txns.some(
    (x) =>
      x.currency === currency &&
      (breakdown ? x.date >= period.from && x.date <= period.to : x.date <= today),
  );
  // The headline budget of the month in progress; the hero keeps its own bar for past months.
  const overview = current ? budgetsOverview(budgets, txns, month, currency) : null;
  const showCard = overview !== null;
  // Day: that day's entries (5); other periods: the latest few, newest first.
  const periodTxns = txns
    .filter(
      (x) =>
        x.currency === currency &&
        (!breakdown || (x.date >= period.from && x.date <= period.to)) &&
        ((breakdown && period.kind === 'day') || x.date <= today),
    )
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, period.kind === 'day' ? 5 : 3);

  return (
    <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
      <VerdictCard
        verdict={verdict}
        currency={currency}
        actions={{
          addIncome,
          addExpense: go.add,
          sms: () => router.push('/captures/messages'),
          statement: () => router.push(statementRoute as never),
          group: (id) => router.push({ pathname: '/group/[id]', params: { id } }),
        }}
        // A shared space's Home carries "See breakdown" inside the card, as a pill.
        household={shared}
        breakdown={shared ? { open: breakdown, onToggle: toggleBreakdown } : undefined}
      />
      {verdictNudge ? <VerdictNudge text={verdictNudge} onDismiss={nudgeSeen.dismiss} /> : null}
      {shared ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: breakdown }}
          onPress={toggleBreakdown}
          hitSlop={8}
          style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}
        >
          <Text tone="brand" style={{ fontWeight: '700' }}>
            {breakdown ? t.verdict.hideBreakdown : `${t.verdict.seeBreakdown} ${CHEVRON}`}
          </Text>
        </Pressable>
      )}
      {breakdown ? (
        <PeriodSwitch period={period} today={today} weekStart={WEEK_START} onChange={setPeriod} />
      ) : null}
      {breakdown ? (
        <StandardCard style={{ gap: theme.spacing.sm, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', end: theme.spacing.md, top: theme.spacing.sm }}>
            <PeriodArt
              kind={period.kind === 'day' || period.kind === 'month' ? 'wallet' : 'calendar'}
            />
          </View>
          <Text variant="micro" tone="muted" style={{ fontWeight: '700' }}>
            {spentTitle}
          </Text>
          <ValueTick value={fmt(figures.spent, currency)}>
            <Text
              tabular
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}
            >
              {fmt(figures.spent, currency)}
            </Text>
          </ValueTick>
          {deltaText ? (
            <Text
              variant="caption"
              style={{
                alignSelf: 'flex-start',
                fontWeight: '700',
                color: figures.delta! > 0n ? theme.color.negativeText : theme.color.incomeText,
              }}
            >
              {`${figures.delta! > 0n ? '↑' : '↓'} ${deltaText}`}
            </Text>
          ) : null}
          {period.kind === 'day' && figures.categories.length > 0 ? (
            <Row style={{ gap: theme.spacing.sm }}>
              {figures.categories.slice(0, 3).map((row) => (
                <Row
                  key={row.category ?? 'none'}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    gap: theme.spacing.xs,
                    alignItems: 'center',
                    padding: theme.spacing.xs,
                    borderRadius: theme.radius.md,
                    backgroundColor: theme.color.surfaceMuted,
                  }}
                >
                  <CategoryBadge category={row.category ?? 'other'} meta={null} size={28} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="micro" numberOfLines={1} style={{ fontWeight: '700' }}>
                      {categoryLabel(row.category)}
                    </Text>
                    <Text variant="micro" tone="muted" numberOfLines={1}>
                      {fmt(row.spent, currency)}
                    </Text>
                  </View>
                </Row>
              ))}
            </Row>
          ) : null}
          {period.kind === 'week' ? (
            <PeriodBars
              bars={weekBars}
              onPress={(date) => setPeriod(periodOf('day', date, WEEK_START))}
            />
          ) : null}
          {figures.budget && !showCard ? (
            <View style={{ gap: theme.spacing.xs }}>
              <CalmBar ratio={figures.budget.percent / 100} over={figures.budget.over} />
              <Text variant="caption" tone="muted">
                {fill(figures.budget.over ? p.budgetOver : p.budgetLeft, {
                  pct: figures.budget.percent,
                  limit: wholeAmount(figures.budget.limit, currency, locale),
                  left: wholeAmount(figures.budget.remaining, currency, locale),
                  over: wholeAmount(-figures.budget.remaining, currency, locale),
                })}
              </Text>
            </View>
          ) : null}
          {figures.income !== null ? (
            <Row style={{ gap: theme.spacing.sm }}>
              <Figure label={p.income} value={fmt(figures.income, currency)} />
              <Figure
                label={p.saved}
                value={
                  figures.saved! < 0n
                    ? `${MINUS}${fmt(-figures.saved!, currency)}`
                    : fmt(figures.saved!, currency)
                }
                negative={figures.saved! < 0n}
              />
            </Row>
          ) : null}
        </StandardCard>
      ) : null}

      {periodTxns.length > 0 ? (
        <View style={{ gap: theme.spacing.sm }}>
          <SectionHeader
            title={period.kind === 'day' ? p.entries : p.latest}
            action={{
              label: p.allTransactions,
              onPress: go.transactions,
            }}
          />
          {shared ? (
            // A shared space: each entry its own card, its date under the name.
            periodTxns.map((txn) => (
              <ListCard key={txn.id}>
                <TxnRow
                  category={txn.category}
                  note={txn.note}
                  title={txn.note?.trim() || categoryLabel(txn.category)}
                  subtitle={rowDate(txn.date)}
                  amount={txn.amount}
                  currency={txn.currency}
                  income={txn.kind === 'income'}
                  onPress={() => go.entry(txn.id)}
                />
              </ListCard>
            ))
          ) : (
            <ListCard>
              {periodTxns.map((txn, i) => (
                <TxnRow
                  key={txn.id}
                  divider={i > 0}
                  category={txn.category}
                  note={txn.note}
                  title={txn.note?.trim() || categoryLabel(txn.category)}
                  subtitle={categoryLabel(txn.category)}
                  amount={txn.amount}
                  currency={txn.currency}
                  income={txn.kind === 'income'}
                  onPress={() => go.entry(txn.id)}
                />
              ))}
            </ListCard>
          )}
        </View>
      ) : null}

      <AskCard
        today={today}
        space={scope?.askSpace}
        chips={askChips}
        categoryLabel={categoryLabel}
        tinted={shared}
      />

      {!hasEntries && verdict.status !== 'low' ? (
        <PersonalEmpty
          icon="receipt-outline"
          title={p.emptyTitle}
          body={p.emptyBody}
          action={t.personal.addExpense}
          onAction={go.add}
        />
      ) : null}

      {period.kind === 'month' || period.kind === 'year' ? (
        figures.categories.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader
              title={p.topCategories}
              action={{ label: p.reports, onPress: go.reports }}
            />
            <ListCard>
              <CategoryRows
                rows={figures.categories.slice(0, 3)}
                locale={locale}
                labelFor={categoryLabel}
                amountFor={(spent) => fmt(spent, currency)}
                onPressRow={
                  go.category
                    ? (category) => go.category!(category, period.from, period.to)
                    : undefined
                }
              />
            </ListCard>
          </View>
        ) : null
      ) : null}

      {period.kind === 'week' ? (
        <ComingUpList
          onSeeAll={go.calendar}
          rows={coming.map((row) => ({
            key: row.key,
            income: row.income,
            title: row.item
              ? titleOf(row.item, t.dates)
              : row.title || sourceLabel(row.category ?? null) || t.personal.expense,
            subtitle:
              row.amount !== undefined && row.currency ? fmt(row.amount, row.currency) : undefined,
            caption: rowDate(row.date ?? today),
            money:
              row.kind === 'bill' && row.amount !== undefined && row.currency
                ? {
                    category: row.category,
                    amount: row.amount,
                    currency: row.currency,
                    inDays: row.inDays,
                  }
                : undefined,
          }))}
        />
      ) : null}

      {current && done ? (
        <DoneLine
          text={
            done.count === 1
              ? fill(c.paidOne, {
                  title:
                    done.latest.note?.trim() ||
                    sourceLabel(done.latest.category) ||
                    t.personal.expense,
                  amount: fmt(done.latest.amount, done.latest.currency),
                  when: done.when === 'today' ? c.whenToday : c.whenYesterday,
                })
              : plural(locale, done.count, c.paidMany)
          }
        />
      ) : null}

      {!current ? null : scope ? (
        scope.needs
      ) : items.length > 0 ? (
        <NeedsYouCard
          title={plural(
            locale,
            items.length,
            period.kind === 'week' ? c.needsAttention : c.needsTitle,
          )}
          more={
            hidden > 0
              ? { label: fill(c.showMore, { n: String(hidden) }), onPress: () => setExpanded(true) }
              : expanded && items.length > 3
                ? { label: c.showLess, onPress: () => setExpanded(false) }
                : undefined
          }
        >
          {shown.map((item) => {
            if (item.kind === 'rent') {
              return (
                <RentNeedRow
                  key={item.key}
                  item={rent.find((x) => x.key === item.key)!}
                  actions={rentActions}
                />
              );
            }
            if (item.kind === 'bill') {
              const title =
                item.rule.note?.trim() || sourceLabel(item.rule.category) || t.personal.expense;
              const amount = fmt(item.rule.amount, item.rule.currency);
              return (
                <NeedRow
                  key={item.key}
                  icon="receipt-outline"
                  title={title}
                  subtitle={
                    item.inDays < 0
                      ? plural(locale, -item.inDays, c.billOverdue).replaceAll('{amount}', amount)
                      : fill(c.billDueToday, { amount })
                  }
                  subtitleTone={item.inDays < 0 ? 'negative' : 'muted'}
                  actions={[
                    {
                      label: c.markPaid,
                      accessibilityLabel: `${c.markPaid}, ${title}`,
                      onPress: () => void post(item.rule, item.date),
                    },
                  ]}
                />
              );
            }
            return (
              <UncategorizedNeedRow
                key={item.key}
                txns={item.txns}
                onPick={() => setCategorizing(item.txns[0]!)}
              />
            );
          })}
        </NeedsYouCard>
      ) : null}

      {showCard && overview ? (
        <StandardCard style={{ gap: theme.spacing.xs, overflow: 'hidden' }}>
          <View style={{ position: 'absolute', end: theme.spacing.md, top: theme.spacing.lg }}>
            <PeriodArt kind="target" />
          </View>
          <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
            <Text accessibilityRole="header" variant="subheading" style={{ fontWeight: '700' }}>
              {p.overallBudget}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${c.review}, ${p.overallBudget}`}
              hitSlop={10}
              onPress={go.budgets}
            >
              <Text tone="brand" style={{ fontWeight: '700' }}>
                {`${c.review} ${CHEVRON}`}
              </Text>
            </Pressable>
          </Row>
          <Text
            tabular
            style={{
              fontSize: 26,
              lineHeight: 32,
              fontWeight: '800',
              color: overview.over ? theme.color.negativeText : theme.color.brand,
            }}
          >
            {fill(p.pctUsed, { pct: String(overview.percent) })}
          </Text>
          <Text variant="caption" tone="muted">
            {overview.over
              ? fill(c.budgetOver, { amount: wholeAmount(-overview.remaining, currency, locale) })
              : fill(c.budgetLeft, { amount: wholeAmount(overview.remaining, currency, locale) })}
          </Text>
          <View style={{ marginTop: theme.spacing.xs }}>
            <CalmBar ratio={overview.percent / 100} over={overview.over} />
          </View>
        </StandardCard>
      ) : null}

      {current && nudge && (!showCard || nudge.category !== null) ? (
        <NudgeRow
          title={fill(c.budgetUsed, {
            name: nudge.category
              ? (t.categories[nudge.category as keyof typeof t.categories] ?? nudge.category)
              : t.personal.overall,
            pct: String(nudge.percent),
          })}
          body={
            nudge.remaining < 0n
              ? fill(c.budgetOver, { amount: fmt(-nudge.remaining, currency) })
              : nudge.daysLeft > 0
                ? plural(locale, nudge.daysLeft, c.budgetLeftDays).replaceAll(
                    '{amount}',
                    fmt(nudge.remaining, currency),
                  )
                : fill(c.budgetLeft, { amount: fmt(nudge.remaining, currency) })
          }
          action={c.review}
          onAction={go.budgets}
        />
      ) : null}

      <CategorizeSheet
        visible={categorizing !== null}
        onClose={() => setCategorizing(null)}
        onPick={(key) => {
          const txn = categorizing;
          setCategorizing(null);
          if (!txn) return;
          // The same record the entry form writes, only the category changed.
          attempt(
            upsert.mutateAsync(
              entryRecord({ ...txn, category: key, note: txn.note ?? null }, null, { txn }),
            ),
          );
        }}
      />
    </View>
  );
}

/** Entries without a category, one row with Pick category: Personal's Home and a household's. */
export function UncategorizedNeedRow({
  txns,
  onPick,
}: {
  txns: readonly PersonalTxn[];
  onPick: () => void;
}) {
  const { t, locale } = useStrings();
  const c = t.calm;
  const fmt = useWealthMoney();
  return (
    <NeedRow
      icon="pricetag-outline"
      iconTone="positive"
      title={plural(locale, txns.length, c.uncatTitle)}
      subtitle={txns
        .slice(0, 2)
        .map((x) => `${x.note?.trim() || '—'} ${fmt(x.amount, x.currency)}`)
        .join(' · ')}
      actions={[{ label: c.pickCategory, tone: 'positive', onPress: onPick }]}
    />
  );
}

/** The category picker sheet behind Pick category. */
export function CategorizeSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (key: string) => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      padded={false}
      closeLabel={t.common.close}
      style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.lg, gap: 14 }}
    >
      <Text style={{ fontSize: 20, fontWeight: '800' }}>{t.personalHome.categorize}</Text>
      <CategoryPicker wrap value={null} onChange={onPick} />
    </Sheet>
  );
}

/** One rent still to collect, with Remind and Mark received: Personal's Home and a household's. */
export function RentNeedRow({
  item: r,
  actions,
}: {
  item: RentItem;
  actions: ReturnType<typeof useRentActions>;
}) {
  const { t, locale } = useStrings();
  const c = t.calm;
  const fmt = useWealthMoney();
  const amount = fmt(r.amount, r.currency);
  return (
    <NeedRow
      icon="home-outline"
      title={fill(c.rentTitle, { unit: r.unit, amount })}
      subtitle={
        r.inDays < 0
          ? plural(locale, -r.inDays, c.daysOverdue)
          : fill(c.rentDueToday, { tenant: r.tenant })
      }
      subtitleTone={r.inDays < 0 ? 'negative' : 'muted'}
      actions={[
        {
          label: c.remind,
          icon: 'notifications-outline',
          onPress: () => actions.remind(r, amount),
        },
        {
          label: c.markReceived,
          icon: 'checkmark',
          primary: true,
          onPress: () => actions.markReceived(r),
        },
      ]}
    />
  );
}

function Figure({
  label,
  value,
  negative = false,
}: {
  label: string;
  value: string;
  negative?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flex: 1,
        gap: 2,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.md,
        backgroundColor: theme.color.surfaceMuted,
      }}
    >
      <Text variant="micro" tone="muted">
        {label}
      </Text>
      <Text
        tabular
        numberOfLines={1}
        style={{ fontWeight: '700', color: negative ? theme.color.negativeText : theme.color.text }}
      >
        {value}
      </Text>
    </View>
  );
}
