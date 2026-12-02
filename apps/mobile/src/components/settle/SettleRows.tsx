/**
 * The rows of the settle cards, all on the one standard `ListItem` (docs/design-standard.md).
 * Presentation only: the screen decides names, statuses and what a tap does.
 */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { BalanceDirection, type CurrencyCode } from '@waves/core';
import { directionalIcon, iconSize, MoneyText, Row, Text, useTheme } from '@waves/ui';

import { PersonAvatar } from '@/components/PersonAvatar';
import { LIST_TILE, ListItem, ListPill } from '@/components/standard/ListItem';
import type { MemberRow } from '@/data/types';
import type { PersonAmount } from '@/lib/debtsByPerson';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { otherRowLabel } from '@/lib/settleRowLabels';

/** One person, their amount(s) in every currency owed, an optional pill action at the end. */
export function PersonRow({
  name,
  member,
  ghost,
  status,
  hint,
  amounts,
  direction,
  locale,
  action,
  onPress,
  disabled,
  accessibilityLabel,
  position,
  stackTrailing,
}: {
  name: string;
  member?: MemberRow;
  ghost: boolean;
  status: string | null;
  /** Shown as the sub-line when there is no status: what a tap does. */
  hint: string;
  amounts: readonly PersonAmount[];
  direction: BalanceDirection;
  locale: string;
  action?: ReactNode;
  onPress: () => void;
  disabled: boolean;
  accessibilityLabel: string;
  position: 'first' | 'middle' | 'last' | 'only';
  stackTrailing?: boolean;
}) {
  return (
    <ListItem
      position={position}
      stackTrailing={stackTrailing}
      leading={<PersonAvatar name={name} member={member} ghost={ghost} size={LIST_TILE} />}
      title={name}
      subtitle={
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {status ?? hint}
        </Text>
      }
      amount={
        <View style={{ alignItems: 'flex-end' }}>
          {amounts.map((amount) => (
            <MoneyText
              exact
              key={amount.currency}
              amount={amount.minor}
              currency={amount.currency as CurrencyCode}
              locale={locale}
              mode="plain"
              tone={direction === BalanceDirection.OwedToYou ? 'brand' : 'negative'}
              style={{ flexShrink: 1 }}
            />
          ))}
        </View>
      }
      trailing={action}
      // Stays a button (state: disabled) while a write is in flight, it just does nothing.
      onPress={() => {
        if (!disabled) onPress();
      }}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
    />
  );
}

/** A debt from a bill with no rate yet: it shows, and the one action is to add the rate. */
export function RatelessRow({
  name,
  member,
  ghost,
  amount,
  currency,
  direction,
  locale,
  noRate,
  addRateLabel,
  onAddRate,
  position,
  stackTrailing,
}: {
  name: string;
  member?: MemberRow;
  ghost: boolean;
  amount: bigint;
  currency: string;
  direction: BalanceDirection;
  locale: string;
  noRate: string;
  addRateLabel: string;
  onAddRate: () => void;
  position: 'first' | 'middle' | 'last' | 'only';
  stackTrailing?: boolean;
}) {
  return (
    <ListItem
      position={position}
      stackTrailing={stackTrailing}
      leading={<PersonAvatar name={name} member={member} ghost={ghost} size={LIST_TILE} />}
      title={name}
      subtitle={noRate}
      amount={
        <MoneyText
          exact
          amount={amount}
          currency={currency as CurrencyCode}
          locale={locale}
          mode="balance"
          direction={direction}
        />
      }
      accessibilityLabel={`${name}. ${noRate}`}
      trailing={
        <ListPill
          label={addRateLabel}
          accessibilityLabel={`${name}. ${noRate}. ${addRateLabel}`}
          onPress={onAddRate}
        />
      }
    />
  );
}

/**
 * A payment between two members: the pair of avatars, the payer over "→ receiver", the amount
 * with its date under it when it has one (a recorded payment does; a planned transfer has none).
 */
export function OtherRow({
  onPress,
  who,
  fromName,
  toName,
  from,
  to,
  fromGhost,
  toGhost,
  amount,
  currency,
  locale,
  date,
  position,
  divider,
}: {
  /** The whole sentence, for the screen reader. */
  who: string;
  fromName: string;
  toName: string;
  from?: MemberRow;
  to?: MemberRow;
  onPress?: () => void;
  fromGhost: boolean;
  toGhost: boolean;
  amount: bigint;
  currency: string;
  locale: string;
  date?: string;
  /** In a flat list, the slice of the card this row draws. */
  position?: 'first' | 'middle' | 'last' | 'only';
  /** Inside a `ListCard`: a hairline above every row but the first. */
  divider?: boolean;
}) {
  const theme = useTheme();
  const dateText = date
    ? dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
        new Date(date),
      )
    : null;
  return (
    <ListItem
      position={position}
      divider={divider}
      leading={
        <View style={{ flexDirection: 'row' }}>
          <PersonAvatar name={fromName} member={from} ghost={fromGhost} size={30} />
          <View
            style={{
              marginStart: -8,
              borderRadius: 17,
              borderWidth: 2,
              borderColor: theme.color.surfaceMuted,
            }}
          >
            <PersonAvatar name={toName} member={to} ghost={toGhost} size={30} />
          </View>
        </View>
      }
      title={fromName}
      subtitle={
        <Row style={{ gap: 4, alignItems: 'center' }}>
          <Ionicons
            name={directionalIcon('arrow-forward')}
            size={iconSize.sm}
            color={theme.color.brand}
          />
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
            {toName}
          </Text>
        </Row>
      }
      amount={
        <MoneyText
          exact
          amount={amount}
          currency={currency as CurrencyCode}
          locale={locale}
          variant="body"
          mode="plain"
          tone={onPress ? 'brand' : undefined}
        />
      }
      caption={dateText ?? undefined}
      chevron={Boolean(onPress)}
      onPress={onPress}
      accessibilityLabel={otherRowLabel({
        who,
        amount,
        currency,
        locale,
        dateText,
        pressable: Boolean(onPress),
      })}
    />
  );
}
