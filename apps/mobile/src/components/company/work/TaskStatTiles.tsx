import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { iconSize, Text, useTheme } from '@waves/ui';
import { IconDisc } from '@/components/company/dashboard/overviewKit';
import { StandardCard } from '@/components/standard';
import { useStrings } from '@/i18n';
import { companyInk } from '@/components/company/ink';

/** Four equal count tiles over the task list. Not tappable: no matching filter exists. */
export function TaskStatTiles({
  all,
  overdue,
  dueToday,
  completed,
  doneBlue = false,
}: {
  all: number;
  overdue: number;
  dueToday: number;
  completed: number;
  /** One person's page paints Completed blue (the mockup); the team page keeps it green. */
  doneBlue?: boolean;
}) {
  const { t } = useStrings();
  const theme = useTheme();
  const ci = companyInk(theme);
  const tiles = [
    { n: all, label: t.company.workAllTasks, icon: 'checkbox-outline', ink: ci.violet },
    { n: overdue, label: t.company.workOverdue, icon: 'alert-circle-outline', ink: ci.red },
    { n: dueToday, label: t.company.workDueToday, icon: 'calendar-outline', ink: ci.amber },
    {
      n: completed,
      label: t.company.workCompleted,
      icon: 'checkmark-circle-outline',
      ink: doneBlue ? ci.blue : ci.green,
    },
  ] as const;
  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
      {tiles.map((tile) => (
        <View
          key={tile.label}
          accessible
          accessibilityLabel={`${tile.label}: ${tile.n}`}
          style={{ flex: 1, minWidth: 0 }}
        >
          <StandardCard style={{ padding: theme.spacing.sm, gap: 4, alignItems: 'center' }}>
            <IconDisc ink={tile.ink} size={30}>
              <Ionicons name={tile.icon} size={iconSize.sm} color={tile.ink} />
            </IconDisc>
            <Text variant="heading" style={{ fontWeight: '800' }}>
              {tile.n}
            </Text>
            <Text variant="micro" tone="muted" numberOfLines={1}>
              {tile.label}
            </Text>
          </StandardCard>
        </View>
      ))}
    </View>
  );
}
