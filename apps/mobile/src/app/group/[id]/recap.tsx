/**
 * Trip recap: the trip, once it is done, in the numbers people repeat.
 *
 * A read of the ledger the phone already mirrors (ADR-005) — no fetch, works
 * offline. Currencies stay apart (ADR-004): a trip billed in rupees and baht
 * gets a card each, never a single total made up by a rate nobody agreed. The
 * per-member figures are the shares and payments the ledger stored; nothing is
 * re-divided here.
 */

import { useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { EmptyState, MoneyText, Row, Screen, Text, useTheme } from '@waves/ui';

import { PlainHeader, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { withScenicGroup } from '@/components/ScenicScope';
import { displayName } from '@/data/types';
import { useGroup } from '@/data/hooks';
import { useViewerId } from '@/lib/auth';
import { InsightsSkeleton } from '@/components/Skeletons';
import { useStrings, fill } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { recapCategoryLabel, tripRecap } from '@/lib/tripRecap';

function RecapScreen() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const viewerId = useViewerId();

  const { group, members, expenses } = useGroup(groupId);
  const myProfileId = viewerId;

  const nameOf = (memberId: string): string => {
    const member = (members.data ?? []).find((m) => m.id === memberId);
    return member ? displayName(member, myProfileId) : '—';
  };

  const categoryLabel = (category: string): string =>
    recapCategoryLabel(t, expenses.rows, category);

  const recapData = useMemo(
    () => tripRecap(expenses.rows, group.data),
    [expenses.rows, group.data],
  );

  const loading = group.isLoading || members.isLoading || expenses.isLoading;

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={t.tripInsights.recap}
        subtitle={group.data?.name ?? undefined}
        collapse={collapse}
      />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.xl,
          paddingTop: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle
          collapse={collapse}
          title={t.tripInsights.recap}
          subtitle={group.data?.name ?? undefined}
        />
        {loading ? (
          <InsightsSkeleton />
        ) : recapData.byCurrency.length === 0 ? (
          <EmptyState title={t.tripInsights.noneYet} body={t.tripInsights.recapSubtitle} />
        ) : (
          recapData.byCurrency.map((block) => (
            <View key={block.currency} style={{ gap: theme.spacing.md }}>
              <StandardCard style={{ alignItems: 'center', gap: theme.spacing.xs }}>
                <MoneyText
                  amount={block.totalMinor}
                  currency={block.currency}
                  locale={locale}
                  variant="display"
                />
                <Text variant="caption" tone="muted">
                  {fill(t.tripInsights.expenseCount, { n: String(block.expenseCount) })}
                </Text>
              </StandardCard>

              <StandardCard style={{ gap: theme.spacing.md }}>
                <RecapRow
                  label={t.tripInsights.perDay}
                  value={
                    <MoneyText
                      amount={block.dailyAverageMinor}
                      currency={block.currency}
                      locale={locale}
                      variant="body"
                      mode="plain"
                    />
                  }
                />
                {block.biggestExpense ? (
                  <RecapRow
                    label={t.tripInsights.biggestBill}
                    detail={block.biggestExpense.description}
                    value={
                      <MoneyText
                        amount={block.biggestExpense.amountMinor}
                        currency={block.currency}
                        locale={locale}
                        variant="body"
                        mode="plain"
                      />
                    }
                  />
                ) : null}
                {block.topCategory ? (
                  <RecapRow
                    label={t.tripInsights.mostSpentOn}
                    detail={categoryLabel(block.topCategory.category)}
                    value={
                      <MoneyText
                        amount={block.topCategory.totalMinor}
                        currency={block.currency}
                        locale={locale}
                        variant="body"
                        mode="plain"
                      />
                    }
                  />
                ) : null}
                {block.topPayer ? (
                  <RecapRow
                    label={t.tripInsights.paidMost}
                    detail={nameOf(block.topPayer.member)}
                    value={
                      <MoneyText
                        amount={block.topPayer.paidMinor}
                        currency={block.currency}
                        locale={locale}
                        variant="body"
                        mode="plain"
                      />
                    }
                  />
                ) : null}
              </StandardCard>
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

function RecapRow({
  label,
  detail,
  value,
}: {
  label: string;
  detail?: string;
  value: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: theme.spacing.md }}>
      <View style={{ flex: 1 }}>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        {detail ? (
          <Text variant="caption" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {value}
    </Row>
  );
}

export default withScenicGroup(RecapScreen);
