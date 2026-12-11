/**
 * The voice screen's answer to a spending question: the biggest entry as a highlight
 * card, the period chips, then the entries the answer was about as one results card
 * (month groups, sortable, first seven then "Show N more"). The data is the same
 * answer the plain card gives: its period chips, its Spending link and the entries
 * that link would list.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { format, money, type CurrencyCode, type PersonalTxn } from '@waves/core';
import { iconSize, Text, useTheme } from '@waves/ui';

import { CategoryBadge } from '@/components/Category';
import { ListCard, ListItem } from '@/components/standard/ListItem';
import { fill, plural, useStrings } from '@/i18n';
import type { PeriodChip, SpendingLink } from '@/lib/assistantAnswers';
import { shortDate } from '@/lib/assistantAnswers';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

const FIRST_ROWS = 7;

export interface VoiceSpendAnswerProps {
  rows: readonly PersonalTxn[];
  chips: readonly PeriodChip[];
  link: SpendingLink | null;
  onChip: (chip: PeriodChip) => void;
  onShowInSpending: (link: SpendingLink) => void;
}

export function VoiceSpendAnswer({
  rows,
  chips,
  link,
  onChip,
  onShowInSpending,
}: VoiceSpendAnswerProps) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.voiceScreen;
  const [by, setBy] = useState<'date' | 'amount'>('date');
  const [all, setAll] = useState(false);

  const amountOf = (txn: PersonalTxn): string =>
    format(money(txn.amount, txn.currency as CurrencyCode), { locale });
  const titleOf = (txn: PersonalTxn): string =>
    txn.note?.trim() ||
    (txn.category ? (t.categories as Record<string, string>)[txn.category] : '') ||
    t.categories.other;

  const top = useMemo(
    () =>
      rows.reduce<PersonalTxn | null>(
        (max, txn) => (!max || txn.amount > max.amount ? txn : max),
        null,
      ),
    [rows],
  );
  const sorted = useMemo(
    () =>
      by === 'amount'
        ? [...rows].sort((a, b) => (a.amount === b.amount ? 0 : a.amount < b.amount ? 1 : -1))
        : rows,
    [rows, by],
  );
  // The total only means something in one currency.
  const currency = rows[0]?.currency;
  const total = rows.every((txn) => txn.currency === currency)
    ? rows.reduce((sum, txn) => sum + txn.amount, 0n)
    : null;
  const shown = all ? sorted : sorted.slice(0, FIRST_ROWS);

  // Month groups, in the order the rows come (newest month first when sorted by date).
  const monthOf = (txn: PersonalTxn): string => txn.date.slice(0, 7);
  const groups = new Map<string, PersonalTxn[]>();
  if (by === 'date')
    for (const txn of shown) groups.set(monthOf(txn), [...(groups.get(monthOf(txn)) ?? []), txn]);
  const monthName = (key: string): string => {
    try {
      return dateTimeFormat(locale, {
        month: 'long',
        timeZone: 'UTC',
      }).format(new Date(`${key}-01T00:00:00Z`));
    } catch {
      return key;
    }
  };

  const renderRow = (txn: PersonalTxn, first: boolean) => (
    <ListItem
      key={txn.id}
      divider={!first}
      leading={
        <CategoryBadge
          category={txn.category}
          description={titleOf(txn)}
          size={40}
          shape="square"
        />
      }
      title={titleOf(txn)}
      subtitle={shortDate(txn.date, locale)}
      amount={amountOf(txn)}
      accessibilityLabel={`${titleOf(txn)}, ${shortDate(txn.date, locale)}, ${amountOf(txn)}`}
    />
  );

  const pill = {
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.color.border,
  } as const;

  return (
    <View style={{ gap: theme.spacing.md }}>
      {top ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            padding: theme.spacing.md,
            borderRadius: theme.radius.xxl,
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <CategoryBadge
            category={top.category}
            description={titleOf(top)}
            size={64}
            shape="square"
          />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" tone="muted">
              {s.biggestExpense}
            </Text>
            <Text
              adjustsFontSizeToFit
              numberOfLines={1}
              style={{ fontSize: 26, lineHeight: 32, fontWeight: '800' }}
            >
              {amountOf(top)}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {`${titleOf(top)} · ${shortDate(top.date, locale)}`}
            </Text>
          </View>
          <View
            style={{
              alignItems: 'flex-end',
              alignSelf: 'stretch',
              justifyContent: 'space-between',
            }}
          >
            <Ionicons
              name="stats-chart"
              size={iconSize.base}
              color={theme.color.brand}
              accessibilityElementsHidden
            />
            {link ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={link.label}
                onPress={() => onShowInSpending(link)}
                style={({ pressed }) => ({
                  ...pill,
                  minHeight: 36,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: theme.spacing.xs,
                  paddingHorizontal: theme.spacing.md,
                  borderColor: theme.color.brand,
                  backgroundColor: theme.color.bg,
                  opacity: pressed ? 0.7 : 1,
                })}
              >
                <Text
                  variant="caption"
                  numberOfLines={1}
                  style={{ color: theme.color.brand, fontWeight: '700' }}
                >
                  {link.label}
                </Text>
                <Ionicons name="chevron-forward" size={iconSize.sm} color={theme.color.brand} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {chips.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
          {chips.map((chip) => (
            <Pressable
              key={chip.key}
              accessibilityRole="button"
              accessibilityState={{ selected: chip.selected }}
              accessibilityLabel={chip.label}
              disabled={chip.selected}
              onPress={() => onChip(chip)}
              style={({ pressed }) => ({
                ...pill,
                minHeight: 44,
                justifyContent: 'center',
                paddingHorizontal: theme.spacing.lg,
                borderColor: chip.selected ? theme.color.brand : theme.color.border,
                backgroundColor: chip.selected ? theme.color.brandSoft : theme.color.surface,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: chip.selected ? theme.color.brand : theme.color.textMuted,
                  fontWeight: chip.selected ? '800' : '600',
                }}
              >
                {chip.label}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {rows.length > 0 ? (
        <ListCard>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              padding: theme.spacing.md,
            }}
          >
            <Text numberOfLines={2} style={{ flex: 1 }}>
              {plural(locale, rows.length, t.voice.answerCount)}
              {total !== null && currency
                ? ` · ${fill(s.totalIs, { amount: format(money(total, currency as CurrencyCode), { locale }) })}`
                : ''}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={by === 'date' ? s.sortByAmount : s.sortByDate}
              onPress={() => setBy((now) => (now === 'date' ? 'amount' : 'date'))}
              style={({ pressed }) => ({
                width: 44,
                height: 44,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Ionicons name="swap-vertical" size={iconSize.base} color={theme.color.textMuted} />
            </Pressable>
          </View>
          {by === 'date'
            ? [...groups.entries()].map(([key, items]) => {
                const month = rows.filter((txn) => monthOf(txn) === key);
                return (
                  <View key={key}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.spacing.sm,
                        marginHorizontal: theme.spacing.sm,
                        paddingHorizontal: theme.spacing.md,
                        minHeight: 40,
                        borderRadius: theme.radius.md,
                        backgroundColor: theme.color.brandSoft,
                      }}
                    >
                      <Ionicons
                        name="calendar-outline"
                        size={iconSize.sm}
                        color={theme.color.textMuted}
                      />
                      <Text style={{ flex: 1, fontWeight: '800' }} numberOfLines={1}>
                        {`${monthName(key)} (${month.length})`}
                      </Text>
                      <Text style={{ fontWeight: '800' }}>
                        {format(
                          money(
                            month.reduce((sum, txn) => sum + txn.amount, 0n),
                            month[0]?.currency as CurrencyCode,
                          ),
                          { locale },
                        )}
                      </Text>
                    </View>
                    {items.map((txn, index) => renderRow(txn, index === 0))}
                  </View>
                );
              })
            : shown.map((txn, index) => renderRow(txn, index === 0))}
          {rows.length > FIRST_ROWS ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: all }}
              onPress={() => setAll((now) => !now)}
              style={({ pressed }) => ({
                minHeight: 44,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: theme.spacing.xs,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <Text style={{ color: theme.color.brand, fontWeight: '700' }}>
                {all ? t.inline.showLess : fill(s.showMoreRows, { n: rows.length - FIRST_ROWS })}
              </Text>
              <Ionicons
                name={all ? 'chevron-up' : 'chevron-down'}
                size={iconSize.sm}
                color={theme.color.brand}
              />
            </Pressable>
          ) : null}
        </ListCard>
      ) : null}
    </View>
  );
}
