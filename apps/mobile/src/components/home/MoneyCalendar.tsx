/** The money calendar: a month grid with coloured dots, filter chips and the month's items with a quick action. */

import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import Ionicons from '@expo/vector-icons/Ionicons';
import { directionalIcon, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { addBillRoute, tagColor, useDueMoney, useTagText } from '@/components/home/ComingUpHome';
import { BillSheet } from '@/components/personal/BillSheet';
import {
  ListCard,
  ListPill,
  ListItem,
  MonthSwitcher,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { personalSource, useComingUp } from '@/data/useComingUp';
import { useMarkBillPaid } from '@/data/groupRecurring';
import { usePostRecurring } from '@/data/postRecurring';
import { fill, plural, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';
import { useToast } from '@/lib/toast';
import { WEEK_START } from '@/lib/calendarGrid';
import { shiftMonth } from '@/lib/monthNav';
import {
  billGlyph,
  expandDue,
  dueTag,
  filterItems,
  gridRows,
  monthGrid,
  nextUp,
  type DueFilter,
  type DueItem,
  type DueKind,
} from '@/lib/moneyCalendar';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { billsOfMonth, dayStatus, summarizeBills, type BillStatus } from '@/lib/billsMonth';
import { dueCaption } from '@/lib/dueCaption';
import { nextDateLabel } from '@/lib/recurringList';

/** The mockup's green "Due today" pill: the calm theme's positive token is blue. */
const GREEN = '#16A34A';
const GREEN_INK = '#15803D';

type Action = 'pay' | 'markPaid' | 'renew' | 'remind';

/** Which quick action a row offers: record what is paid on its own, open the rest. */
export function actionFor(item: DueItem): Action {
  if (item.income) return 'remind';
  if (item.kind === 'renewal') return 'renew';
  if (item.autoPay || item.kind === 'loan') return 'markPaid';
  return 'pay';
}

export function dotColor(theme: ReturnType<typeof useTheme>, kind: DueKind): string {
  switch (kind) {
    case 'loan':
      return theme.color.warning;
    case 'renewal':
      return theme.color.brand;
    case 'income':
    case 'rent':
      return theme.color.positive;
    default:
      return theme.color.negative;
  }
}

export function MoneyCalendar({
  groupId,
  ledgerGroupId,
  currency,
}: {
  groupId?: string;
  ledgerGroupId?: string;
  currency?: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const c = t.comingUp;
  const clearance = useBottomClearance();
  const toast = useToast();
  const { sources, dc, today, ledgerRules, groupRules, txns } = useComingUp({
    groupId,
    ledgerGroupId,
    currency,
  });
  const fmt = useDueMoney(dc);
  const { post } = usePostRecurring();
  const markGroupPaid = useMarkBillPaid(groupId ?? '');
  const current = today.slice(0, 7);
  const [month, setMonth] = useState(current);
  const [filter, setFilter] = useState<DueFilter>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [openBill, setOpenBill] = useState<string | null>(null);

  // Personal only: this month's bills with paid / due status. Spaces keep their own due list.
  const bills = useMemo(
    () => (groupId ? [] : billsOfMonth(ledgerRules, txns, month, today)),
    [groupId, ledgerRules, txns, month, today],
  );
  const billSummary = summarizeBills(bills, dc);
  const billRuleIds = useMemo(() => new Set(bills.map((b) => b.rule.id)), [bills]);
  const allItems = useMemo(
    () =>
      expandDue(sources, today, `${month}-31`).filter(
        (i) => i.date.slice(0, 7) === month || (month === current && i.date < today),
      ),
    [sources, today, month, current],
  );
  // Bills get their own list and markers; the rest (renewals, income, rent) stay as before.
  const monthItems = useMemo(
    () => allItems.filter((i) => !billRuleIds.has(i.sourceId)),
    [allItems, billRuleIds],
  );
  const weekStart = WEEK_START;
  const grid = useMemo(
    () => monthGrid(month, monthItems, weekStart),
    [month, monthItems, weekStart],
  );
  const next = bills.length ? null : nextUp(monthItems, today, dc);
  const selected = picked ?? (month === current ? today : `${month}-01`);
  const filtered = filterItems(monthItems, filter);
  // Biggest first within the day, as in the design.
  const shown = filtered
    .filter((i) => i.date === selected)
    .sort((a, b) => (b.amount > a.amount ? 1 : b.amount < a.amount ? -1 : 0));
  // Overdue items from earlier months have no day cell on this month's grid, so list them apart.
  const overdueEarlier =
    month === current ? filtered.filter((i) => i.date < `${month}-01` && !i.income) : [];
  const dayTotal = shown.reduce((n, i) => (i.currency === dc ? n + i.amount : n), 0n);
  const tagText = useTagText();
  const weekdays = useMemo(() => {
    const fmtDay = dateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, i) =>
      fmtDay.format(new Date(Date.UTC(2023, 0, 1 + ((weekStart + i) % 7)))),
    );
  }, [locale, weekStart]);
  const label = dateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(`${month}-01T00:00:00`),
  );

  const billTitle = (b: (typeof bills)[number]): string => personalSource(b.rule, t).title;
  const billIcon = (title: string): keyof typeof Ionicons.glyphMap =>
    (billGlyph(title)?.icon as keyof typeof Ionicons.glyphMap | undefined) ?? 'receipt-outline';
  const statusInk = (s: BillStatus): string =>
    s === 'overdue'
      ? theme.color.negativeText
      : s === 'soon'
        ? theme.color.warning
        : s === 'paid'
          ? theme.color.brand
          : theme.color.textMuted;
  const shownBills = picked ? bills.filter((b) => b.date === picked) : bills;
  const openOcc = bills.find((b) => b.key === openBill) ?? null;
  const renderBill = (b: (typeof bills)[number], index: number) => {
    const title = billTitle(b);
    const caption = b.status === 'paid' ? t.bills.paid : dueCaption(locale, b.inDays, t.moneyRows);
    return (
      <ListItem
        key={b.key}
        divider={index > 0}
        accessibilityLabel={`${title}, ${fmt(b.amount, b.currency)}, ${caption}`}
        onPress={() => setOpenBill(b.key)}
        leading={
          <RowTile tint={theme.color.brandSoft}>
            <Ionicons
              name={b.status === 'paid' ? 'checkmark' : billIcon(title)}
              size={iconSize.lg}
              color={theme.color.brand}
            />
          </RowTile>
        }
        title={title}
        subtitle={nextDateLabel(b.date, locale, today)}
        amount={fmt(b.amount, b.currency)}
        caption={
          <Text variant="micro" style={{ fontWeight: '700', color: statusInk(b.status) }}>
            {caption}
          </Text>
        }
        chevron
      />
    );
  };

  const run = (item: DueItem): void => {
    const action = actionFor(item);
    if (action === 'markPaid') {
      const rule = ledgerRules.find((r) => r.id === item.sourceId);
      const groupRule = groupRules.find((r) => r.id === item.sourceId);
      const failed = (): void => toast.show(t.couldNotSave, 'negative');
      if (rule && !groupId) post(rule, item.date).catch(failed);
      else if (groupRule) markGroupPaid(groupRule, item.date).catch(failed);
      else router.push(item.href as never);
      return;
    }
    router.push(item.href as never);
  };
  const actionLabel: Record<Action, string> = {
    pay: c.actPay,
    markPaid: c.actMarkPaid,
    renew: c.actRenew,
    remind: c.actRemind,
  };
  const kindIcon: Record<DueKind, keyof typeof Ionicons.glyphMap> = {
    bill: 'document-text-outline',
    loan: 'cash-outline',
    renewal: 'refresh-outline',
    income: 'download-outline',
    rent: 'storefront-outline',
  };
  /** Each filter keeps its own colour so the row reads at a glance (owner liked the coloured icons). */
  const chipHue: Record<DueFilter, string> = {
    all: theme.color.brand,
    bills: '#DC2626',
    loans: '#EA7A1A',
    renewals: '#7C4DCC',
    income: GREEN,
  };
  const chips: { value: DueFilter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { value: 'all', label: c.filterAll, icon: 'layers-outline' },
    { value: 'bills', label: c.filterBills, icon: kindIcon.bill },
    { value: 'loans', label: c.filterLoans, icon: kindIcon.loan },
    { value: 'renewals', label: c.filterRenewals, icon: kindIcon.renewal },
    { value: 'income', label: c.filterIncome, icon: kindIcon.income },
  ];
  const kindSoft = (k: DueKind): string =>
    k === 'loan'
      ? theme.color.warningSoft
      : k === 'income' || k === 'rent'
        ? theme.color.positiveSoft
        : k === 'renewal'
          ? theme.color.brandSoft
          : theme.color.negativeSoft;

  const renderItem = (item: DueItem, index: number) => {
    const picked = item.amount > 0n || item.kind === 'renewal' ? actionFor(item) : null;
    // Only the chips that act (mark paid, renew); Pay and Remind just opened the item.
    const action = picked === 'markPaid' || picked === 'renew' ? picked : null;
    const tag = dueTag(item);
    const glyph = billGlyph(item.title);
    const today0 = item.inDays === 0 && tag === 'inDays';
    return (
      <ListItem
        key={item.key}
        divider={index > 0}
        accessibilityLabel={`${item.title}, ${fmt(item.amount, item.currency)}, ${tagText(item, tag)}`}
        onPress={() => router.push(item.href as never)}
        leading={
          <RowTile tint={glyph ? `${glyph.hue}1A` : kindSoft(item.kind)}>
            <Ionicons
              name={(glyph?.icon as keyof typeof Ionicons.glyphMap) ?? kindIcon[item.kind]}
              size={iconSize.lg}
              color={glyph?.hue ?? dotColor(theme, item.kind)}
            />
          </RowTile>
        }
        title={item.title}
        subtitle={item.sub.split(' · ').pop()}
        amount={
          item.amount <= 0n ? '' : `${item.income ? '+' : ''}${fmt(item.amount, item.currency)}`
        }
        amountColor={item.income ? theme.color.positive : theme.color.negative}
        chevron={!action}
        caption={
          <View
            style={{
              paddingHorizontal: theme.spacing.sm,
              borderRadius: theme.radius.pill,
              backgroundColor: today0 ? `${GREEN}1F` : theme.color.surfaceMuted,
            }}
          >
            <Text
              variant="micro"
              style={{
                fontWeight: '700',
                color: today0
                  ? GREEN_INK
                  : tag === 'overdue'
                    ? theme.color.negativeText
                    : tagColor(theme, tag),
              }}
            >
              {item.inDays === 0 && tag === 'inDays' ? c.dueToday : tagText(item, tag)}
            </Text>
          </View>
        }
        trailing={
          action ? (
            <ListPill
              label={actionLabel[action]}
              accessibilityLabel={`${actionLabel[action]}, ${item.title}`}
              onPress={() => run(item)}
            />
          ) : undefined
        }
      />
    );
  };

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={c.calendarHeader}
        subtitle={c.calendarSub}
        trailing={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={c.addDueDate}
            onPress={() => router.push(addBillRoute(groupId))}
            hitSlop={6}
            style={{
              width: 48,
              height: 48,
              borderRadius: 24,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brand,
            }}
          >
            <Ionicons name="add" size={iconSize.lg} color={theme.color.onBrand} />
          </Pressable>
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <StandardCard style={{ gap: theme.spacing.sm }}>
          <MonthSwitcher
            pill
            icon="calendar-outline"
            label={label}
            prevLabel={t.personal.prevMonth}
            nextLabel={t.personal.nextMonth}
            prevDisabled={month <= current}
            nextDisabled={month >= shiftMonth(current, 11)}
            onPrev={() => {
              setPicked(null);
              setMonth(shiftMonth(month, -1));
            }}
            onNext={() => {
              setPicked(null);
              setMonth(shiftMonth(month, 1));
            }}
          />
          <Row>
            {weekdays.map((w, i) => (
              <Text
                key={i}
                variant="micro"
                tone="muted"
                numberOfLines={1}
                style={{ flex: 1, textAlign: 'center', fontWeight: '600' }}
              >
                {w}
              </Text>
            ))}
          </Row>
          <View>
            {gridRows(grid).map((week, w) => (
              <Row key={w}>
                {week.map((cell, i) => {
                  const on = selected === cell?.date;
                  return (
                    <View key={i} style={{ flex: 1, paddingHorizontal: 3, paddingVertical: 1 }}>
                      {cell ? (
                        <Pressable
                          hitSlop={{ top: 2, bottom: 2 }}
                          accessibilityRole="button"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={(() => {
                            const day = bills.filter((b) => b.date === cell.date);
                            const st = dayStatus(day);
                            const word = st
                              ? ` ${st === 'paid' ? t.bills.dayPaid : st === 'overdue' ? t.bills.dayOverdue : st === 'soon' ? t.bills.daySoon : ''}`
                              : '';
                            return `${cell.day}, ${cell.kinds.length + day.length} ${c.calendarTitle}${word}`;
                          })()}
                          onPress={() => {
                            setPicked(cell.date);
                            // One bill on the day: open its card straight away.
                            const day = bills.filter((b) => b.date === cell.date);
                            if (day.length === 1 && day[0]) setOpenBill(day[0].key);
                          }}
                          style={{
                            minHeight: 38,
                            borderRadius: 12,
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 3,
                            backgroundColor: on
                              ? theme.color.brand
                              : cell.date === today
                                ? theme.color.brandSoft
                                : 'transparent',
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 15,
                              fontWeight: on || cell.kinds.length > 0 ? '700' : '500',
                              color: on ? theme.color.onBrand : theme.color.text,
                            }}
                          >
                            {cell.day}
                          </Text>
                          <Row style={{ gap: 3, height: 8, alignItems: 'center' }}>
                            {bills
                              .filter((b) => b.date === cell.date)
                              .slice(0, 3)
                              .map((b) =>
                                b.status === 'paid' ? (
                                  <Ionicons
                                    key={b.key}
                                    name="checkmark-circle"
                                    size={9}
                                    color={on ? theme.color.onBrand : theme.color.brand}
                                  />
                                ) : (
                                  <View
                                    key={b.key}
                                    style={{
                                      width: 6,
                                      height: 6,
                                      borderRadius: 3,
                                      backgroundColor: statusInk(b.status),
                                      borderWidth: on ? 1 : 0,
                                      borderColor: theme.color.onBrand,
                                    }}
                                  />
                                ),
                              )}
                            {monthItems
                              .filter((it) => it.date === cell.date)
                              .slice(0, 3)
                              .map((it) => (
                                <View
                                  key={it.key}
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: 3,
                                    backgroundColor:
                                      billGlyph(it.title)?.hue ?? dotColor(theme, it.kind),
                                    borderWidth: on ? 1 : 0,
                                    borderColor: theme.color.onBrand,
                                  }}
                                />
                              ))}
                          </Row>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                })}
              </Row>
            ))}
          </View>
          {bills.length ? (
            <View
              testID="bills-summary"
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.spacing.sm,
                paddingHorizontal: theme.spacing.md,
                minHeight: 52,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Text
                style={{ fontSize: 15, fontWeight: '700', color: theme.color.brand, flexShrink: 1 }}
              >
                {fill(t.bills.summary, {
                  paid: String(billSummary.paid),
                  total: String(billSummary.total),
                })}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {fill(t.bills.summaryAmounts, {
                  paid: fmt(billSummary.paidAmount),
                  total: fmt(billSummary.totalAmount),
                })}
              </Text>
            </View>
          ) : null}
          {next ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setPicked(next.date);
                setFilter('all');
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: theme.spacing.sm,
                paddingHorizontal: theme.spacing.md,
                minHeight: 52,
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Row style={{ alignItems: 'center', gap: theme.spacing.sm, flexShrink: 1 }}>
                <Ionicons name="calendar-outline" size={iconSize.lg} color={theme.color.brand} />
                <Text numberOfLines={1} style={{ fontSize: 15 }}>
                  {c.nextUp}
                  {': '}
                  <Text style={{ fontSize: 18, fontWeight: '800', color: theme.color.brand }}>
                    {fmt(next.total)}
                  </Text>
                </Text>
              </Row>
              <Row style={{ alignItems: 'center', gap: 4 }}>
                <View
                  style={{
                    width: 1,
                    height: 24,
                    marginRight: theme.spacing.sm,
                    backgroundColor: theme.color.border,
                  }}
                />
                <Text style={{ fontSize: 15 }}>
                  {plural(locale, next.count, c.dueCount).replace('{n}', String(next.count))}
                </Text>
                <Ionicons
                  name={directionalIcon('chevron-forward')}
                  size={iconSize.sm}
                  color={theme.color.textMuted}
                />
              </Row>
            </Pressable>
          ) : null}
        </StandardCard>

        <Row style={{ gap: 6 }}>
          {chips.map((ch) => {
            const on = filter === ch.value;
            const fg = on ? theme.color.onBrand : theme.color.text;
            return (
              <Pressable
                hitSlop={{ top: 6, bottom: 6 }}
                key={ch.value}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(ch.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  alignItems: 'center',
                  gap: 2,
                  paddingHorizontal: 4,
                  paddingVertical: theme.spacing.sm,
                  borderRadius: theme.radius.md,
                  backgroundColor: on ? theme.color.brand : theme.color.surface,
                  shadowColor: '#0B1B3F',
                  shadowOpacity: on ? 0.18 : 0.05,
                  shadowRadius: 6,
                  shadowOffset: { width: 0, height: 2 },
                  elevation: on ? 3 : 1,
                }}
              >
                <Ionicons
                  name={ch.icon}
                  size={iconSize.md}
                  color={on ? theme.color.onBrand : chipHue[ch.value]}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                  style={{ fontSize: 13, fontWeight: '600', color: fg }}
                >
                  {(() => {
                    const n = ch.value === 'income' ? 0 : filterItems(monthItems, ch.value).length;
                    // A count only when there is one: rows of "(0)" read as clutter.
                    return n > 0 ? `${ch.label} (${n})` : ch.label;
                  })()}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        {bills.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader
              title={t.bills.listTitle}
              action={
                picked ? { label: t.bills.wholeMonth, onPress: () => setPicked(null) } : undefined
              }
            />
            <ListCard>{shownBills.map(renderBill)}</ListCard>
          </View>
        ) : null}

        {overdueEarlier.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader title={c.tagOverdue} />
            <ListCard>{overdueEarlier.map(renderItem)}</ListCard>
          </View>
        ) : null}

        {bills.length > 0 && shown.length === 0 ? null : (
          <View style={{ gap: theme.spacing.sm }}>
            <SectionHeader
              title={dateTimeFormat(locale, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                timeZone: 'UTC',
              }).format(new Date(`${selected}T00:00:00Z`))}
              trailing={
                <Text variant="caption" tone="muted" style={{ flexShrink: 0 }}>
                  {plural(locale, shown.length, c.dayItems).replace('{n}', String(shown.length))}
                  {' \u2022 '}
                  <Text variant="caption" style={{ fontWeight: '800' }}>
                    {fmt(dayTotal)}
                  </Text>
                </Text>
              }
            />
            {shown.length === 0 ? (
              <Text tone="muted">
                {monthItems.length === 0 ? c.nothingThisMonth : c.nothingThisDay}
              </Text>
            ) : (
              <ListCard>{shown.map(renderItem)}</ListCard>
            )}
          </View>
        )}
      </ScrollView>
      <BillSheet
        occ={openOcc}
        title={openOcc ? billTitle(openOcc) : ''}
        icon={openOcc ? billIcon(billTitle(openOcc)) : 'receipt-outline'}
        today={today}
        dc={dc}
        onClose={() => setOpenBill(null)}
      />
    </Screen>
  );
}
