/**
 * Where a "{who} says you are {name} in {group}" push lands: the same card
 * Home shows, on a page of its own, so the tap goes straight to the question.
 */

import { ScrollView } from 'react-native';

import { Screen, useTheme } from '@waves/ui';

import { PlainHeader } from '@/components/standard/PlainHeader';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { LinkRequestsCard } from '@/components/LinkRequestsCard';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';

export default function LinkRequestsScreen() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const { session } = useAuth();
  const [collapseRef, collapse] = useCollapsingTitle();

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.link.screenTitle} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: theme.spacing.lg, paddingBottom: clearance }}
      >
        <LargeTitle collapse={collapse} title={t.link.screenTitle} />
        <LinkRequestsCard enabled={session !== null} showEmpty />
      </ScrollView>
    </Screen>
  );
}
