/**
 * A Share-it household's budget: one monthly ceiling for the pot, and a cap per
 * category. The same group-level budget a trip uses (`groups.budget_minor`),
 * read here as "per month". Admins set it; everyone sees it.
 */

import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, ScrollView } from 'react-native';

import {
  format as formatMoney,
  money as coreMoney,
  type CurrencyCode,
  fallbackCurrency,
} from '@waves/core';
import { AmountField, Button, Card, ProgressBar, Row, Screen, Text, useTheme } from '@waves/ui';

import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { CategoryBudgets } from '@/components/CategoryBudgets';
import { withScenicGroup } from '@/components/ScenicScope';
import { toLedgerSnapshots, useGroup, useGroupBudget, useSetGroupBudget } from '@/data/hooks';
import { todayIso } from '@/data/personal';
import { isViewer } from '@/data/types';
import { fill, useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { friendlyError } from '@/lib/errors';

function HouseholdBudgetScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const viewerId = useViewerId();
  const { group, members, expenses } = useGroup(groupId);
  const budget = useGroupBudget(groupId);
  const setBudget = useSetGroupBudget(groupId);
  const groupCurrency = group.data?.default_currency ?? fallbackCurrency();
  // A trip's budget keeps the currency it was set in.
  const currency = (group.data?.type === 'trip' && budget.data?.currency) || groupCurrency;
  const current = budget.data?.amountMinor ?? null;
  const isAdmin = (members.data ?? []).some(
    (member) => isViewer(member, viewerId) && member.role === 'admin',
  );
  // A trip's budget is for the whole trip; a household's is per month, with category caps.
  const isTrip = group.data?.type === 'trip';
  const [amount, setAmount] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const shown = amount ?? current ?? 0n;

  const month = todayIso().slice(0, 7);
  const thisMonth = expenses.rows
    .filter((row) => row.currentVersion && !row.deleted_at)
    .filter((row) => isTrip || row.currentVersion!.expense_date.slice(0, 7) === month)
    .map((row) => ({
      category: row.currentVersion!.category,
      currency: row.currentVersion!.currency,
      amountMinor: BigInt(row.currentVersion!.amount),
    }));

  // The budget's currency, against the ceiling. A trip counts the ledger's own figures (a foreign bill
  // with a recorded rate counts in the group currency); a household counts this month's.
  const spent = isTrip
    ? toLedgerSnapshots(expenses.rows, group.data)
        .filter((row) => !row.deletedAt && row.currency === currency)
        .reduce((sum, row) => sum + row.amount, 0n)
    : thisMonth
        .filter((row) => row.currency === currency)
        .reduce((sum, row) => sum + row.amountMinor, 0n);

  const save = async (next: bigint | null): Promise<void> => {
    setError(null);
    try {
      await setBudget.mutateAsync({ amountMinor: next, currency: next === null ? null : currency });
      setAmount(null);
    } catch (caught) {
      setError(friendlyError(caught, t.couldNotSave, 'household.budget'));
    }
  };

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={isTrip ? t.tripInsights.budget : t.household.budgetTitle}
        collapse={collapse}
      />
      {/* The keyboard lifts the page, as on Add vehicle, so the budget amount stays in view while
          typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.xl,
            paddingBottom: clearance,
            gap: theme.spacing.md,
          }}
          showsVerticalScrollIndicator={false}
        >
          <LargeTitle
            collapse={collapse}
            title={isTrip ? t.tripInsights.budget : t.household.budgetTitle}
          />
          <Card style={{ gap: theme.spacing.sm }}>
            {/* A trip's title is already "Trip budget" above; saying it again was noise. */}
            {isTrip ? null : <Text variant="subheading">{t.household.budgetMonthly}</Text>}
            <Text variant="caption" tone="muted">
              {isTrip ? t.tripInsights.budgetHint : t.household.budgetHint}
            </Text>
            {isAdmin ? (
              <>
                <AmountField
                  currency={currency as CurrencyCode}
                  value={shown}
                  onChange={setAmount}
                />
                <Row style={{ gap: theme.spacing.sm }}>
                  <Button
                    label={t.household.budgetSave}
                    size="sm"
                    disabled={setBudget.isPending || amount === null || amount <= 0n}
                    onPress={() => void save(amount)}
                  />
                  {current !== null ? (
                    <Button
                      label={t.household.budgetClear}
                      size="sm"
                      variant="ghost"
                      disabled={setBudget.isPending}
                      onPress={() => void save(null)}
                    />
                  ) : null}
                </Row>
              </>
            ) : (
              <Text variant="subheading">
                {current === null
                  ? t.household.noBudget
                  : formatMoney(coreMoney(current, currency as CurrencyCode), { locale })}
              </Text>
            )}
            {current !== null && current > 0n ? (
              <>
                <ProgressBar progress={Math.min(1, Number((spent * 1000n) / current) / 1000)} />
                <Text variant="caption" tone="muted">
                  {fill(isTrip ? t.tripInsights.budgetSpent : t.household.budgetSpent, {
                    spent: formatMoney(coreMoney(spent, currency as CurrencyCode), { locale }),
                    budget: formatMoney(coreMoney(current, currency as CurrencyCode), { locale }),
                  })}
                </Text>
              </>
            ) : null}
            {error ? (
              <Text accessibilityRole="alert" variant="caption" tone="negative">
                {error}
              </Text>
            ) : null}
          </Card>
          {isTrip ? null : (
            <CategoryBudgets
              groupId={groupId}
              currency={currency}
              isAdmin={isAdmin}
              expenses={thisMonth}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

export default withScenicGroup(HouseholdBudgetScreen);
