/**
 * The household home: what a couple's or a family's group opens on. It IS the Personal home
 * (`PersonalToday` under Personal's own tab header): the same Day | Week | Month | Year switch,
 * summary card, sections and spacing, with the group's shared expenses, bills and income plans in
 * place of the owner's ledger (`PeriodScope`). A balance card adds the one thing a shared ledger
 * has that a personal one cannot: who owes whom.
 * Bills, Income and Upcoming open in place; the full expense list, balances and settle-up sit on
 * the ledger screen (`?view=ledger`).
 */
import { useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';

import {
  billUpcoming,
  billsMonthlyTotal,
  incomeTotal,
  mergeHouseholdUpcoming,
  monthlySpend,
  formatParts,
  money,
  isPoolGroup,
  perDayLeft,
  type CurrencyCode,
  type HouseholdUpcoming,
} from '@waves/core';
import { directionalIcon, iconSize, Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import {
  BillsTab,
  IncomeTab,
  PlanningTab,
  UpcomingTab,
  type HouseholdData,
} from '@/components/household/HouseholdTabs';
import { HouseholdTabHeader } from '@/components/household/HouseholdTabHeader';
import { PersonalToday, RentNeedRow, type PeriodScope } from '@/components/personal/PersonalToday';
import { useRentActions } from '@/components/calm/useRentActions';
import { rentItems } from '@/lib/calm/rentDue';
import { usePersonalWealth } from '@/data/personalWealth';
import { NeedRow, NeedsYouCard } from '@/components/calm/NeedsYouCard';
import { ListCard, ListItem, RowTile, StandardCard } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { MonthPill } from '@/components/personal/PersonalHomeParts';
import { useBlockedUsers } from '@/data/blocked';
import { useGroupIncome } from '@/data/groupIncome';
import { useHouseholdLedger } from '@/data/householdLedger';
import { groupRentalsSummary, hasGroupRentals } from '@/lib/rentalScope';
import { occurrenceIds, useGroupRecurring, useMarkBillPaid } from '@/data/groupRecurring';
import {
  memberLookup,
  useGroup,
  useGroupBudget,
  useGroupLedger,
  useGroupRealtime,
} from '@/data/hooks';
import { todayIso, useGroupRecords, usePersonalLedger } from '@/data/personal';
import { isGhost } from '@/data/types';
import { fill, plural, useStrings, type UiStrings } from '@/i18n';
import { usePersonalAmountsHidden } from '@/lib/amountsHidden';
import { useViewerId } from '@/lib/auth';
import { compactAmount } from '@/lib/householdHome';
import { householdNeeds, soleCounterparty } from '@/lib/householdToday';
import { memberNameById } from '@/lib/memberName';
import {
  barMove,
  householdBalancesRoute,
  householdBarRoute,
  householdLocalBack,
  householdViewFor,
} from '@/lib/householdTab';
import { monthLabel } from '@/lib/monthNav';
import { router, runBarMove, useGoBack } from '@/lib/navigation';
import {
  householdHomeButtons,
  householdScanAction,
  runHouseholdAction,
  type HouseholdAction,
  type HouseholdEntry,
} from '@/lib/householdEntries';
import { usePullRefresh } from '@/lib/pullRefresh';

type HTab = 'overview' | 'planning' | 'bills' | 'upcoming' | 'income';

const UPCOMING_DAYS = 30;

const tabFor = (hh?: string): HTab => householdViewFor(hh);

export function HouseholdScreen({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const c = t.calm;
  const wmoney = useWealthMoney();
  const viewerId = useViewerId();
  const pull = usePullRefresh();
  const clearance = useTabBarClearance();
  const goBack = useGoBack('/');
  const { blockedIds } = useBlockedUsers();
  const { hidden } = usePersonalAmountsHidden();
  useGroupRealtime(groupId);

  const { group, everyone, expenses } = useGroup(groupId);
  const { rules } = useGroupRecurring(groupId);
  const { plans } = useGroupIncome(groupId);
  const budget = useGroupBudget(groupId);
  const markBillPaid = useMarkBillPaid(groupId);
  const [paidKeys, setPaidKeys] = useState<ReadonlySet<string>>(new Set());
  // The bar's Planning tab arrives as `?hh=planning`; Home is the bare route.
  const { hh } = useLocalSearchParams<{ hh?: string }>();
  const [tab, setTab] = useState<HTab>(tabFor(hh));
  // A bar tap changes `hh`: follow it during render (no effect needed).
  const [seenHh, setSeenHh] = useState(hh);
  if (seenHh !== hh) {
    setSeenHh(hh);
    setTab(tabFor(hh));
  }
  // Hardware Back inside a local view returns to the view the route is on (Overview, or the
  // bar's Planning), consuming the press; on that view itself Back is the bar's or the stack's.
  const localBack = householdLocalBack(tab, hh) as HTab | null;
  useEffect(() => {
    if (localBack === null) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setTab(localBack);
      return true;
    });
    return () => listener.remove();
  }, [localBack]);
  const backPress = () => (tab === 'overview' ? goBack() : hh ? router.back() : setTab('overview'));
  const ledger = useGroupLedger(groupId, viewerId);

  const currency = group.data?.default_currency ?? 'INR';
  const today = todayIso();
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const nameOf = (memberId: string | null): string =>
    memberNameById(lookup, memberId, {
      viewerId,
      blocked: blockedIds,
      someone: t.misc.someone,
      leftLabel: t.misc.memberLeft,
    });
  const fmt = (minor: bigint): string =>
    hidden
      ? BALANCE_MASK
      : compactAmount(formatParts(money(minor, currency as CurrencyCode), { locale }));

  const live = useMemo(
    () => expenses.rows.filter((row) => row.currentVersion && !row.deleted_at),
    [expenses.rows],
  );
  const month = today.slice(0, 7);
  const { txns: spendTxns, budgets: overallBudget } = useHouseholdLedger(groupId);
  const history = useMemo(
    () =>
      monthlySpend(
        live.map((row) => ({
          date: row.currentVersion!.expense_date,
          amount: BigInt(row.currentVersion!.amount),
          currency: row.currentVersion!.currency,
        })),
        currency,
        `${month}-01`,
      ),
    [live, currency, month],
  );
  const spent = history[history.length - 1]?.total ?? 0n;
  // Rent received this month in the household's own rentals counts as income.
  const rentalRecords = useGroupRecords(hasGroupRentals(group.data?.type) ? groupId : undefined);
  const rentals = useMemo(
    () => groupRentalsSummary(rentalRecords, month, currency),
    [rentalRecords, month, currency],
  );
  const income = incomeTotal(plans, currency) + rentals.received;
  // Rent still to collect from the household's own tenants, next to its bills (as on Personal).
  const wealth = usePersonalWealth(groupId);
  const records = usePersonalLedger(groupId);
  const rentActions = useRentActions(groupId, today);
  const rent = rentItems({
    properties: wealth.properties,
    tenancies: wealth.tenancies,
    recurrings: records.recurrings,
    txns: records.txns,
    today,
    horizonDays: 0,
    fallbackCurrency: currency,
  }).filter((r) => r.currency === currency);
  const budgetMinor = budget.data?.amountMinor ?? null;
  const limit =
    budgetMinor !== null && budgetMinor > 0n ? budgetMinor : income > 0n ? income : null;

  const upcoming = useMemo(
    () =>
      mergeHouseholdUpcoming([billUpcoming(rules, today, UPCOMING_DAYS)], 0).filter(
        (row) => row.currency === currency,
      ),
    [rules, today, currency],
  );
  // A bill whose occurrence is already a live expense (this phone, another
  // phone or the server's generator) is paid: its row goes.
  const liveIds = useMemo(() => new Set(live.map((row) => row.id)), [live]);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const paid = new Set<string>();
      for (const row of upcoming)
        if (row.kind === 'bill' && row.ruleId)
          if (liveIds.has((await occurrenceIds(row.ruleId, row.date)).expenseId)) paid.add(row.key);
      if (!cancelled) setPaidKeys(paid);
    })();
    return () => {
      cancelled = true;
    };
  }, [upcoming, liveIds]);
  const openUpcoming = useMemo(
    () => upcoming.filter((row) => !paidKeys.has(row.key)),
    [upcoming, paidKeys],
  );
  const onMarkPaid = async (row: HouseholdUpcoming): Promise<void> => {
    const rule = rules.find((r) => r.id === row.ruleId);
    if (!rule) return;
    await markBillPaid(rule, row.date);
    setPaidKeys((prev) => new Set(prev).add(row.key));
  };
  const recent = [...live]
    .sort((a, b) =>
      a.currentVersion!.expense_date === b.currentVersion!.expense_date
        ? b.created_at.localeCompare(a.created_at)
        : b.currentVersion!.expense_date.localeCompare(a.currentVersion!.expense_date),
    )
    .slice(0, 3);

  // Bar destinations move like the bar's own taps (this is the group root): same-screen views
  // swap params in place, Reports and Members push, so Home is never rebuilt and Back is Home.
  const barTo = (href: string): void => runBarMove(barMove(['group', '[id]'], href), href as never);
  const toLedger = (which?: 'balances'): void =>
    barTo(which ? householdBalancesRoute(groupId) : householdBarRoute(groupId, 'transactions'));

  // Destinations live in lib/householdEntries (pinned by tests); the screen adds labels and icons.
  const deps = {
    router: { push: router.push, replace: barTo },
    showView: (v: 'bills' | 'income' | 'upcoming') => setTab(v),
    openMore: () => undefined, // The household has no More menu: its tools are rows on Home.
  };
  const go = (action: HouseholdAction) => () => runHouseholdAction(action, deps);
  const pick = (entries: HouseholdEntry[], key: string): HouseholdAction =>
    entries.find((entry) => entry.key === key)!.action;
  const buttons = householdHomeButtons(groupId);
  if (!group.data) return <View style={{ flex: 1 }} />;

  const perDay = limit !== null ? perDayLeft(limit - spent, today) : 0n;

  const data: HouseholdData = {
    groupId,
    currency,
    hidden,
    fmt,
    nameOf,
    isGhostMember: (id) => {
      const member = lookup.get(id);
      return member ? isGhost(member) : false;
    },
    rules,
    plans,
    upcoming: openUpcoming,
    onMarkPaid,
    spent,
    income,
    limit,
    recent,
    perDay,
    billsMonthly: billsMonthlyTotal(rules, currency),
    monthPill: (
      <MonthPill label={monthLabel(month, locale)} spokenLabel={t.personal.dash.pickMonth} />
    ),
    onTab: setTab,
    onLedger: toLedger,
  };

  const myBalance = ledger.myBalance;
  const balanceText =
    ledger.groupSettled || myBalance === 0n
      ? t.allSettled
      : myBalance > 0n
        ? t.youAreOwed
        : t.youOwe;
  const settled = ledger.groupSettled || myBalance === 0n;
  // "You owe Priya 500", not just "You owe": name the one person when there is only one.
  const other = soleCounterparty(ledger.transfers, ledger.myMemberId, currency);
  const amountText = fmt(myBalance < 0n ? -myBalance : myBalance);
  const namedLine =
    other === null || settled
      ? null
      : fill(myBalance > 0n ? t.homeToday.owesYou : t.homeToday.youOweName, {
          name: nameOf(other),
          amount: amountText,
        });
  const owedText = namedLine ?? balanceText;
  // Share it: nobody owes anybody, so a settled pot shows no balance card at all.
  const showBalance = !(isPoolGroup(group.data) && settled);
  const needs = householdNeeds({
    upcoming: openUpcoming,
    settled: settled || isPoolGroup(group.data),
  });
  const needsNode =
    needs.length + rent.length > 0 ? (
      <NeedsYouCard title={plural(locale, needs.length + rent.length, c.needsTitle)}>
        {rent.map((r) => (
          <RentNeedRow key={r.key} item={r} actions={rentActions} />
        ))}
        {needs.map((need) =>
          need.kind === 'settle' ? (
            <NeedRow
              key={need.key}
              icon="swap-horizontal-outline"
              title={namedLine ?? `${balanceText} ${amountText}`}
              subtitle={t.household.whoPaid}
              actions={[{ label: t.settleUp, onPress: go(pick(buttons, 'balance')) }]}
            />
          ) : (
            <NeedRow
              key={need.key}
              icon="receipt-outline"
              title={need.title}
              subtitle={
                need.inDays < 0
                  ? plural(locale, -need.inDays, c.billOverdue).replaceAll(
                      '{amount}',
                      wmoney(need.amount, need.currency as CurrencyCode),
                    )
                  : fill(c.billDueToday, {
                      amount: wmoney(need.amount, need.currency as CurrencyCode),
                    })
              }
              subtitleTone={need.inDays < 0 ? 'negative' : 'muted'}
              actions={[
                {
                  label: c.markPaid,
                  accessibilityLabel: `${c.markPaid}, ${need.title}`,
                  onPress: () => void onMarkPaid(need),
                },
              ]}
            />
          ),
        )}
      </NeedsYouCard>
    ) : (
      <View style={{ gap: 2, paddingVertical: theme.spacing.sm }}>
        <Text variant="subheading">{c.allSet}</Text>
        <Text variant="caption" tone="muted">
          {c.allSetHelp}
        </Text>
      </View>
    );
  const scope: PeriodScope = {
    txns: spendTxns,
    budgets: overallBudget,
    upcoming: openUpcoming,
    monthlyIncome: income,
    needs: needsNode,
    go: {
      entry: (id) => router.push(`/group/${groupId}/expense/${id}` as never),
      add: () => router.push(`/group/${groupId}/add-expense` as never),
      transactions: () => barTo(householdBarRoute(groupId, 'transactions')),
      reports: () => barTo(householdBarRoute(groupId, 'reports')),
      calendar: () => router.push(`/group/${groupId}/calendar` as never),
      budgets: () => router.push(`/group/${groupId}/budget` as never),
    },
  };
  const rentalsOn = hasGroupRentals(group.data.type);
  const tools: {
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    title: string;
    onPress: () => void;
  }[] = [
    { key: 'add', icon: 'add-circle-outline', title: t.personal.addExpense, onPress: scope.go.add },
    {
      key: 'scan',
      icon: 'scan-outline',
      title: t.scanBill,
      // Stamped at the tap, so each scan opens the capture screen fresh.
      onPress: () => runHouseholdAction(householdScanAction(groupId), deps),
    },
    ...(rentalsOn
      ? [
          {
            key: 'rentals',
            icon: 'home-outline' as const,
            title: t.comingUp.tileRentals,
            onPress: () => router.push({ pathname: '/rentals', params: { space: groupId } }),
          },
          {
            key: 'vehicles',
            icon: 'car-outline' as const,
            title: t.vehicles.vehicles,
            onPress: () => router.push({ pathname: '/vehicles', params: { space: groupId } }),
          },
        ]
      : []),
    {
      key: 'budgets',
      icon: 'speedometer-outline',
      title: t.comingUp.tileBudgets,
      onPress: scope.go.budgets,
    },
    {
      key: 'calendar',
      icon: 'calendar-outline',
      title: t.comingUp.seeCalendar,
      onPress: scope.go.calendar,
    },
    {
      key: 'recap',
      icon: 'bar-chart-outline',
      title: t.allActions.tiles.recap,
      onPress: () => router.push({ pathname: '/personal/recap', params: { space: groupId } }),
    },
    {
      key: 'ask',
      icon: 'sparkles-outline',
      title: t.spendingAsk.title,
      onPress: () => router.push({ pathname: '/personal/ask', params: { space: groupId } }),
    },
    {
      key: 'categories',
      icon: 'pricetags-outline',
      title: t.personal.dash.toolCategories,
      onPress: () => router.push('/settings/categories' as never),
    },
    {
      key: 'big',
      icon: 'receipt-outline',
      title: t.comingUp.bigTitle,
      onPress: () => router.push(`/group/${groupId}/bigbills` as never),
    },
  ];

  return (
    <Screen edges={[]}>
      {/* Only the shown pane draws the header: the hidden Home stays mounted behind the ledger. */}
      <HouseholdTabHeader
        groupId={groupId}
        title={tab === 'overview' ? undefined : tabTitle(tab, t)}
        onBack={backPress}
        onBell={go(pick(buttons, 'bell'))}
      />
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: clearance + 96, gap: theme.spacing.md }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={pull.refreshing}
            onRefresh={pull.onRefresh}
            tintColor={theme.color.brand}
          />
        }
      >
        {tab === 'overview' ? (
          <>
            <PersonalToday today={today} currency={currency} scope={scope} />
            <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
              {/* Who owes whom: the one thing a shared ledger has that a personal one cannot. */}
              {showBalance ? (
                <StandardCard style={{ padding: 0 }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.household.whoPaid}. ${namedLine ?? `${balanceText}${myBalance === 0n ? '' : ` ${amountText}`}`}`}
                    onPress={go(pick(buttons, 'balance'))}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.spacing.md,
                      padding: theme.spacing.lg,
                      opacity: pressed ? 0.7 : 1,
                    })}
                  >
                    <Ionicons
                      name="swap-horizontal-outline"
                      size={iconSize.md}
                      color={theme.color.brand}
                    />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text variant="caption" tone="muted" numberOfLines={1}>
                        {t.household.whoPaid}
                      </Text>
                      <Text numberOfLines={1} style={{ fontWeight: '700' }}>
                        {owedText}
                      </Text>
                    </View>
                    {myBalance !== 0n && namedLine === null ? (
                      <Text
                        numberOfLines={1}
                        style={{
                          fontWeight: '700',
                          color: myBalance > 0n ? theme.color.positive : theme.color.negative,
                        }}
                      >
                        {amountText}
                      </Text>
                    ) : null}
                    <Ionicons
                      name={directionalIcon('chevron-forward')}
                      size={iconSize.sm}
                      color={theme.color.textMuted}
                    />
                  </Pressable>
                </StandardCard>
              ) : null}
              {/* Personal's Money tools, one row each, so nothing is orphaned. */}
              <ListCard>
                {tools.map((tool, i) => (
                  <ListItem
                    key={tool.key}
                    divider={i > 0}
                    onPress={tool.onPress}
                    accessibilityLabel={tool.title}
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons name={tool.icon} size={iconSize.lg} color={theme.color.brand} />
                      </RowTile>
                    }
                    title={tool.title}
                    chevron
                  />
                ))}
              </ListCard>
            </View>
          </>
        ) : (
          <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
            {tab === 'planning' ? <PlanningTab data={data} /> : null}
            {tab === 'bills' ? <BillsTab data={data} /> : null}
            {tab === 'upcoming' ? <UpcomingTab data={data} /> : null}
            {tab === 'income' ? <IncomeTab data={data} /> : null}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const tabTitle = (tab: HTab, t: UiStrings): string =>
  tab === 'planning'
    ? t.personalHome.navPlanning
    : tab === 'bills'
      ? t.hhome.tabBills
      : tab === 'income'
        ? t.hhome.tabIncome
        : t.hhome.tabUpcoming;
