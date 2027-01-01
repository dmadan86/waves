/** One goal as a list row: its icon, what is saved of what, the bar, and the date. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import type { Goal } from '@waves/core';
import { iconSize, Text, useTheme } from '@waves/ui';

import { CalmBar } from '@/components/calm/SummaryLine';
import { ListItem, RowTile } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { dateFrom } from '@/lib/expenseDay';
import { DEFAULT_GOAL_ICON } from '@/lib/forecast/goalChips';
import { goalRatio } from '@/lib/goals';

export function GoalRow({
  goal,
  divider,
  onPress,
}: {
  goal: Goal;
  divider: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const g = t.recurringPay.goals;
  const fmt = useWealthMoney();
  const ratio = goalRatio(goal);
  const progress = fill(g.progress, {
    saved: fmt(goal.saved, goal.currency),
    target: fmt(goal.target, goal.currency),
  });
  const when =
    goal.saved >= goal.target
      ? g.reached
      : fill(g.by, {
          // With its year: a goal is often years away.
          date: dateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
            dateFrom(goal.dueDate),
          ),
        });
  return (
    <ListItem
      testID={`goal-${goal.id}`}
      divider={divider}
      leading={
        <RowTile tint={theme.color.brandSoft}>
          <Ionicons
            name={(goal.icon ?? DEFAULT_GOAL_ICON) as keyof typeof Ionicons.glyphMap}
            size={iconSize.lg}
            color={theme.color.brand}
          />
        </RowTile>
      }
      title={goal.name}
      subtitle={
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {`${progress} · ${when}`}
          </Text>
          <CalmBar ratio={ratio} />
        </View>
      }
      accessibilityLabel={`${goal.name}, ${progress}, ${when}`}
      chevron
      onPress={onPress}
    />
  );
}
