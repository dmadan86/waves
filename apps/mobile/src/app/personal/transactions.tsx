/**
 * The full personal ledger (A48): every entry, newest first, grouped by day.
 * Tapping one opens it to edit; the header "+" adds a new one.
 *
 * A `category` param narrows it to one category — where the budget sheet's
 * "View transactions" lands, so a cap that looks wrong can be checked against
 * the entries behind it. The filter is the ledger's own: every entry filed
 * under that category, income and loan repayments included. A budget's own
 * arithmetic excludes some of those (see `personalBudgetProgress`), so this is
 * deliberately the longer list — "show me what I spent this on" is a question
 * about the ledger, and a list that quietly hid rows would be the harder thing
 * to explain.
 *
 * `kind` (income or expense) and `month` (YYYY-MM) narrow it the way the
 * Personal tab's tiles ask: its Income tile lands on the month's income, its
 * Spent tile on the month's spends, and a top category on that category's
 * entries for the month. Each narrowing is named under the title.
 *
 * On top of those, the screen's own search, kind tabs and category filter narrow
 * further in place. "Transfers" are the loan repayments: money moving between
 * the person and a loan. They also stay under Expenses or Income, which is
 * how the Personal tab's tiles count them.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { HEADER_BUTTON } from '@/components/standard/HeaderBar';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { MINUS, TxnRow } from '@/components/personal/TxnRow';
import { PersonalTabScreen } from '@/components/personal/PersonalTabScreen';
import type { DashboardListParts } from '@/components/dashboard/DashboardScreen';
import { AnimatedFlashList } from '@/components/hero/ScenicScreen';
import { SummaryCard } from '@/components/standard/SummaryCard';

import {
  byCodeUnit,
  format,
  isInvestmentCategory,
  money,
  monthlyIncomeEntries,
  normalizePaymentMethod,
  resolveCategory,
  type PersonalTxn,
} from '@waves/core';
import { localMonth } from '@/lib/expenseForm';
import {
  Button,
  hapticSelect,
  iconSize,
  isRtlLayout,
  Row,
  Screen,
  Sheet,
  Text,
  useTheme,
} from '@waves/ui';

import { FilterChip } from '@/components/personal/FilterChip';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { personalTxnCategoryLabel } from '@/lib/personalTxnCategoryLabel';
import {
  filterTxns,
  groupByDay,
  recategoriseRecord,
  rowsSummary,
  type TxnTab,
} from '@/lib/txnLedger';
import { SwipeRow } from '@/components/SwipeRow';
import {
  filterCount,
  TxnFilterSheet,
  type TxnFilterValue,
} from '@/components/personal/TxnFilterSheet';
import { settleEntering } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useViewerId } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { removePersonalReceipt } from '@/lib/personalReceipt';
import { shareCsv } from '@/lib/shareCsv';
import { shareTxnPdf } from '@/lib/shareTxnPdf';
import { txnsToCsv, txnsToHtml, type TxnExportLabels } from '@/lib/txnExport';
import { useAdGate } from '@/lib/useAdGate';
import { useToast } from '@/lib/toast';
import { CategoryPicker } from '@/components/Category';
import {
  todayIso,
  useDeletePersonalRecord,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { useAttempt } from '@/lib/useAttempt';
import { monthlySpendEntries } from '@/lib/monthlySpend';
import { deviceCountry, fill, plural, useStrings } from '@/i18n';
import { paymentMethodLabel } from '@/lib/paymentMethodLabel';
import { PersonalGuard } from '@/components/PersonalGuard';
import { useBottomClearance } from '@/lib/clearance';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { loanScope } from '@/lib/personalLoanScope';
import { router } from '@/lib/navigation';
import { SPEC_ACCENT, SPEC_INK, SPEC_MUTED } from '@/lib/specPalette';
import { monthLabel, shiftMonth } from '@/lib/monthNav';
import { SearchField } from '@/components/SearchToggle';
import {
  closeHeaderSearch,
  HEADER_SEARCH_CLOSED,
  openHeaderSearch,
  setHeaderQuery,
} from '@/lib/headerSearch';

type Tab = TxnTab;

/** How long Undo stays on screen before a deleted entry is really removed. */
const UNDO_MS = 5000;

const NO_EXTRA: Omit<TxnFilterValue, 'category'> = {
  method: null,
  minMajor: '',
  maxMajor: '',
  reimbursable: false,
  hasReceipt: false,
};

/** One row of the flattened ledger: a day heading, or an entry under it. The
 *  entry knows whether it opens or closes its day, so the rows of one day draw
 *  as one card. */
type LedgerItem =
  | { kind: 'day'; key: string; day: string; count: number; net: bigint; currency: string }
  | { kind: 'txn'; key: string; txn: PersonalTxn; first: boolean; last: boolean };

function PersonalTransactionsScreenBody() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const { txns } = usePersonalLedger();
  const dark = theme.scheme === 'dark';
  const ink = dark ? theme.color.text : SPEC_INK;
  const muted = dark ? theme.color.textMuted : SPEC_MUTED;
  const accent = dark ? theme.color.brand : SPEC_ACCENT;
  const params = useLocalSearchParams<{
    category?: string;
    categoryMode?: string;
    kind?: string;
    month?: string;
    method?: string;
    currency?: string;
    uncategorized?: string;
    loan?: string;
    loans?: string;
    from?: string;
    to?: string;
    returnTo?: string;
  }>();
  const paramCategory = typeof params.category === 'string' ? params.category : null;
  // The dashboard's columns are buckets: a custom or unknown category is counted
  // under Other there, so it has to be listed under Other here too. Budgets pass
  // an exact id, custom ones included, and keep matching it exactly.
  const bucketed = params.categoryMode === 'bucket';
  const kindParam = params.kind === 'income' || params.kind === 'expense' ? params.kind : null;
  const month =
    typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month) ? params.month : null;

  // An inclusive date range, as the assistant's "Show in Spending" link sends it.
  const dateParam = (value: unknown): string | null =>
    typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const fromDate = dateParam(params.from);
  const toDate = dateParam(params.to);

  // Extra narrowings from the dashboard, each dismissed by its own chip.
  const [dropLoan, setDropLoan] = useState(false);
  const loanId = typeof params.loan === 'string' && !dropLoan ? params.loan : null;
  const [dropCredit, setDropCredit] = useState(false);
  const [dropUncategorized, setDropUncategorized] = useState(false);
  const currencyParam =
    typeof params.currency === 'string' && /^[A-Z]{3}$/.test(params.currency)
      ? params.currency
      : null;
  const creditOnly = params.method === 'credit' && !dropCredit;
  const uncategorizedOnly = params.uncategorized === '1' && !dropUncategorized;

  const [tab, setTab] = useState<Tab>(kindParam ?? 'all');
  const [monthOpen, setMonthOpen] = useState(false);
  const [browseMonth, setBrowseMonth] = useState(month ?? localMonth());
  // A from/to range (Home's category rows) stands on its own: no month filter on top of it.
  const [monthEnabled, setMonthEnabled] = useState(!(fromDate && toDate && !month));
  const [search, setSearch] = useState(HEADER_SEARCH_CLOSED);
  const query = search.query;
  const setQuery = (value: string) => setSearch((s) => setHeaderQuery(s, value));
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [collapsedDays, setCollapsedDays] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 200);
    return () => clearTimeout(timer);
  }, [query]);
  const drillIn = [
    params.category,
    params.kind,
    params.month,
    params.method,
    params.uncategorized,
    params.loan,
    params.from,
    params.to,
  ].some((value) => value !== undefined);
  const addExpense = () =>
    router.push({ pathname: '/personal/entry', params: { kind: 'expense' } });
  const clearFilters = (): void => {
    setPicked(null);
    setExtra(NO_EXTRA);
    setQuery('');
    setTab('all');
    setBrowseMonth(localMonth());
    setMonthEnabled(false);
    if (drillIn) router.replace('/personal/transactions');
  };
  // The filter sheet's pick replaces the one the screen was opened with.
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  const [filterOpen, setFilterOpen] = useState(false);
  const [extra, setExtra] = useState(NO_EXTRA);
  // The rows being given a category, in the same picker sheet: one (Uncategorized view, swipe)
  // or the whole selection.
  const [categorizing, setCategorizing] = useState<readonly PersonalTxn[] | null>(null);
  const upsert = useUpsertPersonalRecord();
  const attempt = useAttempt('personal.categorize');
  const filter = picked === undefined ? paramCategory : picked;
  const filterValue: TxnFilterValue = { category: filter, ...extra };
  const activeFilters = filterCount(filterValue);
  const toast = useToast();
  const adGate = useAdGate();
  const reduceMotion = useReducedMotion();

  // The one filter button: a count badge says how many narrowings are on.
  const filterChip = (
    <Pressable
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={t.personalTools.filters.openLabel}
      accessibilityState={{ selected: activeFilters > 0 }}
      onPress={() => setFilterOpen(true)}
      style={{
        width: 40,
        height: 40,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 20,
        backgroundColor: activeFilters > 0 ? accent : theme.color.surface,
      }}
    >
      <Ionicons name="funnel-outline" size={16} color={activeFilters > 0 ? '#FFFFFF' : ink} />
      {activeFilters > 0 ? (
        <View
          style={{
            position: 'absolute',
            top: 0,
            end: 0,
            minWidth: 16,
            height: 16,
            borderRadius: 8,
            paddingHorizontal: 3,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: ink,
          }}
        >
          <Text style={{ fontSize: 10, fontWeight: '800', color: theme.color.bg }}>
            {activeFilters}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );

  const labelFor = (id: string | null): string | null =>
    personalTxnCategoryLabel(id, (key) => t.categories[key as keyof typeof t.categories] ?? null);

  /**
   * Grouped by day, flattened into one recyclable list — a heading item where
   * the day changes, then its entries. The ledger already comes newest first,
   * so days do too. FlashList recycles each kind against its own pool, the way
   * the group month screen does.
   */
  const shown: PersonalTxn[] = useMemo(() => {
    // The same entries the dashboard's income total counts (one shared selector).
    const selectedMonth = monthEnabled ? browseMonth : null;
    const incomeIds =
      tab === 'income' && selectedMonth && currencyParam
        ? new Set(monthlyIncomeEntries(txns, selectedMonth, currencyParam).map((entry) => entry.id))
        : null;
    const spendIds =
      tab === 'expense' && selectedMonth && currencyParam
        ? new Set(monthlySpendEntries(txns, selectedMonth, currencyParam).map((entry) => entry.id))
        : null;
    const matchesCategory = (category: string | null | undefined): boolean =>
      (!uncategorizedOnly || !category) &&
      (!filter ||
        (bucketed && picked === undefined
          ? (resolveCategory(category ?? null, null).builtinId ?? 'other') === filter
          : category === filter));
    const shown = filterTxns(loanScope(txns, { loanId, excludeLoans: params.loans === 'none' }), {
      tab,
      needle: debouncedQuery,
      locale,
      categoryMatch: matchesCategory,
      creditOnly,
      currency: currencyParam,
      categoryLabel: (id) => t.categories[id as keyof typeof t.categories] ?? id,
      month: monthEnabled ? browseMonth : null,
      from: fromDate,
      to: toDate,
      ...extra,
    }).filter((txn) =>
      incomeIds
        ? incomeIds.has(txn.id)
        : spendIds
          ? spendIds.has(txn.id)
          : !(kindParam === 'income' && isInvestmentCategory(txn.category)),
    );
    return shown;
  }, [
    currencyParam,
    kindParam,
    txns,
    filter,
    picked,
    bucketed,
    creditOnly,
    uncategorizedOnly,
    loanId,
    params.loans,
    browseMonth,
    monthEnabled,
    fromDate,
    toDate,
    tab,
    debouncedQuery,
    locale,
    t,
    extra,
  ]);

  // Entries deleted a moment ago stay out of the list (and the summary) while Undo is on offer.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const rows = useMemo(() => shown.filter((txn) => !hidden.has(txn.id)), [shown, hidden]);
  const items: LedgerItem[] = useMemo(() => {
    const list: LedgerItem[] = [];
    for (const { rows: dayRows, ...day } of groupByDay(rows)) {
      list.push({ kind: 'day', key: `day-${day.day}`, ...day });
      if (!collapsedDays.has(day.day)) {
        dayRows.forEach((txn, at) =>
          list.push({
            kind: 'txn',
            key: txn.id,
            txn,
            first: at === 0,
            last: at === dayRows.length - 1,
          }),
        );
      }
    }
    return list;
  }, [rows, collapsedDays]);

  const ownerId = useViewerId();
  const remove = useDeletePersonalRecord();
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const selectedRows = useMemo(() => rows.filter((txn) => selected.has(txn.id)), [rows, selected]);
  const endSelecting = (): void => {
    setSelecting(false);
    setSelected(new Set());
  };
  const toggleSelected = (id: string): void =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Delete waits for the Undo window, then really removes: nothing is written that Undo would
  // have to take back, and leaving the screen commits what is waiting.
  const queued = useRef<PersonalTxn[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flush = (): void => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const waiting = queued.current;
    queued.current = [];
    // Once committed, Undo cannot work: take its toast down.
    if (waiting.length > 0) toast.hide();
    for (const txn of waiting) {
      attempt(
        remove
          .mutateAsync(txn.id)
          .then(() => {
            if (txn.receiptKey) void removePersonalReceipt(ownerId, txn.receiptKey);
          })
          .catch((caught: unknown) => {
            setHidden((previous) => {
              const next = new Set(previous);
              next.delete(txn.id);
              return next;
            });
            throw caught;
          }),
      );
    }
  };
  const flushRef = useRef(flush);
  useEffect(() => {
    flushRef.current = flush;
  });
  useEffect(() => () => flushRef.current(), []);
  const removeRows = (list: readonly PersonalTxn[]): void => {
    if (list.length === 0) return;
    flush();
    queued.current = [...list];
    const ids = list.map((txn) => txn.id);
    setHidden((previous) => new Set([...previous, ...ids]));
    timer.current = setTimeout(flush, UNDO_MS);
    toast.show(
      fill(t.personalTools.select.deleted, { n: String(list.length) }),
      'info',
      {
        label: t.common.undo,
        onPress: () => {
          if (timer.current) clearTimeout(timer.current);
          timer.current = null;
          queued.current = [];
          setHidden((previous) => {
            const next = new Set(previous);
            for (const id of ids) next.delete(id);
            return next;
          });
        },
      },
      UNDO_MS,
    );
  };
  // The finger lifting after the long press can still arrive as a tap on the row that has just
  // turned into a checkbox, and that tap would un-pick it again ("0 selected").
  const justLongPressed = useRef(false);
  const startSelecting = (id: string): void => {
    hapticSelect();
    justLongPressed.current = true;
    setTimeout(() => (justLongPressed.current = false), 600);
    setSelecting(true);
    setSelected(new Set([id]));
  };

  const methods = useMemo(
    () => [
      ...new Set(
        txns.flatMap((txn) => {
          const method = normalizePaymentMethod(txn.paymentMethod);
          return method ? [method] : [];
        }),
      ),
    ],
    [txns],
  );
  const [exportOpen, setExportOpen] = useState(false);
  const exportRows = async (kind: 'csv' | 'pdf'): Promise<void> => {
    setExportOpen(false);
    if (rows.length === 0) return;
    const x = t.personalTools.exportTx;
    const labels: TxnExportLabels = {
      title: x.pdfTitle,
      generatedOn: x.generatedOn,
      date: x.date,
      type: x.type,
      amount: x.amount,
      currency: x.currency,
      category: x.category,
      note: x.note,
      method: x.method,
      reimbursable: x.reimbursable,
      income: x.income,
      expense: x.expense,
      yes: x.yes,
      categoryName: (id) => labelFor(id) ?? t.categories.other,
      methodName: (id) => paymentMethodLabel(t.personal.entryScreen.methods, id, deviceCountry()),
    };
    const name = `waves-transactions-${monthEnabled ? browseMonth : 'all'}`;
    try {
      if (kind === 'csv') {
        const text = txnsToCsv(rows, labels);
        if (!(await adGate.requireAd('export_rewarded'))) return;
        await shareCsv(`${name}.csv`, text, t.groupExport.shareTitle);
      } else {
        const html = txnsToHtml(rows, labels, {
          locale,
          generatedOn: todayIso(),
          dir: isRtlLayout() ? 'rtl' : 'ltr',
        });
        if (!(await adGate.requireAd('export_rewarded'))) return;
        if (!(await shareTxnPdf(html, t.groupExport.shareTitle))) {
          toast.show(t.groupExport.updateNeeded, 'negative');
        }
      }
    } catch (caught) {
      toast.show(
        friendlyError(caught, t.groupExport.exportFailed, 'personalExport.run'),
        'negative',
      );
    }
  };

  const signed = (amount: bigint, currency: string, income: boolean): string =>
    `${income ? '+' : MINUS}${format(money(amount < 0n ? -amount : amount, currency), { locale, trimZeros: true })}`;

  const tabs: {
    value: Tab;
    label: string;
    icon?: keyof typeof Ionicons.glyphMap;
    color: string;
  }[] = [
    { value: 'all', label: t.personal.all, color: accent },
    {
      value: 'expense',
      label: t.personal.expenses,
      icon: 'arrow-up',
      color: theme.color.expenseText,
    },
    {
      value: 'income',
      label: t.personal.income,
      icon: 'arrow-down',
      color: theme.color.incomeText,
    },
    { value: 'transfer', label: t.personal.transfers, icon: 'swap-horizontal', color: accent },
  ];

  const summary = rowsSummary(rows);
  const fmt = (amount: bigint, currency: string) =>
    format(money(amount < 0n ? -amount : amount, currency), { locale, trimZeros: true });
  const months = useMemo(() => {
    const now = localMonth();
    const all = new Set([now, browseMonth, ...txns.map((x) => x.date.slice(0, 7))]);
    for (let i = 1; i < 12; i++) all.add(shiftMonth(now, -i));
    return [...all].sort(byCodeUnit).reverse();
  }, [browseMonth, txns]);

  const roundButton = (
    label: string,
    icon: keyof typeof Ionicons.glyphMap,
    onPress: () => void,
    filled = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: HEADER_BUTTON,
        height: HEADER_BUTTON,
        borderRadius: HEADER_BUTTON / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: filled ? accent : theme.color.surfaceMuted,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name={icon} size={iconSize.lg} color={filled ? '#FFFFFF' : ink} />
    </Pressable>
  );
  // Three round actions: HeaderBar's `action` slot takes any node, so no change there.
  const actions = (
    <>
      {roundButton(t.personal.searchTransactions, 'search', () => setSearch(openHeaderSearch))}
      {/* The assistant, already pointed at the private ledger: what is said or
                typed there stays personal. */}
      {roundButton(t.personal.askByVoice, 'mic-outline', () =>
        router.push({ pathname: '/voice', params: { scope: 'personal', source: 'personal' } }),
      )}
      {roundButton(t.personal.addTransaction, 'add', addExpense, true)}
    </>
  );

  const rangeLabel =
    fromDate && toDate
      ? fromDate === toDate
        ? dayLabel(fromDate, locale)
        : `${dayLabel(fromDate, locale)} – ${dayLabel(toDate, locale)}`
      : null;
  const subtitle =
    [filter ? (labelFor(filter) ?? filter) : null, rangeLabel].filter(Boolean).join(' · ') ||
    t.personal.transactionsSubtitle;

  const summaryCard = (
    <SummaryCard
      title={monthEnabled ? monthLabel(browseMonth, locale) : t.group.allMonths}
      titleHint={`${t.personal.chooseMonth}: ${monthEnabled ? monthLabel(browseMonth, locale) : t.group.allMonths}`}
      onTitlePress={() => setMonthOpen(true)}
      money={
        summary
          ? { label: t.personal.income, value: fmt(summary.income, summary.currency) }
          : undefined
      }
      expense={
        summary
          ? { label: t.personal.expenses, value: fmt(summary.expense, summary.currency) }
          : undefined
      }
      net={
        summary
          ? {
              label: t.personal.net,
              value: `${summary.net < 0n ? MINUS : ''}${fmt(summary.net, summary.currency)}`,
            }
          : undefined
      }
      negative={(summary?.net ?? 0n) < 0n}
      footnote={summary && summary.otherCurrencies > 0 ? t.personal.otherCurrencies : undefined}
    />
  );

  // One list, two frames: the tab root on the dashboard shell (the month card rides on the
  // photo, `top`), a drill-in on its plain back header (the month card heads the list).
  const renderList = (
    top: ReactNode,
    scroll?: Pick<DashboardListParts, 'onScroll' | 'refreshControl'>,
  ) => (
    <AnimatedFlashList
      ref={collapseRef}
      // Sort, filter and search swap rows under a scrolled list; FlashList v2's
      // default anchoring then chases a row and scrolls the screen away.
      maintainVisibleContentPosition={{ disabled: true }}
      data={items}
      extraData={`${locale}|${theme.scheme}|${selecting}|${selected.size}`}
      keyExtractor={(item) => item.key}
      getItemType={(item) => item.kind}
      // The group ledger's settings: render well beyond the viewport so a hard
      // fling down a long ledger never outruns recycling and flashes blank rows.
      drawDistance={1500}
      contentContainerStyle={{
        paddingHorizontal: theme.spacing.lg,
        paddingBottom: clearance + theme.spacing.lg + (selecting ? 72 : 0),
      }}
      showsVerticalScrollIndicator={false}
      onScroll={scroll?.onScroll}
      scrollEventThrottle={16}
      refreshControl={scroll?.refreshControl}
      keyboardShouldPersistTaps="handled"
      // The month card and the filter row scroll away with the rows, so a long
      // ledger gets the whole screen (owner, 2026-12-09).
      ListHeaderComponent={
        <View style={{ gap: 10, paddingBottom: 10 }}>
          {/* Only the pushed (drill-in) header folds; the tab root keeps its own header. */}
          {drillIn && !search.open ? (
            <LargeTitle collapse={collapse} title={t.personal.transactions} subtitle={subtitle} />
          ) : null}
          {top}
          <Row style={{ alignItems: 'center', gap: 8 }}>
            <ScrollView
              horizontal
              accessibilityRole="tablist"
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6, alignItems: 'center' }}
              style={{ flex: 1 }}
            >
              {tabs.map((item) => {
                const on = item.value === tab;
                return (
                  <Pressable
                    hitSlop={{ top: 5, bottom: 5 }}
                    key={item.value}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => setTab(item.value)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      minHeight: 34,
                      paddingHorizontal: 12,
                      borderRadius: 17,
                      backgroundColor: on ? accent : theme.color.surface,
                      borderWidth: on ? 0 : 1,
                      borderColor: theme.color.border,
                    }}
                  >
                    {item.icon ? (
                      <Ionicons name={item.icon} size={14} color={on ? '#FFFFFF' : item.color} />
                    ) : null}
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: on ? '700' : '500',
                        color: on ? '#FFFFFF' : ink,
                      }}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {filterChip}
            <Pressable
              hitSlop={2}
              accessibilityRole="button"
              accessibilityLabel={t.personalTools.exportTx.action}
              onPress={() => setExportOpen(true)}
              style={{
                width: 40,
                height: 40,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 20,
                backgroundColor: theme.color.surface,
              }}
            >
              <Ionicons name="share-outline" size={18} color={ink} />
            </Pressable>
          </Row>

          {creditOnly || uncategorizedOnly || loanId ? (
            <Row style={{ gap: 6, flexWrap: 'wrap' }}>
              {loanId ? (
                <FilterChip
                  label={t.personal.loanPayments}
                  clearLabel={t.entry.clear}
                  onClear={() => setDropLoan(true)}
                />
              ) : null}
              {creditOnly ? (
                <FilterChip
                  label={t.personalHome.creditCard}
                  clearLabel={t.entry.clear}
                  onClear={() => setDropCredit(true)}
                />
              ) : null}
              {uncategorizedOnly ? (
                <FilterChip
                  label={t.personalHome.uncategorized}
                  clearLabel={t.entry.clear}
                  onClear={() => setDropUncategorized(true)}
                />
              ) : null}
            </Row>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <View style={{ paddingTop: theme.spacing.xxxl }}>
          <PersonalEmpty
            title={
              filter || query || tab !== 'all' || drillIn
                ? t.personal.noEntriesMatch
                : t.personal.noEntriesIn.replace('{month}', monthLabel(browseMonth, locale))
            }
            body={
              filter || query || tab !== 'all' || drillIn
                ? t.personal.noEntriesForFilter.replace(
                    '{month}',
                    monthEnabled ? monthLabel(browseMonth, locale) : t.group.allMonths,
                  )
                : t.personal.transactionsSubtitle
            }
            action={
              filter || query || tab !== 'all' || drillIn ? t.personal.clearFilters : t.personal.add
            }
            onAction={filter || query || tab !== 'all' || drillIn ? clearFilters : addExpense}
          />
        </View>
      }
      ListFooterComponent={items.length > 0 ? <View style={{ height: theme.spacing.sm }} /> : null}
      renderItem={({ item }) => {
        if (item.kind === 'day') {
          const income = item.net > 0n;
          const collapsed = collapsedDays.has(item.day);
          return (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${collapsed ? t.personal.expandDay : t.personal.collapseDay}: ${dayLabel(item.day, locale)}`}
              accessibilityState={{ expanded: !collapsed }}
              onPress={() =>
                setCollapsedDays((previous) => {
                  const next = new Set(previous);
                  if (next.has(item.day)) next.delete(item.day);
                  else next.add(item.day);
                  return next;
                })
              }
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.spacing.sm,
                marginTop: theme.spacing.md,
                paddingVertical: theme.spacing.sm,
                paddingHorizontal: theme.spacing.md,
                backgroundColor: dark ? theme.color.surfaceMuted : `${accent}14`,
                borderWidth: 1,
                borderBottomWidth: collapsed ? 1 : 0,
                borderColor: theme.color.border,
                borderTopStartRadius: theme.radius.lg,
                borderTopEndRadius: theme.radius.lg,
                borderBottomStartRadius: collapsed ? theme.radius.lg : 0,
                borderBottomEndRadius: collapsed ? theme.radius.lg : 0,
              }}
            >
              <Text
                style={{ flex: 1, fontSize: 14, fontWeight: '700', color: ink }}
                numberOfLines={1}
              >
                {dayLabel(item.day, locale)}
              </Text>
              {item.currency ? (
                <Text
                  style={{
                    fontSize: 14,
                    fontWeight: '700',
                    color:
                      item.net === 0n
                        ? muted
                        : income
                          ? theme.color.incomeText
                          : theme.color.expenseText,
                  }}
                >
                  {item.net === 0n
                    ? format(money(0n, item.currency), { locale, trimZeros: true })
                    : signed(item.net, item.currency, income)}
                </Text>
              ) : null}
              <Ionicons name={collapsed ? 'chevron-down' : 'chevron-up'} size={18} color={muted} />
            </Pressable>
          );
        }
        const { txn, last } = item;
        const income = txn.kind === 'income';
        const categoryLabel = labelFor(txn.category) ?? t.categories.other;
        const title = txn.note?.trim() || categoryLabel;
        const method = txn.paymentMethod
          ? paymentMethodLabel(t.personal.entryScreen.methods, txn.paymentMethod, deviceCountry())
          : null;
        const caption = [method, txn.reimbursable ? t.followUps.reimbursableTag : null]
          .filter(Boolean)
          .join(' · ');
        const isPicked = selecting && selected.has(txn.id);
        const row = (
          <TxnRow
            accessibilityLabel={`${title}, ${categoryLabel}, ${signed(txn.amount, txn.currency, income)}`}
            onPress={() =>
              selecting
                ? justLongPressed.current || toggleSelected(txn.id)
                : uncategorizedOnly
                  ? setCategorizing([txn])
                  : router.push({ pathname: '/personal/entry', params: { id: txn.id } })
            }
            onLongPress={selecting ? undefined : () => startSelecting(txn.id)}
            selected={selecting ? isPicked : undefined}
            leading={
              selecting ? (
                <Animated.View
                  entering={reduceMotion ? undefined : settleEntering()}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isPicked ? accent : theme.color.surfaceMuted,
                    borderWidth: isPicked ? 0 : 1,
                    borderColor: theme.color.border,
                  }}
                >
                  {isPicked ? <Ionicons name="checkmark" size={22} color="#FFFFFF" /> : null}
                </Animated.View>
              ) : undefined
            }
            position={last ? 'last' : 'middle'}
            category={txn.category}
            note={txn.note}
            title={title}
            titleAccessory={
              txn.receiptKey ? (
                <Ionicons
                  name="receipt-outline"
                  size={14}
                  color={muted}
                  accessibilityLabel={t.personalReceipt.attached}
                />
              ) : undefined
            }
            subtitle={categoryLabel}
            amount={txn.amount}
            currency={txn.currency}
            income={income}
            caption={caption || undefined}
            chevron={!selecting}
          />
        );
        return (
          <SwipeRow
            key={txn.id}
            leading={
              selecting
                ? null
                : {
                    label: t.personalTools.select.category,
                    icon: 'pricetag-outline',
                    tone: 'brand',
                    onAction: () => setCategorizing([txn]),
                  }
            }
            trailing={
              selecting
                ? null
                : {
                    label: t.common.delete,
                    icon: 'trash-outline',
                    tone: 'muted',
                    onAction: () => removeRows([txn]),
                  }
            }
          >
            {row}
          </SwipeRow>
        );
      }}
    />
  );

  const overlays = (
    <>
      <Sheet visible={monthOpen} onClose={() => setMonthOpen(false)} closeLabel={t.common.close}>
        <Text style={{ fontSize: 20, fontWeight: '800', color: ink }}>
          {t.personal.chooseMonth}
        </Text>
        <ScrollView style={{ maxHeight: 360 }}>
          {[...months, null].map((m) => {
            const on = m === null ? !monthEnabled : monthEnabled && m === browseMonth;
            return (
              <Pressable
                key={m ?? 'all'}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  setMonthEnabled(m !== null);
                  if (m) setBrowseMonth(m);
                  setMonthOpen(false);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  height: 44,
                }}
              >
                <Text
                  style={{ fontSize: 16, fontWeight: on ? '700' : '500', color: on ? accent : ink }}
                >
                  {m ? monthLabel(m, locale) : t.group.allMonths}
                </Text>
                {on ? <Ionicons name="checkmark" size={20} color={accent} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </Sheet>
      <TxnFilterSheet
        visible={filterOpen}
        onClose={() => setFilterOpen(false)}
        value={filterValue}
        onChange={({ category, ...rest }) => {
          if (category !== undefined) setPicked(category);
          if (Object.keys(rest).length > 0) setExtra((previous) => ({ ...previous, ...rest }));
        }}
        methods={methods}
        methodLabel={(id) =>
          paymentMethodLabel(t.personal.entryScreen.methods, id, deviceCountry())
        }
        onClear={() => {
          setPicked(null);
          setExtra(NO_EXTRA);
        }}
      />
      <Sheet
        visible={categorizing !== null}
        onClose={() => setCategorizing(null)}
        padded={false}
        closeLabel={t.common.close}
        style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.lg, gap: 14 }}
      >
        <Text style={{ fontSize: 20, fontWeight: '800', color: ink }}>
          {categorizing && categorizing.length > 1
            ? t.personalTools.select.changeCategory
            : t.personalHome.categorize}
        </Text>
        <CategoryPicker
          wrap
          value={null}
          onChange={(key) => {
            const list = categorizing;
            setCategorizing(null);
            if (!list || list.length === 0) return;
            // Same record the entry form writes, only the category changed; a row that then no
            // longer matches Uncategorized leaves the list.
            attempt(
              Promise.all(list.map((txn) => upsert.mutateAsync(recategoriseRecord(txn, key)))).then(
                () => {
                  if (list.length > 1) {
                    toast.show(
                      fill(t.personalTools.select.updated, { n: String(list.length) }),
                      'positive',
                    );
                    endSelecting();
                  }
                },
              ),
            );
          }}
        />
      </Sheet>
      <Sheet visible={exportOpen} onClose={() => setExportOpen(false)} closeLabel={t.common.close}>
        <View style={{ gap: theme.spacing.md }}>
          <Text variant="title">{t.personalTools.exportTx.title}</Text>
          <Text tone="muted">
            {rows.length > 0
              ? plural(locale, rows.length, t.personalTools.exportTx.body)
              : t.personalTools.exportTx.nothing}
          </Text>
          <Button
            label={t.personalTools.exportTx.csv}
            fullWidth
            disabled={rows.length === 0}
            onPress={() => void exportRows('csv')}
          />
          <Button
            label={t.personalTools.exportTx.pdf}
            variant="secondary"
            fullWidth
            disabled={rows.length === 0}
            onPress={() => void exportRows('pdf')}
          />
        </View>
      </Sheet>
      {adGate.sheet}
      {selecting ? (
        <Animated.View
          entering={reduceMotion ? undefined : settleEntering()}
          style={{
            position: 'absolute',
            start: theme.spacing.lg,
            end: theme.spacing.lg,
            bottom: clearance,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
            padding: theme.spacing.sm,
            borderRadius: theme.radius.lg,
            borderWidth: 1,
            borderColor: theme.color.border,
            backgroundColor: theme.color.surface,
          }}
        >
          <Text style={{ flex: 1, fontWeight: '700', color: ink }} numberOfLines={1}>
            {fill(t.personalTools.select.selected, { n: String(selectedRows.length) })}
          </Text>
          <Button
            label={t.personalTools.select.category}
            size="sm"
            variant="secondary"
            disabled={selectedRows.length === 0}
            onPress={() => setCategorizing(selectedRows)}
          />
          <Button
            label={t.common.delete}
            size="sm"
            variant="secondary"
            disabled={selectedRows.length === 0}
            onPress={() => {
              removeRows(selectedRows);
              endSelecting();
            }}
          />
          <Button label={t.personalTools.select.cancel} size="sm" onPress={endSelecting} />
        </Animated.View>
      ) : null}
    </>
  );

  const searchField = (
    <SearchField
      value={query}
      onChange={setQuery}
      onCancel={() => {
        setQuery('');
        setSearch(closeHeaderSearch());
      }}
      placeholder={t.personal.searchTransactions}
    />
  );

  if (drillIn)
    return (
      <Screen edges={[]}>
        {search.open ? (
          <View
            style={{
              paddingHorizontal: theme.spacing.lg,
              paddingTop: insets.top + theme.spacing.sm,
              paddingBottom: theme.spacing.sm,
            }}
          >
            {searchField}
          </View>
        ) : (
          <PlainHeader
            title={t.personal.transactions}
            subtitle={subtitle}
            onBack={() =>
              params.returnTo && !router.canGoBack()
                ? router.replace(params.returnTo as never)
                : router.back()
            }
            trailing={<Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>{actions}</Row>}
            collapse={collapse}
          />
        )}
        {renderList(summaryCard)}
        {overlays}
      </Screen>
    );

  // The tab root wears Personal Home's dashboard: the photo, its header row, and the month card
  // (or the search field, while searching) riding on the photo.
  return (
    <PersonalTabScreen
      title={t.personal.transactions}
      icon="swap-horizontal"
      actions={[
        {
          key: 'search',
          icon: 'search',
          label: t.personal.searchTransactions,
          onPress: () => setSearch(openHeaderSearch),
        },
        // An empty ledger has the add button in its empty state: one add control.
        ...(txns.length > 0
          ? [
              {
                key: 'add',
                icon: 'add' as const,
                label: t.personal.addTransaction,
                onPress: addExpense,
              },
            ]
          : []),
      ]}
      card={() => (search.open ? searchField : summaryCard)}
      list={({ onScroll, top, refreshControl }) =>
        // `top` is padded to the page gutter already; the list adds its own.
        renderList(<View style={{ marginHorizontal: -theme.spacing.lg }}>{top}</View>, {
          onScroll,
          refreshControl,
        })
      }
      overlays={overlays}
    />
  );
}

/** "Thu, 18 September" — the weekday short, the date long, the year only when
 *  it is not this one. Timezone-safe: the ledger's dates are calendar days. */
function dayLabel(day: string, locale: string): string {
  try {
    const sameYear = day.slice(0, 4) === String(new Date().getFullYear());
    return dateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      ...(sameYear ? {} : { year: 'numeric' }),
      timeZone: 'UTC',
    }).format(new Date(`${day}T00:00:00Z`));
  } catch {
    return day;
  }
}

/**
 * Behind the section shield: one unlock covers the Me tab and every room
 * under `personal/`, so arriving here from the ledger never asks again.
 */
export default function PersonalTransactionsScreen() {
  return (
    <PersonalGuard>
      <PersonalTransactionsScreenBody />
    </PersonalGuard>
  );
}
