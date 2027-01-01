/** "What you use Waves for": the first-run answer, changeable. Business tools follow it. */

import { ScrollView } from 'react-native';

import { togglePurpose } from '@waves/core';
import { Screen, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { PurposeTiles } from '@/components/onboarding/PurposeTiles';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard/PlainHeader';
import { useStrings } from '@/i18n';
import { usePurposes } from '@/lib/purposeStore';

export default function PurposesSettingsScreen() {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const { t } = useStrings();
  const { picks, ready, setPicks } = usePurposes();

  return (
    <Screen edges={[]}>
      <PlainHeader title={t.account.purposesRow} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: clearance,
          paddingTop: theme.spacing.lg,
          gap: theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.account.purposesRow} />
        <Text variant="body" tone="muted">
          {t.firstRun.intentHint}
        </Text>
        <PurposeTiles
          picked={picks}
          disabled={!ready}
          onToggle={(key) => setPicks(togglePurpose(picks, key))}
        />
        <Text variant="micro" tone="muted" align="center">
          {t.account.purposesFootnote}
        </Text>
      </ScrollView>
    </Screen>
  );
}
