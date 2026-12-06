/** "Planned this month": the donut of money going out by category, then Coming in / Going out / Left. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { resolveCategory } from '@waves/core';
import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { MINUS } from '@/components/personal/TxnRow';
import { Ring } from '@/components/plan/Ring';
import { fill, useStrings } from '@/i18n';
import { donutSlices, planTotals, type PlanItem } from '@/lib/planMonth';

export function PlannedCard({
  items,
  moneyText,
  onAddIncome,
}: {
  items: readonly PlanItem[];
  moneyText: (amount: bigint) => string;
  /** With no income planned, "Left" becomes this prompt: a negative balance would mislead. */
  onAddIncome?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const totals = planTotals(items);
  const slices = donutSlices(items.filter((i) => !i.income));
  const nameOf = (category: string | null, other: boolean): string =>
    other || !category
      ? t.planMonth.other
      : (t.categories[category as keyof typeof t.categories] ?? category);
  const colorOf = (category: string | null, other: boolean): string =>
    other || !category ? theme.color.textFaint : theme.tint[resolveCategory(category).tint].ink;
  const out = moneyText(totals.outTotal);
  const summary = fill(t.planMonth.donutLabel, {
    amount: out,
    items: slices.map((s) => `${nameOf(s.category, s.other)} ${s.percent}%`).join(', '),
  });
  const tile = (
    label: string,
    value: string,
    icon: keyof typeof Ionicons.glyphMap,
    bg: string,
    color: string,
    onPress?: () => void,
  ) => {
    // A plain View unless the tile is a prompt, so static totals are not announced as buttons.
    const Wrap = onPress ? Pressable : View;
    return (
      <Wrap
        {...(onPress ? { accessibilityRole: 'button' as const, onPress } : {})}
        style={{
          flex: 1,
          minWidth: 0,
          gap: 2,
          padding: theme.spacing.sm,
          borderRadius: theme.radius.md,
          backgroundColor: bg,
        }}
      >
        <Row style={{ alignItems: 'center', gap: 4 }}>
          <Ionicons name={icon} size={iconSize.sm} color={color} />
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {label}
          </Text>
        </Row>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontWeight: '800', color }}>
          {value}
        </Text>
      </Wrap>
    );
  };
  return (
    <View
      style={{
        gap: theme.spacing.md,
        padding: theme.spacing.md,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border,
        backgroundColor: theme.color.surface,
      }}
    >
      <Text variant="caption" tone="muted" style={{ fontWeight: '700' }}>
        {t.planMonth.plannedThisMonth}
      </Text>
      {slices.length > 0 ? (
        <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
          <Ring
            label={summary}
            size={116}
            stroke={16}
            segments={slices.map((s) => ({
              value: Number(s.amount),
              color: colorOf(s.category, s.other),
            }))}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ fontWeight: '800', fontSize: 15 }}
            >
              {out}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {t.planMonth.goingOutCentre}
            </Text>
          </Ring>
          <View
            style={{ flex: 1, minWidth: 0, gap: 6 }}
            importantForAccessibility="no-hide-descendants"
          >
            {slices.map((s) => (
              <Row
                key={s.other ? 'other' : String(s.category)}
                style={{ alignItems: 'center', gap: 6 }}
              >
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 3,
                    backgroundColor: colorOf(s.category, s.other),
                  }}
                />
                <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
                  {nameOf(s.category, s.other)}
                </Text>
                <Text variant="caption" style={{ fontWeight: '700' }}>
                  {s.percent}%
                </Text>
              </Row>
            ))}
          </View>
        </Row>
      ) : null}
      <Row style={{ gap: theme.spacing.sm }}>
        {tile(
          t.planMonth.comingIn,
          moneyText(totals.inTotal),
          'arrow-down-outline',
          theme.color.positiveSoft,
          theme.color.incomeText,
        )}
        {tile(
          t.planMonth.goingOut,
          out,
          'arrow-up-outline',
          theme.color.negativeSoft,
          theme.color.expenseText,
        )}
        {totals.inTotal === 0n && onAddIncome
          ? tile(
              t.planMonth.left,
              t.personal.addIncome,
              'wallet-outline',
              theme.color.brandSoft,
              theme.color.brand,
              onAddIncome,
            )
          : tile(
              t.planMonth.left,
              (totals.left < 0n ? MINUS : '') +
                moneyText(totals.left < 0n ? -totals.left : totals.left),
              'wallet-outline',
              theme.color.brandSoft,
              totals.left < 0n ? theme.color.negativeText : theme.color.brand,
            )}
      </Row>
    </View>
  );
}
