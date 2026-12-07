import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
// Native confirmation Alert explicitly required for recurring deletion.
// eslint-disable-next-line no-restricted-imports
import { Alert, Pressable, ScrollView, View } from 'react-native';

import {
  encodeRecurring,
  format,
  frequencyOf,
  isRecurringDue,
  money,
  type CurrencyCode,
  type PersonalRecurring,
  skipOverdueOccurrences,
} from '@waves/core';
import { IconButton, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { PlanningHeader, PlanningTabs } from '@/components/PlanningTabs';
import { CategoryBadge } from '@/components/Category';
import { FoldHeader } from '@/components/plan/FoldHeader';
import { PlannedCard } from '@/components/plan/PlannedCard';
import { PlanMonthRow } from '@/components/plan/PlanMonthRow';
import { ListCard, ListItem, LIST_TILE, SegmentedPills } from '@/components/standard';
import { MINUS, TxnRow } from '@/components/personal/TxnRow';
import { SourceGlyph, useSourceLabel } from '@/components/IncomeSource';
import { MarkPaidButton } from '@/components/personal/MarkPaidButton';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import {
  daysLate,
  foldRows,
  monthPlan,
  planMonthOf,
  splitUpcoming,
  sumsByCurrency,
  type PlanItem,
} from '@/lib/planMonth';
import type { Period } from '@/lib/period';
import { usePostRecurring } from '@/data/postRecurring';
import {
  todayIso,
  useDeletePersonalRecord,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { fill, useStrings } from '@/i18n';
import { PersonalGuard } from '@/components/PersonalGuard';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { frequencyLabel } from '@/lib/frequencyLabel';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { dueCaption } from '@/lib/dueCaption';
import { useAttempt } from '@/lib/useAttempt';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

function RecurringScreenBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { recurrings, txns } = usePersonalLedger();
  const sourceLabel = useSourceLabel();
  const upsert = useUpsertPersonalRecord();
  const { post, isPending: posting } = usePostRecurring();
  const dc = useDefaultCurrency();

  const deletion = useDeletePersonalRecord();
  const attempt = useAttempt('recurring.write');
  const [today] = useState(() => todayIso());
  const [period, setPeriod] = useState<Period>(() => planMonthOf(todayIso()));
  const [view, setView] = useState<'upcoming' | 'all'>('upcoming');
  // Section folds and "Show more", by key. Money out opens by default; the rest start folded.
  const [folds, setFolds] = useState<Record<string, boolean>>({});
  const isOpen = (key: string, fallback: boolean): boolean => folds[key] ?? fallback;
  const toggle = (key: string, fallback: boolean): void =>
    setFolds((f) => ({ ...f, [key]: !(f[key] ?? fallback) }));
  const items = useMemo(
    () => monthPlan(recurrings, txns, period, today),
    [recurrings, txns, period, today],
  );

  const cadenceLabel = (rule: PersonalRecurring): string =>
    frequencyLabel(t, frequencyOf(rule), rule.interval);

  // Money is only ever added within one currency: the card shows the lead one, headers list each.
  const totalCurrency = sumsByCurrency(items, dc)[0]?.currency ?? dc;
  const moneyText = (amount: bigint, currency: string = totalCurrency) =>
    format(money(amount, currency as CurrencyCode), { locale, trimZeros: true });
  const totalText = (list: readonly PlanItem[], sign = ''): string =>
    sumsByCurrency(list, dc)
      .map((s) => `${sign}${moneyText(s.amount, s.currency)}`)
      .join(' · ');

  const ruleName = (rule: PersonalRecurring) =>
    rule.note?.trim() ||
    sourceLabel(rule.category) ||
    (rule.txnKind === 'income' ? t.personal.incomeKind : t.personal.expense);

  const menuItems = (rule: PersonalRecurring): OverflowMenuItem[] => [
    ...(isRecurringDue(rule, today) && !rule.autoPost && rule.active
      ? [
          {
            icon: 'checkmark-done-outline' as const,
            label: t.personal.postNow,
            onPress: () => {
              if (!upsert.isPending && !posting) void post(rule);
            },
          },
        ]
      : []),
    {
      icon: 'create-outline',
      label: t.personal.editRecurring,
      onPress: () =>
        router.push({
          pathname: '/personal/entry',
          params: { recurringId: rule.id },
        }),
    },
    {
      icon: rule.active ? 'pause-outline' : 'play-outline',
      label: rule.active ? t.personal.pauseRecurring : t.personal.resumeRecurring,
      onPress: () =>
        attempt(
          upsert.mutateAsync({
            recordId: rule.id,
            recordKind: 'recurring',
            data: encodeRecurring({
              ...rule,
              active: !rule.active,
              ...(!rule.active ? { nextDate: skipOverdueOccurrences(rule, today) } : {}),
            }),
          }),
        ),
    },
    {
      icon: 'trash-outline',
      label: t.common.delete,
      tone: 'danger',
      onPress: () => {
        const id = rule.id;
        // eslint-disable-next-line no-restricted-syntax -- Native confirmation is required for recurring deletion.
        Alert.alert(t.personal.deleteRecurringTitle, t.personal.deleteRecurringBody, [
          { text: t.common.cancel, style: 'cancel' },
          {
            text: t.common.delete,
            style: 'destructive',
            onPress: () => attempt(deletion.mutateAsync(id)),
          },
        ]);
      },
    },
  ];

  const addRule = (kind: 'expense' | 'income' = 'expense', currency?: string): void =>
    router.push({
      pathname: '/personal/entry',
      params: { repeats: '1', addRecurring: '1', kind, ...(currency ? { currency } : {}) },
    });

  const rowOf = (item: PlanItem, divider: boolean) => (
    <RecurringRow
      key={`${item.rule.id}-${item.date}`}
      rule={item.rule}
      date={item.date}
      amount={item.amount}
      paid={item.status === 'received'}
      late={daysLate(item, today)}
      divider={divider}
      title={ruleName(item.rule)}
      subtitle={cadenceLabel(item.rule)}
      items={menuItems(item.rule)}
      today={today}
    />
  );
  /** A foldable section: header with count + total, rows (first six, then "Show more"). */
  const section = (key: string, title: string, list: PlanItem[], fallbackOpen: boolean) => {
    if (list.length === 0) return null;
    const open = isOpen(key, fallbackOpen);
    const income = list[0]!.income;
    const { shown, hidden } = foldRows(list, isOpen(`${key}:more`, false));
    return (
      <View key={key} style={{ gap: theme.spacing.sm }}>
        <FoldHeader
          title={`${title} · ${list.length}`}
          total={totalText(list, income ? '+' : MINUS)}
          totalColor={income ? theme.color.incomeText : theme.color.expenseText}
          open={open}
          onToggle={() => toggle(key, fallbackOpen)}
          icon={income ? 'arrow-down-outline' : 'arrow-up-outline'}
          tint={income ? theme.color.positiveSoft : theme.color.negativeSoft}
          card={!open}
        />
        {open ? (
          <ListCard>
            {shown.map((item, i) => rowOf(item, i > 0))}
            {hidden > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => toggle(`${key}:more`, false)}
                style={{
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderTopWidth: 1,
                  borderTopColor: theme.color.border,
                }}
              >
                <Text style={{ fontWeight: '700', color: theme.color.brand }}>
                  {fill(t.planMonth.showMore, { n: String(hidden) })}
                </Text>
              </Pressable>
            ) : null}
          </ListCard>
        ) : null}
      </View>
    );
  };

  const { due, paid } = splitUpcoming(items);
  const out = (list: PlanItem[]) => list.filter((i) => !i.income);
  const inn = (list: PlanItem[]) => list.filter((i) => i.income);
  const pausedItems: PlanItem[] = recurrings
    .filter((r) => !r.active)
    .map((rule) => ({
      rule,
      date: rule.nextDate,
      status: 'future' as const,
      amount: rule.amount,
      income: rule.txnKind === 'income',
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <Screen edges={[]}>
      <PlanningHeader
        addLabel={t.personal.addRecurringItem.replace(/^\+\s*/, '')}
        onAdd={recurrings.length > 0 ? () => addRule() : undefined}
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <PlanningTabs value="recurring" />
        <ListCard>
          <ListItem
            title={t.personalTools.subs.link}
            leading={<Ionicons name="repeat" size={iconSize.md} color={theme.color.brand} />}
            chevron
            onPress={() => router.push('/personal/subscriptions')}
          />
        </ListCard>
        {recurrings.length > 0 ? (
          <>
            <PlanMonthRow period={period} today={today} monthsAhead={12} onChange={setPeriod} />
            {items.length > 0 ? (
              <>
                <PlannedCard
                  items={items.filter((i) => i.rule.currency === totalCurrency)}
                  moneyText={moneyText}
                  onAddIncome={() => addRule('income', totalCurrency)}
                />
                {items.some((i) => i.rule.currency !== totalCurrency) ? (
                  <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>
                    {t.personal.otherCurrencies}
                  </Text>
                ) : null}
              </>
            ) : (
              <Text tone="muted" style={{ textAlign: 'center' }}>
                {t.planMonth.nothingPlanned}
              </Text>
            )}
            <SegmentedPills
              options={[
                { value: 'upcoming', label: `${t.planMonth.upcoming} · ${due.length}` },
                { value: 'all', label: `${t.planMonth.all} · ${items.length}` },
              ]}
              value={view}
              onChange={setView}
            />
            {view === 'upcoming' ? (
              <>
                {section('up-out', t.personal.moneyOut, out(due), true)}
                {section('up-in', t.personal.moneyIn, inn(due), false)}
                {paid.length > 0 ? (
                  <View style={{ gap: theme.spacing.sm }}>
                    <FoldHeader
                      title={`${t.planMonth.paidThisMonth} · ${paid.length}`}
                      total={totalText(paid)}
                      icon="checkmark"
                      tint={theme.color.brandSoft}
                      card={!isOpen('paid', false)}
                      open={isOpen('paid', false)}
                      onToggle={() => toggle('paid', false)}
                    />
                    {isOpen('paid', false) ? (
                      <ListCard>{paid.map((item, i) => rowOf(item, i > 0))}</ListCard>
                    ) : null}
                  </View>
                ) : null}
              </>
            ) : (
              <>
                {section('all-out', t.personal.moneyOut, out(items), true)}
                {section('all-in', t.personal.moneyIn, inn(items), false)}
                {pausedItems.length > 0 ? (
                  <View style={{ gap: theme.spacing.sm }}>
                    <FoldHeader
                      title={`${t.personal.paused} · ${pausedItems.length}`}
                      open={isOpen('paused', false)}
                      onToggle={() => toggle('paused', false)}
                    />
                    {isOpen('paused', false) ? (
                      <ListCard>{pausedItems.map((item, i) => rowOf(item, i > 0))}</ListCard>
                    ) : null}
                  </View>
                ) : null}
              </>
            )}
          </>
        ) : (
          <PersonalEmpty
            title={t.personal.noRecurringExpense}
            body={t.personal.recurringEmptyBody}
            action={t.personal.addRecurringItem.replace(/^\+\s*/, '')}
            onAction={() => addRule()}
          />
        )}
      </ScrollView>
    </Screen>
  );
}

/** One occurrence of a rule. It owns its ⋮ so the menu drops from that very button. */
function RecurringRow({
  rule,
  date,
  amount,
  paid,
  late,
  title,
  subtitle,
  divider,
  items,
  today,
}: {
  rule: PersonalRecurring;
  date: string;
  amount: bigint;
  paid: boolean;
  /** Whole days past due; 0 when on time. */
  late: number;
  title: string;
  subtitle: string;
  divider: boolean;
  items: OverflowMenuItem[];
  today: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const menu = useOverflowAnchor();
  const [open, setOpen] = useState(false);
  const income = rule.txnKind === 'income';
  const lateText = late > 0 && rule.active ? dueCaption(locale, -late, t.moneyRows) : null;
  const weekday = dateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
  return (
    <>
      <TxnRow
        divider={divider}
        category={rule.category}
        note={rule.note}
        leading={
          <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
            <View
              style={{
                width: 36,
                paddingVertical: 4,
                alignItems: 'center',
                borderRadius: theme.radius.sm,
                backgroundColor: theme.color.surfaceMuted,
              }}
            >
              <Text variant="caption" tone="muted" style={{ fontSize: 11 }}>
                {weekday}
              </Text>
              <Text style={{ fontWeight: '800' }}>{Number(date.slice(8, 10))}</Text>
            </View>
            {income ? (
              <SourceGlyph id={rule.category} size={LIST_TILE} />
            ) : (
              <CategoryBadge
                category={rule.category ?? 'other'}
                description={rule.note ?? undefined}
                meta={null}
                size={LIST_TILE}
              />
            )}
          </Row>
        }
        title={title}
        titleLines={2}
        // Lateness sits under the name, not beside it: a badge on the title line left the name
        // about 30dp next to Mark as paid on a phone, wrapping "1 day late" a letter per line.
        subtitle={lateText ?? subtitle}
        titleAccessory={
          paid ? (
            <Ionicons name="checkmark-circle" size={iconSize.sm} color={theme.color.incomeText} />
          ) : undefined
        }
        amount={amount}
        currency={rule.currency}
        income={income}
        caption={!rule.active ? t.personal.paused : undefined}
        overdue={rule.active && late > 0}
        paused={!rule.active}
        accessibilityLabel={`${title} · ${t.personal.history}`}
        onPress={() => router.push(`/personal/source/${rule.id}`)}
        action={
          rule.active && !paid && date <= today ? (
            <MarkPaidButton compact rule={rule} date={date} today={today} />
          ) : undefined
        }
        trailing={
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            <IconButton
              label={`${t.personal.recurringMenuLabel}: ${title}`}
              repeatable
              buttonRef={menu.ref}
              onPress={() => menu.open(() => setOpen(true))}
            >
              <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.textMuted} />
            </IconButton>
          </Row>
        }
      />
      <OverflowMenu
        visible={open}
        onClose={() => setOpen(false)}
        anchor={menu.anchor}
        items={items}
      />
    </>
  );
}

/**
 * Behind the section shield: one unlock covers the Me tab and every room
 * under `personal/`, so arriving here from the ledger never asks again.
 */
export default function RecurringScreen() {
  return (
    <PersonalGuard>
      <RecurringScreenBody />
    </PersonalGuard>
  );
}
