import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
// Native confirmation Alert explicitly required for recurring deletion.
// eslint-disable-next-line no-restricted-imports
import { Alert, ScrollView, View } from 'react-native';

import {
  encodeRecurring,
  format,
  frequencyOf,
  isRecurringDue,
  money,
  type PersonalRecurring,
  skipOverdueOccurrences,
} from '@waves/core';
import { IconButton, iconSize, Screen, useTheme } from '@waves/ui';

import { PlanningHeader, PlanningTabs } from '@/components/PlanningTabs';
import { ListCard, LIST_TILE, SectionHeader, SummaryCard } from '@/components/standard';
import { TxnRow } from '@/components/personal/TxnRow';
import { SourceGlyph, useSourceLabel } from '@/components/IncomeSource';
import { EmptyStateCta } from '@/components/EmptyStateCta';
import { nextDateLabel, recurringTab, sectionRecurrings } from '@/lib/recurringList';
import { usePostRecurring } from '@/data/postRecurring';
import {
  todayIso,
  useDeletePersonalRecord,
  usePersonalLedger,
  useUpsertPersonalRecord,
} from '@/data/personal';
import { useStrings } from '@/i18n';
import { PersonalGuard } from '@/components/PersonalGuard';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';
import { frequencyLabel } from '@/lib/frequencyLabel';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { dueCaption } from '@/lib/dueCaption';
import { daysBetween } from '@/lib/personalUpcoming';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';

function RecurringScreenBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const { recurrings } = usePersonalLedger();
  const sourceLabel = useSourceLabel();
  const upsert = useUpsertPersonalRecord();
  const { post, isPending: posting } = usePostRecurring();

  const deletion = useDeletePersonalRecord();
  const [today] = useState(() => todayIso());

  const cadenceLabel = (rule: PersonalRecurring): string =>
    frequencyLabel(t, frequencyOf(rule), rule.interval);

  const totalCurrency = recurrings[0]?.currency ?? 'INR';
  const moneyText = (amount: bigint) =>
    format(money(amount, totalCurrency), { locale, trimZeros: true });

  const ruleName = (rule: PersonalRecurring) =>
    rule.note?.trim() ||
    sourceLabel(rule.category) ||
    (rule.txnKind === 'income' ? t.personal.incomeKind : t.personal.expense);

  const sections = [
    {
      key: 'expense' as const,
      title: t.personal.moneyOut,
      view: recurringTab(recurrings, 'expense'),
    },
    { key: 'income' as const, title: t.personal.moneyIn, view: recurringTab(recurrings, 'income') },
  ].filter((x) => x.view.rules.length > 0);
  const totals = sectionRecurrings(recurrings.filter((rule) => rule.active));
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
        upsert.mutate({
          recordId: rule.id,
          recordKind: 'recurring',
          data: encodeRecurring({
            ...rule,
            active: !rule.active,
            ...(!rule.active ? { nextDate: skipOverdueOccurrences(rule, today) } : {}),
          }),
        }),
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
            onPress: () => deletion.mutate(id),
          },
        ]);
      },
    },
  ];

  const addRule = (): void =>
    router.push({
      pathname: '/personal/entry',
      params: { repeats: '1', addRecurring: '1', kind: 'expense' },
    });
  return (
    <Screen edges={[]}>
      <PlanningHeader
        title={t.personal.recurring}
        addLabel={t.personal.addRecurringItem.replace(/^\+\s*/, '')}
        onAdd={addRule}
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
        {recurrings.length > 0 ? (
          <SummaryCard
            title={t.personal.monthTitle}
            money={{ label: t.personal.moneyIn, value: moneyText(totals.incomeTotal) }}
            expense={{ label: t.personal.moneyOut, value: moneyText(totals.expenseTotal) }}
            net={{
              label: t.personal.leftLabel,
              value: moneyText(totals.incomeTotal - totals.expenseTotal),
            }}
            negative={totals.incomeTotal < totals.expenseTotal}
          />
        ) : null}
        {sections.map((section) => (
          <View key={section.key} style={{ gap: theme.spacing.sm }}>
            <SectionHeader title={`${section.title} · ${section.view.rules.length}`} />
            <ListCard>
              {section.view.rules.map((rule, index) => (
                <RecurringRow
                  key={rule.id}
                  rule={rule}
                  divider={index > 0}
                  today={today}
                  title={ruleName(rule)}
                  subtitle={`${cadenceLabel(rule)} · ${t.personal.nextDue} ${nextDateLabel(rule.nextDate, locale, today)}`}
                  items={menuItems(rule)}
                />
              ))}
            </ListCard>
          </View>
        ))}
        {sections.length === 0 ? (
          <EmptyStateCta
            compact
            title={t.personal.noRecurringExpense}
            body={t.personal.recurringEmptyBody}
            action={t.personal.addRecurringItem.replace(/^\+\s*/, '')}
            onAdd={addRule}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** One rule. It owns its ⋮ so the menu drops from that very button. */
function RecurringRow({
  rule,
  title,
  subtitle,
  today,
  divider,
  items,
}: {
  rule: PersonalRecurring;
  title: string;
  subtitle: string;
  today: string;
  divider: boolean;
  items: OverflowMenuItem[];
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const menu = useOverflowAnchor();
  const [open, setOpen] = useState(false);
  const income = rule.txnKind === 'income';
  const inDays = daysBetween(today, rule.nextDate);
  // Soon or late is worth saying; "Due in 23 days" on every monthly rule is noise.
  const caption = !rule.active
    ? t.personal.paused
    : inDays <= 14
      ? dueCaption(locale, inDays, t.moneyRows)
      : undefined;
  return (
    <>
      <TxnRow
        divider={divider}
        category={rule.category}
        note={rule.note}
        leading={income ? <SourceGlyph id={rule.category} size={LIST_TILE} /> : undefined}
        title={title}
        subtitle={subtitle}
        amount={rule.amount}
        currency={rule.currency}
        income={income}
        caption={caption}
        overdue={rule.active && inDays < 0}
        paused={!rule.active}
        accessibilityLabel={`${title} · ${t.personal.history}`}
        onPress={() => router.push(`/personal/source/${rule.id}`)}
        trailing={
          <IconButton
            label={`${t.personal.recurringMenuLabel}: ${title}`}
            repeatable
            buttonRef={menu.ref}
            onPress={() => menu.open(() => setOpen(true))}
          >
            <Ionicons name="ellipsis-vertical" size={iconSize.md} color={theme.color.textMuted} />
          </IconButton>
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
