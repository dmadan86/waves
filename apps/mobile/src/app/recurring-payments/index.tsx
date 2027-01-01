/** "What do you pay for, month after month?": the twelve most common payments, one tap each. */

import { ScrollView, View } from 'react-native';

import { Button, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { ServiceGrid } from '@/components/recurringPayments/ServiceGrid';
import { useServicePicker } from '@/components/recurringPayments/useServicePicker';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { router } from '@/lib/navigation';
import { popularServices } from '@/lib/recurringPayments/catalog';
import { spaceParams } from '@/lib/rentalScope';

function RecurringPaymentsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const r = t.recurringPay;
  const picker = useServicePicker();

  return (
    <Screen edges={[]}>
      <PlainHeader title={r.title} subtitle={picker.spaceName} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.xl,
        }}
      >
        <LargeTitle collapse={collapse} title={r.title} subtitle={picker.spaceName} />
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="title" accessibilityRole="header">
            {r.question}
          </Text>
          <Text tone="muted">{picker.space ? r.tapPosts : r.tapAsk}</Text>
        </View>
        <ServiceGrid
          services={popularServices(picker.country)}
          labels={picker.labels}
          added={picker.added}
          onPick={picker.add}
        />
        <View style={{ gap: theme.spacing.sm }}>
          <Button
            label={r.seeAll}
            variant="secondary"
            fullWidth
            onPress={() =>
              router.push({
                pathname: '/recurring-payments/all',
                params: spaceParams(picker.space),
              })
            }
          />
          {picker.hasPayments ? (
            <Button label={r.viewAdded} variant="ghost" fullWidth onPress={picker.viewAdded} />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default function RecurringPaymentsScreen() {
  return (
    <PersonalGuard>
      <RecurringPaymentsBody />
    </PersonalGuard>
  );
}
