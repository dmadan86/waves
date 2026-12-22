/** The month's budget card: the ring, the bar and what is left. */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { iconSize, Row, Text, useTheme } from '@waves/ui';

import { BALANCE_MASK } from '@/components/home/HomeBalanceCard';
import { fill, type useStrings } from '@/i18n';

/** The month's budget: a ring with the share used, what was spent against the
 *  cap, a bar, and a chip saying what is left (and about how much a day). */
export function BudgetSummary({
  progress,
  perDay,
  hidden,
  fmt,
  t,
  onPress,
}: {
  progress: { spent: bigint; limit: bigint; ratio: number };
  perDay: bigint;
  hidden: boolean;
  fmt: (amount: bigint) => string;
  t: ReturnType<typeof useStrings>['t'];
  onPress: () => void;
}) {
  const theme = useTheme();
  const h = t.personalHome;
  const show = (amount: bigint): string => (hidden ? BALANCE_MASK : fmt(amount));
  const percent = Math.round(progress.ratio * 100);
  const over = progress.spent > progress.limit;
  const gap = over ? progress.spent - progress.limit : progress.limit - progress.spent;
  const ink = over ? theme.color.negative : theme.color.brand;
  const chip = `${fill(over ? h.overChip : h.leftChip, { amount: show(gap) })}${
    !over && perDay > 0n ? ` · ${fill(h.aDay, { amount: show(perDay) })}` : ''
  }`;
  const size = 92;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${t.personal.dash.monthlyBudget}. ${show(progress.spent)} ${fill(t.personal.dash.budgetOf, { limit: show(progress.limit) })}. ${percent}%. ${chip}`}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <Row style={{ alignItems: 'center', gap: theme.spacing.lg }}>
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg
            width={size}
            height={size}
            style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}
          >
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={theme.color.brandSoft}
              strokeWidth={stroke}
              fill="none"
            />
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={ink}
              strokeWidth={stroke}
              strokeLinecap="round"
              fill="none"
              strokeDasharray={`${circumference * Math.min(1, progress.ratio)} ${circumference}`}
            />
          </Svg>
          <Text style={{ fontSize: 20, lineHeight: 24, fontWeight: '800' }}>{`${percent}%`}</Text>
          <Text variant="micro" tone="muted" numberOfLines={1}>
            {fill(t.personal.dash.budgetOf, { limit: show(progress.limit) })}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: theme.spacing.xs }}>
          <Text numberOfLines={1} style={{ fontSize: 18, lineHeight: 23, fontWeight: '700' }}>
            {fill(h.spentAmount, { amount: show(progress.spent) })}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {fill(h.budgetLine, { amount: show(progress.limit) })}
          </Text>
          <View
            style={{
              height: 8,
              borderRadius: 4,
              backgroundColor: theme.color.brandSoft,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                width: `${Math.min(100, percent)}%`,
                height: 8,
                borderRadius: 4,
                backgroundColor: ink,
              }}
            />
          </View>
          <Row
            style={{
              alignSelf: 'flex-start',
              alignItems: 'center',
              gap: theme.spacing.xs,
              borderRadius: theme.radius.pill,
              backgroundColor: over ? theme.color.negativeSoft : theme.color.brandSoft,
              paddingHorizontal: theme.spacing.sm,
              paddingVertical: 3,
            }}
          >
            <Ionicons name="locate-outline" size={iconSize.sm} color={ink} />
            <Text variant="micro" numberOfLines={2} style={{ flexShrink: 1 }}>
              {chip}
            </Text>
          </Row>
        </View>
      </Row>
    </Pressable>
  );
}
