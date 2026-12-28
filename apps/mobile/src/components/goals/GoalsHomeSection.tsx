/** Home's Goals section, in Personal and in a Family or Couple space: the soonest three, or an invitation. */

import { View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { LIST_TILE, ListCard, ListItem, SectionHeader } from '@/components/standard';
import { useGoals } from '@/data/goals';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { spaceParams } from '@/lib/rentalScope';

import { GoalRow } from './GoalRow';

export function GoalsHomeSection({ space }: { space?: string }) {
  const theme = useTheme();
  const { t } = useStrings();
  const g = t.recurringPay.goals;
  const { loaded, goals } = useGoals(space);
  // Never invite somebody to set a first goal while theirs are still being read.
  if (!loaded) return null;
  const open = (params: Record<string, string> = {}): void =>
    router.push({ pathname: '/goals', params: { ...spaceParams(space), ...params } });
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <SectionHeader title={g.title} action={{ label: g.seeAll, onPress: () => open() }} />
      <ListCard>
        {goals.length === 0 ? (
          <ListItem
            testID="home-goals-empty"
            leading={
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                style={{
                  width: LIST_TILE,
                  height: LIST_TILE,
                  borderRadius: theme.radius.lg,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: theme.color.surfaceMuted,
                }}
              >
                <Text maxFontSizeMultiplier={1.2} style={{ fontSize: 24, lineHeight: 30 }}>
                  🎯
                </Text>
              </View>
            }
            title={g.emptyTitle}
            subtitle={g.emptyBody}
            chevron
            onPress={() => open({ add: '1' })}
          />
        ) : (
          goals
            .slice(0, 3)
            .map((goal, i) => (
              <GoalRow
                key={goal.id}
                goal={goal}
                divider={i > 0}
                onPress={() => open({ goal: goal.id })}
              />
            ))
        )}
      </ListCard>
    </View>
  );
}
