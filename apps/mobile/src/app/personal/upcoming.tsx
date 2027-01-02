import { useEffect, useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeOut, LinearTransition } from 'react-native-reanimated';

import { format, money, pickUpcoming } from '@waves/core';
import {
  Badge,
  Button,
  IconButton,
  iconSize,
  Row,
  Sheet,
  Text,
  useTabBarClearance,
  useTheme,
} from '@waves/ui';

import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import { GroupRow } from '@/components/home/GroupRow';
import { PersonalGuard } from '@/components/PersonalGuard';
import { AddReminderSheet } from '@/components/personal/AddReminderSheet';
import { ICON_FOR, useWealthRows } from '@/components/personal/PersonalHomeParts';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { ListCard, PlainHeader, RowTile, SegmentedPills } from '@/components/standard';
import { MarkPaidButton } from '@/components/personal/MarkPaidButton';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { TxnRow } from '@/components/personal/TxnRow';
import { dueCaption } from '@/lib/dueCaption';
import { RaiseCard } from '@/components/wealth/RaiseCard';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { useDateOccurrences } from '@/data/personalDates';
import { usePostRecurring } from '@/data/postRecurring';
import { plural, useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { usePersonalAmountsHidden } from '@/lib/amountsHidden';
import { useDefaultCurrency } from '@/lib/currency';
import { actionFor } from '@/lib/dateReminders/actions';
import { subtitleOf, titleOf } from '@/lib/dateReminders/text';
import { useRunDateAction } from '@/lib/dateReminders/useRunDateAction';
import { router } from '@/lib/navigation';
import { useReducedMotion } from '@/lib/reducedMotion';
import {
  dateRows,
  emptyCopy,
  filterUpcoming,
  groupUpcoming,
  upcomingView,
  type UpcomingTab,
  type UpcomingRow,
} from '@/lib/personalUpcoming';
import { nextDateLabel } from '@/lib/recurringList';
import { shouldAnimatePostedLayout } from '@/lib/rentalExtrasBehavior';

const TABS: {
  value: UpcomingTab;
  label: 'filterAll' | 'filterBills' | 'filterReminders';
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { value: 'all', label: 'filterAll', icon: 'layers-outline' },
  { value: 'bills', label: 'filterBills', icon: 'receipt-outline' },
  { value: 'reminders', label: 'filterReminders', icon: 'notifications-outline' },
];

function PersonalUpcomingBody() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t, locale } = useStrings();
  const h = t.personalHome;
  const currency = useDefaultCurrency();
  const ledger = usePersonalLedger();
  const { hidden } = usePersonalAmountsHidden();
  const { session, isGuest } = useAuth();
  const occurrences = useDateOccurrences();
  const runDateAction = useRunDateAction();
  const { post, isPending: posting } = usePostRecurring();
  const [today] = useState(() => todayIso());
  const [tab, setTab] = useState<UpcomingTab>('all');
  const [adding, setAdding] = useState(false);
  const reduce = useReducedMotion();
  // Side by side unless large fonts would clip the labels.
  const stacked = useWindowDimensions().fontScale > 1.3;
  // The row that was just marked paid: only it fades out, and only now do the others glide up.
  const [postedKey, setPostedKey] = useState<string | null>(null);
  const clearPosted = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [collapseRef, collapse] = useCollapsingTitle();
  useEffect(
    () => () => {
      if (clearPosted.current) clearTimeout(clearPosted.current);
    },
    [],
  );
  const [acting, setActing] = useState<{
    rule: (typeof ledger.recurrings)[number];
    date: string;
    title: string;
    subtitle: string;
    key: string;
    icon: keyof typeof Ionicons.glyphMap;
    status: string;
    income: boolean;
    overdue: boolean;
  } | null>(null);
  const wealth = useWealthRows({ ...ledger, today }, 90);
  const view = upcomingView({
    txns: ledger.txns,
    recurrings: ledger.recurrings,
    currency,
    today,
    dates: [...dateRows(session && !isGuest ? pickUpcoming(occurrences, 50) : []), ...wealth],
  });
  const rows = filterUpcoming(view, tab);
  const empty = emptyCopy(tab);
  const fmt = (amount: bigint, cur: string): string =>
    hidden ? BALANCE_MASK : format(money(amount, cur), { locale, trimZeros: true });
  const grouped = groupUpcoming(rows, today);
  const groups = [
    { label: h.overdue, items: grouped.overdue },
    { label: h.thisWeek, items: grouped.thisWeek },
    { label: h.laterThisMonth, items: grouped.laterThisMonth },
    { label: h.nextMonth, items: grouped.nextMonth },
    { label: h.later, items: grouped.later },
  ];
  const titleOfRow = (row: UpcomingRow): string =>
    row.item ? titleOf(row.item, t.dates) : row.title || t.personal.expense;
  const subOfRow = (row: UpcomingRow): string =>
    row.item ? subtitleOf(row.item, t.dates, locale) : '';
  const status = (row: UpcomingRow): string =>
    row.inDays < 0 ? h.overdue : row.inDays === 0 ? h.today : plural(locale, row.inDays, h.inDays);
  const render = (row: UpcomingRow, index: number, list: readonly UpcomingRow[]) => {
    if (row.raise) return <RaiseCard key={row.key} prompt={row.raise} />;
    const item = row.item;
    const rule = row.ruleId ? ledger.recurrings.find((r) => r.id === row.ruleId) : undefined;
    const title = titleOfRow(row);
    const subtitle =
      row.kind === 'bill'
        ? `${row.income ? h.expected : h.due} ${nextDateLabel(row.date ?? '', locale, today)}`
        : subOfRow(row);
    const icon =
      row.kind === 'bill'
        ? row.income
          ? 'arrow-down-outline'
          : 'receipt-outline'
        : (ICON_FOR[item?.kind ?? ''] ?? 'calendar-outline');
    const dateLabel = status(row);
    const amountText =
      row.amount !== undefined && row.currency ? fmt(row.amount, row.currency) : '';
    const onPressRow = (): void => {
      if (item) {
        if (actionFor(item)) runDateAction(item);
        else if (item.source === 'date')
          router.push({ pathname: '/dates/edit', params: { id: item.id } });
        else router.push('/dates');
      } else if (row.href) router.push(row.href as never);
      else if (rule)
        setActing({
          rule,
          date: row.date ?? rule.nextDate,
          key: row.key,
          title,
          subtitle,
          icon,
          status: dateLabel,
          income: Boolean(row.income),
          overdue: row.inDays < 0,
        });
    };
    return (
      <Animated.View
        key={row.key}
        exiting={!reduce && postedKey === row.key ? FadeOut.duration(160) : undefined}
        layout={
          !reduce && shouldAnimatePostedLayout(postedKey)
            ? LinearTransition.springify().damping(24).stiffness(220)
            : undefined
        }
      >
        {row.kind === 'bill' && rule && row.amount !== undefined && row.currency ? (
          <TxnRow
            divider={index > 0}
            category={rule.category}
            note={rule.note}
            title={title}
            subtitle={subtitle}
            amount={row.amount}
            currency={row.currency}
            income={Boolean(row.income)}
            caption={dueCaption(locale, row.inDays, t.moneyRows)}
            overdue={row.inDays < 0}
            chevron
            trailing={
              row.inDays <= 0 ? (
                <MarkPaidButton
                  rule={rule}
                  date={row.date ?? rule.nextDate}
                  today={today}
                  onPosted={() => {
                    setPostedKey(row.key);
                    if (clearPosted.current) clearTimeout(clearPosted.current);
                    clearPosted.current = setTimeout(() => setPostedKey(null), 1500);
                  }}
                />
              ) : undefined
            }
            onPress={onPressRow}
          />
        ) : (
          <GroupRow
            title={title}
            memberLabel={subtitle}
            amountText={amountText}
            directionLabel={dateLabel}
            directionTone={row.inDays < 0 ? 'negative' : 'muted'}
            chevron
            tone={row.inDays < 0 ? 'negative' : undefined}
            icon={icon}
            iconColor={row.inDays < 0 ? theme.color.negative : undefined}
            locale={locale}
            divider={index > 0}
            onPress={onPressRow}
          />
        )}
      </Animated.View>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <PlainHeader
        title={h.upcomingTitle}
        subtitle={h.upcomingSubtitle}
        collapse={collapse}
        trailing={
          <Row style={{ gap: theme.spacing.xs }}>
            <IconButton label={t.calendar.title} onPress={() => router.push('/personal/calendar')}>
              <Ionicons name="calendar-outline" size={iconSize.lg} color={theme.color.brand} />
            </IconButton>
            <IconButton tone="brand" label={h.addReminder} onPress={() => setAdding(true)}>
              <Ionicons name="add" size={iconSize.xl} color={theme.color.onBrand} />
            </IconButton>
          </Row>
        }
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <LargeTitle collapse={collapse} title={h.upcomingTitle} subtitle={h.upcomingSubtitle} />
        <SegmentedPills
          options={TABS.map(({ value, label, icon }) => ({ value, label: h[label], icon }))}
          value={tab}
          onChange={(value) => {
            setTab(value);
            setPostedKey(null);
            if (clearPosted.current) clearTimeout(clearPosted.current);
          }}
        />
        {groups.map(({ label, items }) =>
          items.length ? (
            <View key={label} style={{ gap: theme.spacing.xs }}>
              <Row style={{ justifyContent: 'space-between', paddingHorizontal: theme.spacing.xs }}>
                <Text
                  accessibilityRole="header"
                  variant="body"
                  style={{ fontWeight: '700', flexShrink: 1 }}
                >
                  {label}
                </Text>
                <Badge label={plural(locale, items.length, h.itemsCount)} tone="brand" />
              </Row>
              <ListCard>{items.map(render)}</ListCard>
            </View>
          ) : null,
        )}
        {!rows.length ? (
          <PersonalEmpty
            title={h[empty.title]}
            body={h[empty.body]}
            action={h.addReminder}
            onAction={() => setAdding(true)}
            secondary={
              empty.canClear ? { label: h.clearFilters, onPress: () => setTab('all') } : undefined
            }
          />
        ) : null}
      </ScrollView>
      <Sheet visible={acting !== null} onClose={() => setActing(null)} closeLabel={t.common.close}>
        {acting ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Row style={{ gap: theme.spacing.md, marginBottom: theme.spacing.sm }}>
              <RowTile tint={acting.income ? theme.color.positiveSoft : theme.color.negativeSoft}>
                <Ionicons
                  name={acting.income ? 'arrow-down-outline' : 'arrow-up-outline'}
                  size={iconSize.xl}
                  color={acting.income ? theme.color.positive : theme.color.negative}
                />
              </RowTile>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="heading" numberOfLines={2}>
                  {acting.title}
                </Text>
                <Row style={{ gap: 4 }}>
                  <Ionicons
                    name="calendar-outline"
                    size={iconSize.sm}
                    color={theme.color.textMuted}
                  />
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {acting.subtitle}
                  </Text>
                </Row>
              </View>
              <Badge
                label={acting.status}
                tone={acting.overdue ? 'negative' : acting.income ? 'positive' : 'brand'}
              />
            </Row>
            <Button
              icon={
                <Ionicons
                  name="checkmark-circle-outline"
                  size={iconSize.md}
                  color={theme.color.onButtonPrimary}
                />
              }
              label={acting.rule.txnKind === 'income' ? t.personal.postNow : h.markPaid}
              fullWidth
              disabled={posting}
              onPress={() => {
                const { rule, date, key } = acting;
                setActing(null);
                setPostedKey(key);
                if (clearPosted.current) clearTimeout(clearPosted.current);
                clearPosted.current = setTimeout(() => setPostedKey(null), 1500);
                void post(rule, date);
              }}
            />
            <View style={{ flexDirection: stacked ? 'column' : 'row', gap: theme.spacing.sm }}>
              <View style={{ flex: stacked ? undefined : 1 }}>
                <Button
                  variant="secondary"
                  fullWidth
                  icon={
                    <Ionicons name="create-outline" size={iconSize.md} color={theme.color.brand} />
                  }
                  label={h.editBill}
                  onPress={() => {
                    const id = acting.rule.id;
                    setActing(null);
                    router.push({ pathname: '/personal/entry', params: { recurringId: id } });
                  }}
                />
              </View>
              <View style={{ flex: stacked ? undefined : 1 }}>
                <Button
                  variant="secondary"
                  fullWidth
                  icon={
                    <Ionicons name="time-outline" size={iconSize.md} color={theme.color.brand} />
                  }
                  label={t.personal.seeHistory}
                  onPress={() => {
                    const id = acting.rule.id;
                    setActing(null);
                    router.push(`/personal/source/${id}`);
                  }}
                />
              </View>
            </View>
          </View>
        ) : null}
      </Sheet>
      <AddReminderSheet
        visible={adding}
        currency={currency}
        today={today}
        onClose={() => setAdding(false)}
      />
    </View>
  );
}

export default function PersonalUpcomingScreen() {
  return (
    <PersonalGuard>
      <PersonalUpcomingBody />
    </PersonalGuard>
  );
}
