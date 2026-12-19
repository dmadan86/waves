/**
 * A household's Money tab: Personal's own Money body over the group's space. Investments, Vehicles
 * and Rentals with a live line each, then the space's tools (calendar, big bills, recap, scan,
 * statement import, members, categories, all actions).
 */
import { useTheme } from '@waves/ui';
import { useLocalSearchParams } from 'expo-router';
import { ActivityIndicator } from 'react-native';

import { AccountsBody, type MoneyTool } from '@/app/personal/accounts';
import { HouseholdTabScreen } from '@/components/household/HouseholdTabScreen';
import { useGroup } from '@/data/hooks';
import { useStrings } from '@/i18n';
import { barMove, householdBarRoute } from '@/lib/householdTab';
import { router, runBarMove } from '@/lib/navigation';
import { planningHref } from '@/lib/openPlanning';
import { hasGroupRentals } from '@/lib/rentalScope';

export default function HouseholdMoneyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const { t } = useStrings();
  const theme = useTheme();
  const { group } = useGroup(groupId);
  const go = (path: string) => () => router.push(path as never);
  const tools: MoneyTool[] = [
    // Planning left the bottom bar (4 tabs + the add/mic capsule); this row is its way in.
    {
      icon: 'calendar-number-outline',
      title: t.personalHome.navPlanning,
      // The same move the bar makes: back down to the mounted group root, not a second copy.
      onPress: () => {
        const href = householdBarRoute(groupId, 'planning');
        runBarMove(barMove(['group', groupId, 'money'], href), href as never);
      },
    },
    {
      icon: 'calendar-outline',
      title: t.comingUp.seeCalendar,
      onPress: go(`/group/${groupId}/calendar`),
    },
    {
      icon: 'receipt-outline',
      title: t.comingUp.bigTitle,
      onPress: go(`/group/${groupId}/bigbills`),
    },
    // Loans live in the couple/home space's encrypted records, like rentals.
    ...(hasGroupRentals(group.data?.type)
      ? [
          {
            icon: 'cash-outline' as const,
            title: t.personal.loans,
            onPress: () => router.push(planningHref('loans', { space: groupId })),
          },
        ]
      : []),
    {
      icon: 'bar-chart-outline',
      title: t.allActions.tiles.recap,
      onPress: go(`/personal/recap?space=${groupId}`),
    },
    {
      icon: 'scan-outline',
      title: t.scanBill,
      // Stamped at the tap, so each scan opens the capture screen fresh.
      onPress: () => router.push(`/capture?scan=${Date.now()}&targetGroupId=${groupId}` as never),
    },
    {
      icon: 'document-text-outline',
      title: t.statementImport.title,
      onPress: go(`/captures/statement?space=${groupId}`),
    },
    {
      icon: 'sparkles-outline',
      title: t.spendingAsk.title,
      onPress: go(`/personal/ask?space=${groupId}`),
    },
    { icon: 'people-outline', title: t.members, onPress: go(`/group/${groupId}/members`) },
    {
      icon: 'pricetags-outline',
      title: t.personal.dash.toolCategories,
      onPress: go('/settings/categories'),
    },
    { icon: 'grid-outline', title: t.allActions.open, onPress: go('/actions?space=family') },
  ];
  // Wait for the group so the tools list does not grow under the user's thumb.
  if (group.isLoading) return <ActivityIndicator style={{ flex: 1 }} color={theme.color.brand} />;
  return (
    <AccountsBody
      space={groupId}
      currency={group.data?.default_currency ?? undefined}
      wealth={hasGroupRentals(group.data?.type)}
      tools={tools}
      // The household's Money tab wears its Home's dashboard, like every household bar tab.
      frame={(card, rest) => (
        <HouseholdTabScreen
          groupId={groupId}
          title={t.personalHome.navAccounts}
          icon="wallet"
          card={() => card}
        >
          {rest}
        </HouseholdTabScreen>
      )}
    />
  );
}
