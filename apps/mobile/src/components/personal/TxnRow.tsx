/**
 * The one money row of Personal: an entry, a recurring rule, a budget line, a bill coming up.
 * Same icon rule everywhere (the entry's own words go to the badge, so "Netflix" or "chai" get
 * their specific icon), same signed amount in the theme's income / expense inks, one minus glyph,
 * overdue in the negative ink and a paused rule muted. Wraps `ListItem`, so spacing is the
 * standard list's; pass `position` in a FlashList, `divider` inside a `ListCard`.
 */

import type { ReactNode } from 'react';

import { useWindowDimensions, View } from 'react-native';

import { Row, Text, useTheme } from '@waves/ui';
import type { CurrencyCode } from '@waves/core';

import { CategoryBadge } from '@/components/Category';
import { LIST_TILE, ListItem } from '@/components/standard';
import { actionBelowName } from '@/lib/actionBelowName';
import { useWealthMoney } from '@/components/wealth/parts';

/** The one minus glyph (U+2212): wider than a hyphen, the same width as the plus. */
export const MINUS = '−';

export function TxnRow({
  category,
  note,
  title,
  subtitle,
  amount,
  currency,
  income = false,
  caption,
  overdue = false,
  paused = false,
  trailing,
  chevron,
  onPress,
  onLongPress,
  selected,
  divider,
  position,
  accessibilityLabel,
  titleAccessory,
  leading,
  action,
  titleLines,
}: {
  category: string | null | undefined;
  /** The entry's own words, for the specific icon. Always pass it when there is one. */
  note?: string | null;
  title: string;
  subtitle?: string;
  amount: bigint;
  currency: CurrencyCode;
  income?: boolean;
  /** "Due in 3 days", a payment method. */
  caption?: string;
  /** Past due: the amount and the caption turn negative. */
  overdue?: boolean;
  /** A paused rule: muted amount and title. */
  paused?: boolean;
  trailing?: ReactNode;
  chevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  /** Set while rows are being selected: the row is a checkbox, ticked or not. */
  selected?: boolean;
  divider?: boolean;
  position?: 'first' | 'middle' | 'last' | 'only';
  accessibilityLabel?: string;
  titleAccessory?: ReactNode;
  /** Replaces the category badge (a rent tile, a vehicle). */
  leading?: ReactNode;
  /** A compact button under the amount (Mark paid): the amount then sits in the trailing column. */
  action?: ReactNode;
  /** Lines the name may wrap to (default one). */
  titleLines?: number;
}) {
  const theme = useTheme();
  const fmt = useWealthMoney();
  const { fontScale } = useWindowDimensions();
  const below = Boolean(action) && actionBelowName(fontScale);
  const signed = `${income ? '+' : MINUS}${fmt(amount < 0n ? -amount : amount, currency)}`;
  const ink = paused
    ? theme.color.textMuted
    : overdue
      ? theme.color.negativeText
      : income
        ? theme.color.incomeText
        : theme.color.expenseText;
  return (
    <ListItem
      accessibilityLabel={
        accessibilityLabel ?? `${title}, ${signed}${caption ? `, ${caption}` : ''}`
      }
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole={selected === undefined ? undefined : 'checkbox'}
      accessibilityState={selected === undefined ? undefined : { checked: selected }}
      divider={divider}
      position={position}
      chevron={chevron}
      leading={
        leading ?? (
          <CategoryBadge
            category={category ?? 'other'}
            description={note ?? undefined}
            meta={null}
            size={LIST_TILE}
          />
        )
      }
      title={title}
      titleColor={paused ? theme.color.textMuted : undefined}
      titleAccessory={titleAccessory}
      titleLines={titleLines}
      subtitle={
        below ? (
          <>
            {subtitle ? (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
            {/* A money figure is never cut: it keeps its width, and the action wraps below it. */}
            <Row
              style={{
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                columnGap: theme.spacing.sm,
                rowGap: theme.spacing.xs,
              }}
            >
              <Text style={{ fontWeight: '700', color: ink, flexShrink: 0 }}>{signed}</Text>
              {action}
            </Row>
          </>
        ) : (
          subtitle
        )
      }
      amount={action ? undefined : signed}
      amountColor={ink}
      caption={action ? undefined : caption}
      captionColor={overdue && !paused ? theme.color.negativeText : undefined}
      trailing={
        action && !below ? (
          <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
            <View style={{ alignItems: 'flex-end', gap: theme.spacing.xs, flexShrink: 0 }}>
              <Text numberOfLines={1} style={{ fontWeight: '700', color: ink }}>
                {signed}
              </Text>
              {action}
            </View>
            {trailing}
          </Row>
        ) : (
          trailing
        )
      }
    />
  );
}
