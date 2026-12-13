import { safeBig } from '@/lib/safeBig';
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
import { BackHandler, RefreshControl, ScrollView, View } from 'react-native';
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
  type PersonalTxn,
  perDayLeft,
  type CurrencyCode,
  type HouseholdUpcoming,
  fallbackCurrency,
} from '@waves/core';
import { Screen, useTabBarClearance, useTheme } from '@waves/ui';
import { ledgerDrillRoute } from '@/lib/ledgerDrill';

import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import {
  BillsTab,
  BudgetCard,
  IncomeTab,
  PlanningTab,
  UpcomingTab,
  type HouseholdData,
} from '@/components/household/HouseholdTabs';
import { HouseholdTabHeader } from '@/components/household/HouseholdTabHeader';
import {
  HouseholdTabScreen,
  useHouseholdDashboardHeader,
} from '@/components/household/HouseholdTabScreen';
import { DashboardActions, type DashboardAction } from '@/components/dashboard/DashboardActions';
import { DashboardScreen } from '@/components/dashboard/DashboardScreen';
import { DashboardStats, type DashboardStat } from '@/components/dashboard/DashboardStats';
import { HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { dueSummary } from '@/lib/dashboardFigures';
import {
  CategorizeSheet,
  PersonalToday,
  RentNeedRow,
  UncategorizedNeedRow,
  type PeriodScope,
} from '@/components/personal/PersonalToday';
import { useRentActions } from '@/components/calm/useRentActions';
import { rentItems } from '@/lib/calm/rentDue';
import { usePersonalWealth } from '@/data/personalWealth';
import { NeedRow, NeedsYouCard } from '@/components/calm/NeedsYouCard';
import { useWealthMoney } from '@/components/wealth/parts';
import { MonthPill, PrivacyPill } from '@/components/personal/PersonalHomeParts';
import { useBlockedUsers } from '@/data/blocked';
import { useGroupIncome } from '@/data/groupIncome';
import { useHouseholdLedger } from '@/data/householdLedger';
import { groupWriteFromRow } from '@/lib/assistantComplete';
import { uncategorizedTxns } from '@/lib/calm/needsYou';
import { friendlyError } from '@/lib/errors';
import { useToast } from '@/lib/toast';
import { groupRentalsSummary, hasGroupRentals } from '@/lib/rentalScope';
import { occurrenceIds, useGroupRecurring, useMarkBillPaid } from '@/data/groupRecurring';
import {
  memberLookup,
  useGroup,
  useGroupBudget,
  useGroupLedger,
  useGroupRealtime,
  useWriteExpense,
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
import { router, runBarMove } from '@/lib/navigation';
import {
  householdHomeButtons,
  runHouseholdAction,
  type HouseholdAction,
  type HouseholdEntry,
} from '@/lib/householdEntries';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { usePullRefresh } from '@/lib/pullRefresh';
import { useCalmScreens } from '@/lib/calmScreens';
import { FamilyCalm } from '@/components/calmScreens/FamilyCalm';

type HTab = 'overview' | 'planning' | 'bills' | 'upcoming' | 'income';

const UPCOMING_DAYS = 30;

const tabFor = (hh?: string): HTab => householdViewFor(hh);

export function HouseholdScreen({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const toast = useToast();
  const c = t.calm;
  const wmoney = useWealthMoney();
  const viewerId = useViewerId();
  const pull = usePullRefresh();
  // The calm Family home for assigned testers who have it on (Settings → Try the new screens).
  const calm = useCalmScreens();
  const clearance = useTabBarClearance();
  const { blockedIds } = useBlockedUsers();
  const { hidden, ready: hiddenReady, toggle: toggleHidden } = usePersonalAmountsHidden();
  useGroupRealtime(groupId);

  const { group, everyone, members, expenses } = useGroup(groupId);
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
  // The overview is a space root, like Personal: no back arrow (you switch spaces from the
  // pill). Inner tabs keep one: back to their bar entry, or to the overview.
  const backPress = () => (hh ? router.back() : setTab('overview'));
  const ledger = useGroupLedger(groupId, viewerId);

  const currency = group.data?.default_currency ?? fallbackCurrency();
  const today = todayIso();
  const lookup = useMemo(() => memberLookup(everyone.data), [everyone.data]);
  const nameOf = (memberId: string | null): string =>
    memberNameById(lookup, memberId, {
      viewerId,
      blocked: blockedIds,
      someone: t.misc.someone,
      leftLabel: t.misc.memberLeft,
    });
  const fmt = (minor: bigint, inCurrency: string = currency): string =>
    hidden
      ? BALANCE_MASK
      : compactAmount(formatParts(money(minor, inCurrency as CurrencyCode), { locale }));

  const live = useMemo(
    () => expenses.rows.filter((row) => row.currentVersion && !row.deleted_at),
    [expenses.rows],
  );
  const month = today.slice(0, 7);
  const { txns: spendTxns, budgets: overallBudget } = useHouseholdLedger(groupId);
  const writeExpense = useWriteExpense(groupId);
  const [categorizing, setCategorizing] = useState<PersonalTxn | null>(null);
  // The expense's own next version with only the category changed (the split is the stored one).
  const recategorize = (category: string): void => {
    const txn = categorizing;
    setCategorizing(null);
    const version = txn ? expenses.rows.find((row) => row.id === txn.id)?.currentVersion : null;
    if (!txn || !version) return;
    void writeExpense
      .mutateAsync({
        ...groupWriteFromRow({ expenseId: txn.id, version }),
        category,
        categoryMeta: null,
        baseVersionNo: version.version_no,
      })
      .catch(() => undefined);
  };
  const history = useMemo(
    () =>
      monthlySpend(
        live.flatMap((row) => {
          const amount = safeBig(row.currentVersion!.amount);
          return amount === null
            ? []
            : [
                {
                  date: row.currentVersion!.expense_date,
                  amount,
                  currency: row.currentVersion!.currency,
                },
              ];
        }),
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
    try {
      await markBillPaid(rule, row.date);
    } catch (caught) {
      toast.show(friendlyError(caught, t.couldNotSave, 'household.bill.markPaid'), 'negative');
      throw caught;
    }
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
  // The dashboard's header: the household's name (opens the switcher), bell, mic and ⋮.
  // The same header row every household bar tab wears (`HouseholdTabScreen`).
  const head = useHouseholdDashboardHeader(groupId, {
    subtitle: t.hhome.sharedNote,
    subtitleIcon: 'people-outline',
    onBell: go(pick(buttons, 'bell')),
  });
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
  // `myBalance` is in `ledger.myCurrency` (another bucket when square in the group's).
  const other = soleCounterparty(ledger.transfers, ledger.myMemberId, ledger.myCurrency);
  const amountText = fmt(myBalance < 0n ? -myBalance : myBalance, ledger.myCurrency);
  const namedLine =
    other === null || settled
      ? null
      : fill(myBalance > 0n ? t.homeToday.owesYou : t.homeToday.youOweName, {
          name: nameOf(other),
          amount: amountText,
        });
  // Share it: nobody owes anybody, so a settled pot shows no balance card at all.
  const showBalance = !(isPoolGroup(group.data) && settled);
  const needs = householdNeeds({
    upcoming: openUpcoming,
    settled: settled || isPoolGroup(group.data),
  });
  const uncategorized = uncategorizedTxns(spendTxns, month, currency);
  const needsNode =
    needs.length + rent.length + uncategorized.length > 0 ? (
      <NeedsYouCard
        title={plural(locale, needs.length + rent.length + uncategorized.length, c.needsTitle)}
      >
        {rent.map((r) => (
          <RentNeedRow key={r.key} item={r} actions={rentActions} />
        ))}
        {uncategorized.length > 0 ? (
          <UncategorizedNeedRow
            txns={uncategorized}
            onPick={() => setCategorizing(uncategorized[0]!)}
          />
        ) : null}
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
                  onPress: () => void onMarkPaid(need).catch(() => undefined),
                },
              ]}
            />
          ),
        )}
      </NeedsYouCard>
    ) : null;
  const scope: PeriodScope = {
    txns: spendTxns,
    budgets: overallBudget,
    upcoming: openUpcoming,
    monthlyIncome: income,
    askSpace: groupId,
    needs: needsNode,
    // A shared entry has no posting rule: any entry paid today or yesterday is Done.
    paidTxns: spendTxns.map((x) => ({ ...x, recurringId: x.id })),
    go: {
      entry: (id) => router.push(`/group/${groupId}/expense/${id}` as never),
      add: () => router.push(`/group/${groupId}/add-expense` as never),
      transactions: () => barTo(householdBarRoute(groupId, 'transactions')),
      reports: () => barTo(householdBarRoute(groupId, 'reports')),
      category: (category: string | null, from: string, to: string) =>
        barTo(ledgerDrillRoute(groupId, category, from, to, currency)),
      calendar: () => router.push(`/group/${groupId}/calendar` as never),
      budgets: () => router.push(`/group/${groupId}/budget` as never),
      income: () => router.push(`/group/${groupId}/income-edit` as never),
    },
  };
  const categorize = (
    <CategorizeSheet
      visible={categorizing !== null}
      onClose={() => setCategorizing(null)}
      onPick={recategorize}
    />
  );
  if (tab === 'overview') {
    const masked = hidden || !hiddenReady;
    const due = dueSummary(openUpcoming, currency);
    const pool = isPoolGroup(group.data);
    const stats: DashboardStat[] = [
      // Who owes whom: the one thing a shared ledger has that a personal one cannot.
      ...(showBalance
        ? [
            {
              key: 'balance',
              icon: 'swap-horizontal-outline' as const,
              tone: settled
                ? ('brand' as const)
                : myBalance > 0n
                  ? ('positive' as const)
                  : ('negative' as const),
              label: t.household.whoPaid,
              value: settled ? t.allSettled : amountText,
              notMoney: settled,
              detail: settled ? null : (namedLine ?? balanceText),
              onPress: go(pick(buttons, 'balance')),
            },
          ]
        : []),
      {
        key: 'income',
        icon: 'arrow-down',
        tone: 'positive',
        label: t.period.income,
        value: fmt(income),
        onPress: () => setTab('income'),
      },
      {
        key: 'due',
        icon: 'calendar-outline',
        tone: due.overdue ? 'negative' : 'warning',
        label: t.dashboard.dueWeek,
        value: fmt(due.total),
        detail: due.count > 0 ? plural(locale, due.count, t.dashboard.dueCount) : null,
        onPress: () => setTab('upcoming'),
      },
    ];
    const actions: DashboardAction[] = [
      {
        key: 'history',
        label: t.dashboard.history,
        icon: 'list-outline',
        onPress: () => barTo(householdBarRoute(groupId, 'transactions')),
      },
      {
        key: 'plan',
        label: t.dashboard.plan,
        icon: 'speedometer-outline',
        onPress: () => setTab('planning'),
      },
      // Share it: nobody owes anybody, so a pot has no Settle up.
      ...(pool
        ? []
        : [
            {
              key: 'settle',
              label: t.homeDash.settleUp,
              icon: 'swap-horizontal' as const,
              onPress: go(pick(buttons, 'balance')),
            },
          ]),
      {
        key: 'ask',
        label: t.dashboard.ask,
        icon: 'chatbubble-ellipses-outline',
        onPress: () => router.push(`/personal/ask?space=${groupId}` as never),
      },
      // Rightmost, under the thumb, filled: the one reached for most.
      {
        key: 'add',
        label: t.homeDash.addExpense,
        icon: 'add',
        primary: true,
        onPress: () => router.push(`/group/${groupId}/add-expense` as never),
      },
    ];
    if (calm) {
      const k = t.calmScreens;
      const monthName = dateTimeFormat(locale, { month: 'long' }).format(new Date());
      return (
        <FamilyCalm
          groupId={groupId}
          today={today}
          currency={currency}
          scope={scope}
          members={members.data ?? []}
          viewerId={viewerId}
          nameOf={(member) => nameOf(member.id)}
          fmt={fmt}
          onBell={go(pick(buttons, 'bell'))}
          overlays={categorize}
          tiles={[
            {
              key: 'spent',
              tint: 'sky',
              label: fill(k.familySpentIn, { month: monthName }),
              value: fmt(spent),
              sub:
                limit === null
                  ? undefined
                  : fill(spent <= limit ? k.familyUnderPlan : k.familyOverPlan, {
                      amount: fmt(spent <= limit ? limit - spent : spent - limit),
                    }),
              onPress: scope.go.transactions,
            },
            {
              key: 'income',
              tint: 'mint',
              label: t.period.income,
              value: fmt(income),
              onPress: () => setTab('income'),
            },
            {
              key: 'due',
              tint: 'peach',
              label: t.dashboard.dueWeek,
              value: fmt(due.total),
              sub: due.count > 0 ? plural(locale, due.count, t.dashboard.dueCount) : undefined,
              onPress: () => setTab('upcoming'),
            },
            ...(showBalance
              ? [
                  {
                    key: 'balance',
                    tint: 'lilac' as const,
                    label: t.household.whoPaid,
                    value: settled ? t.allSettled : amountText,
                    sub: settled ? undefined : (namedLine ?? balanceText),
                    onPress: go(pick(buttons, 'balance')),
                  },
                ]
              : []),
          ]}
        />
      );
    }
    return (
      <DashboardScreen
        extraBottom={theme.spacing.lg}
        overlays={
          <>
            {head.overlays}
            {categorize}
          </>
        }
        header={head.header}
        card={(sceneRef) => (
          <HomeBalanceCard
            net={0n}
            owed={0n}
            owing={0n}
            owedGroups={0}
            owingGroups={0}
            label={t.period.spentMonth}
            amountText={fmt(spent)}
            currency={currency}
            locale={locale}
            hidden={masked}
            onToggleHide={toggleHidden}
            settling={false}
            loading={!hiddenReady}
            blurTarget={sceneRef}
            sides={<DashboardStats hidden={masked} loading={false} items={stats} />}
            footer={<DashboardActions items={actions} />}
          />
        )}
      >
        <View style={{ paddingTop: theme.spacing.sm, gap: theme.spacing.md }}>
          <PersonalToday today={today} currency={currency} scope={scope} bare />
          <PrivacyPill
            label={t.hhome.sharedNote}
            onPress={() => router.push(`/group/${groupId}/members` as never)}
          />
        </View>
      </DashboardScreen>
    );
  }
  // The bar's Planning tab wears the Home's dashboard, its budget card riding on the photo.
  if (tab === 'planning' && hh === 'planning')
    return (
      <HouseholdTabScreen
        groupId={groupId}
        title={t.personalHome.navPlanning}
        icon="calendar"
        onBell={go(pick(buttons, 'bell'))}
        card={() => <BudgetCard data={data} />}
        overlays={categorize}
      >
        <PlanningTab data={data} cardless />
      </HouseholdTabScreen>
    );
  // The views opened from Home or Planning (bills, upcoming, income) keep a back header.
  return (
    <Screen edges={[]}>
      {/* Only the shown pane draws the header: the hidden Home stays mounted behind the ledger. */}
      <HouseholdTabHeader
        groupId={groupId}
        title={tabTitle(tab, t)}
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
        <View style={{ paddingHorizontal: theme.spacing.lg, gap: theme.spacing.md }}>
          {tab === 'planning' ? <PlanningTab data={data} /> : null}
          {tab === 'bills' ? <BillsTab data={data} /> : null}
          {tab === 'upcoming' ? <UpcomingTab data={data} /> : null}
          {tab === 'income' ? <IncomeTab data={data} /> : null}
        </View>
      </ScrollView>
      {categorize}
    </Screen>
  );
}

const tabTitle = (tab: Exclude<HTab, 'overview'>, t: UiStrings): string =>
  tab === 'planning'
    ? t.personalHome.navPlanning
    : tab === 'bills'
      ? t.hhome.tabBills
      : tab === 'income'
        ? t.hhome.tabIncome
        : t.hhome.tabUpcoming;
