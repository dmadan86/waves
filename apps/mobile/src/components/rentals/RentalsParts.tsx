/** Rentals screen pieces: the collected summary card and the due card (soft red) for one tenant. */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

import { useRollingAmount } from '@/lib/anim';
import { clampRolled } from '@/lib/motionMath';
import { CalmBar } from '@/components/calm/SummaryLine';
import { CalmButton } from '@/components/calm/NeedsYouCard';

export function RentSummaryCard({
  label,
  received,
  currency,
  formatAmount,
  expectedText,
  paid,
  paidTotal,
  paidSub,
  ratio,
  count,
  countLabel,
}: {
  label: string;
  received: bigint;
  currency: string;
  formatAmount: (n: bigint) => string;
  /** The formatted expected total, shown after the rolling received figure. */
  expectedText: string;
  paid: number;
  paidTotal: number;
  paidSub: (paid: string, count: string) => string;
  ratio: number;
  count: number;
  countLabel: string;
}) {
  const theme = useTheme();
  // The rolling hooks live here so each animation frame re-renders only this card.
  const rolledReceived = useRollingAmount(received, currency);
  const rolledPaid = useRollingAmount(BigInt(paid));
  const amount = `${formatAmount(rolledReceived)} / ${expectedText}`;
  const sub = paidSub(String(clampRolled(rolledPaid, BigInt(paidTotal))), String(paidTotal));
  return (
    <Row
      accessible
      accessibilityLabel={`${label} ${amount}. ${sub}. ${count} ${countLabel}`}
      style={{
        alignItems: 'center',
        gap: theme.spacing.md,
        padding: theme.spacing.md,
        borderRadius: 16,
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: theme.spacing.xs }}>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <Text variant="heading" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {amount}
        </Text>
        <CalmBar ratio={ratio} />
        <Text variant="caption" tone="muted">
          {sub}
        </Text>
      </View>
      <View
        style={{ alignSelf: 'stretch', width: 1, backgroundColor: theme.color.border }}
        importantForAccessibility="no-hide-descendants"
      />
      <View style={{ alignItems: 'center', gap: 2, minWidth: 76 }}>
        <Ionicons name="home-outline" size={iconSize.xl} color={theme.color.brand} />
        <Text variant="heading">{count}</Text>
        <Text variant="caption" tone="muted">
          {countLabel}
        </Text>
      </View>
    </Row>
  );
}

/** One rent due (today or overdue): amount, who, and Remind / Mark paid. Buttons hide when read-only. */
export function DueCard({
  title,
  amount,
  leading,
  tenant,
  property,
  onOpen,
  remind,
  markPaid,
}: {
  title: string;
  amount: string;
  leading: ReactNode;
  tenant: string;
  property: string;
  onOpen: () => void;
  remind?: { label: string; onPress: () => void };
  markPaid?: { label: string; accessibilityLabel: string; onPress: () => void };
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        padding: theme.spacing.md,
        gap: theme.spacing.sm,
        borderRadius: 16,
        backgroundColor: theme.color.negativeSoft,
      }}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
        <Ionicons name="calendar-outline" size={iconSize.xl} color={theme.color.negative} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            accessibilityRole="header"
            variant="body"
            style={{ fontWeight: '700', color: theme.color.negativeText }}
          >
            {title}
          </Text>
          <Text
            variant="heading"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={{ color: theme.color.negativeText }}
          >
            {amount}
          </Text>
        </View>
      </Row>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${tenant}, ${property}`}
        onPress={onOpen}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.md,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        {leading}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="body" style={{ fontWeight: '700' }} numberOfLines={1}>
            {tenant}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {property}
          </Text>
        </View>
        <Ionicons
          name={directionalIcon('chevron-forward')}
          size={iconSize.md}
          color={theme.color.textMuted}
        />
      </Pressable>
      {remind || markPaid ? (
        <Row style={{ gap: theme.spacing.sm }}>
          {remind ? (
            <CalmButton
              grow
              tone="outline"
              icon="notifications-outline"
              label={remind.label}
              onPress={remind.onPress}
            />
          ) : null}
          {markPaid ? (
            <CalmButton
              grow
              primary
              icon="checkmark"
              label={markPaid.label}
              accessibilityLabel={markPaid.accessibilityLabel}
              onPress={markPaid.onPress}
            />
          ) : null}
        </Row>
      ) : null}
    </View>
  );
}
