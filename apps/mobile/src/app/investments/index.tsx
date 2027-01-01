/** Investments: what goes in each month, what has gone in so far, and one row per holding. */

import { useLocalSearchParams } from 'expo-router';
import { spaceParams } from '@/lib/rentalScope';
import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView, View } from 'react-native';

import {
  goingInPerMonth,
  investedSoFar,
  INVESTMENT_TYPES,
  type CurrencyCode,
  stepOccurrence,
  type InvestmentType,
  type PersonalInvestment,
} from '@waves/core';
import { IconButton, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import {
  ListCard,
  ListItem,
  PlainHeader,
  RowTile,
  SectionHeader,
  StandardCard,
} from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { StatusPill, useWealthMoney } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { usePersonalWealth, useSpaceName, useSpaceCurrency } from '@/data/personalWealth';
import { fill, useStrings } from '@/i18n';
import { Stagger } from '@/lib/anim';
import { useBottomClearance } from '@/lib/clearance';
import { useEntitlement } from '@/lib/useEntitlement';
import { router } from '@/lib/navigation';
import { atInvestmentLimit } from '@/lib/wealthPlan';
import { investedSummary, otherCurrenciesLine } from '@/lib/personalAccounts';
import { dateTimeFormat } from '@/lib/dateTimeFormat';

function InvestmentsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const { space } = useLocalSearchParams<{ space?: string }>();
  const dc = useSpaceCurrency(space);
  const ledger = usePersonalLedger(space);
  const { investments } = usePersonalWealth(space);
  const spaceName = useSpaceName(space);
  const { isPro } = useEntitlement();
  const today = todayIso();

  const active = investments.filter((i) => i.status === 'active');
  const cur = (i: PersonalInvestment): string => i.currency || dc;
  // Default currency only in the figure; every other currency is named under it, never added in.
  const invested = investedSummary(
    active.map((i) => ({
      currency: cur(i),
      amount: investedSoFar({ ...i, currency: cur(i) }, ledger.txns),
    })),
    dc,
  );
  const totalIn = invested.amount;
  const otherNote = otherCurrenciesLine(
    invested.others,
    (amount, currency) => fmt(amount, currency as CurrencyCode),
    (n) => fill(t.personalHome.moreCurrencies, { n }),
  );
  const perMonth = goingInPerMonth(
    ledger.recurrings.filter((r) => active.some((i) => i.id === r.investmentId)),
    dc,
  );
  const limit = atInvestmentLimit(active.length, isPro);

  const nextLabel = (inv: PersonalInvestment): string => {
    const rule = ledger.recurrings.find((r) => r.investmentId === inv.id && r.active);
    if (!rule) return w.noSchedule;
    let d = rule.nextDate;
    for (let i = 0; d < today && i < 800; i += 1) d = stepOccurrence(rule, d);
    return fill(w.nextOn, {
      date: dateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
      }).format(new Date(`${d}T12:00:00`)),
    });
  };

  const groups = INVESTMENT_TYPES.map((type) => ({
    type,
    rows: investments.filter((i) => i.type === type),
  })).filter((g) => g.rows.length > 0);

  const add = (): void =>
    router.push(limit ? '/paywall' : { pathname: '/investments/pick', params: spaceParams(space) });

  if (investments.length === 0) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={w.investments} subtitle={spaceName} />
        <PersonalEmpty
          fill
          title={w.trackInvTitle}
          body={w.emptyInvestments}
          action={w.addInvestment}
          onAction={add}
        />
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={w.investments}
        subtitle={spaceName}
        collapse={collapse}
        trailing={
          <IconButton label={w.addInvestment} onPress={add}>
            <Ionicons name="add" size={iconSize.xl} color={theme.color.brand} />
          </IconButton>
        }
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.lg,
        }}
      >
        <LargeTitle collapse={collapse} title={w.investments} subtitle={spaceName} />
        <StandardCard style={{ gap: theme.spacing.md }}>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="body">{w.goingIn}</Text>
            <Text variant="body" style={{ fontWeight: '700' }}>
              {fmt(perMonth, dc)}
            </Text>
          </Row>
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="body">{w.investedSoFar}</Text>
            <Text variant="body" style={{ fontWeight: '700' }}>
              {fmt(totalIn, dc)}
            </Text>
          </Row>
          {otherNote ? (
            <Text variant="caption" tone="muted">
              {otherNote}
            </Text>
          ) : null}
        </StandardCard>

        {groups.map((g, gi) => (
          <Stagger key={g.type} index={gi}>
            <View style={{ gap: theme.spacing.sm }}>
              <SectionHeader title={w.types[g.type as InvestmentType]} />
              <ListCard>
                {g.rows.map((inv, i) => (
                  <ListItem
                    key={inv.id}
                    divider={i > 0}
                    title={inv.name}
                    leading={
                      <RowTile tint={theme.color.brandSoft}>
                        <Ionicons name="trending-up" size={iconSize.lg} color={theme.color.brand} />
                      </RowTile>
                    }
                    subtitle={inv.status === 'closed' ? undefined : nextLabel(inv)}
                    amount={fmt(
                      investedSoFar({ ...inv, currency: cur(inv) }, ledger.txns),
                      cur(inv),
                    )}
                    trailing={
                      inv.status === 'closed' ? (
                        <StatusPill label={w.closed} tone="neutral" />
                      ) : undefined
                    }
                    onPress={() =>
                      router.push({
                        pathname: '/investments/[id]',
                        params: { id: inv.id, ...spaceParams(space) },
                      })
                    }
                  />
                ))}
              </ListCard>
            </View>
          </Stagger>
        ))}
        {limit ? (
          <Text variant="caption" tone="muted">
            {w.freeInvestmentLimit}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

export default function InvestmentsScreen() {
  return (
    <PersonalGuard>
      <InvestmentsBody />
    </PersonalGuard>
  );
}
