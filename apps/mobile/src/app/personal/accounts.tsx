/**
 * Accounts: the money things you hold, one card each — Budgets, Loans,
 * Investments, Rentals — with a live one-line summary and a way in.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView } from 'react-native';

import { investedSoFar, loanOutstanding, type CurrencyCode } from '@waves/core';
import { iconSize, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { PersonalTabHeader } from '@/components/personal/PersonalTabHeader';
import { ListCard, ListItem, RowTile } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { usePersonalWealth } from '@/data/personalWealth';
import { usePersonalVehicles } from '@/data/vehicles';
import { fill, plural, useStrings, type PluralForms } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import {
  accountLine,
  otherCurrenciesLine,
  type AccountSummary,
  budgetsSummary,
  investedSummary,
  loansSummary,
  rentalsSummary,
  vehiclesSummary,
} from '@/lib/personalAccounts';
import { monthRent, monthTotals, propertyView } from '@/lib/wealthPlan';

function AccountCard({
  icon,
  title,
  line,
  note,
  onPress,
  divider = true,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  line: string;
  note: string | null;
  onPress: () => void;
  divider?: boolean;
}) {
  const theme = useTheme();
  return (
    <ListItem
      divider={divider}
      accessibilityLabel={`${title}, ${line}${note ? `, ${note}` : ''}`}
      onPress={onPress}
      leading={
        <RowTile tint={theme.color.brandSoft}>
          <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
        </RowTile>
      }
      title={title}
      subtitle={
        <>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {line}
          </Text>
          {note ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {note}
            </Text>
          ) : null}
        </>
      }
      chevron
    />
  );
}

function AccountsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const h = t.personalHome;
  const dc = useDefaultCurrency();
  const fmtMoney = useWealthMoney();
  const fmt = (amount: bigint): string => fmtMoney(amount, dc);
  const { budgets, loans, txns, recurrings } = usePersonalLedger();
  const { investments, properties, tenancies } = usePersonalWealth();
  const { vehicles } = usePersonalVehicles();
  const dayLabel = (iso: string): string =>
    new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  const [today] = useState(todayIso);

  const lines = useMemo(() => {
    const month = today.slice(0, 7);
    const fmtIn = (amount: bigint, currency: string): string =>
      fmtMoney(amount, currency as CurrencyCode);
    const more = (n: number): string => fill(h.moreCurrencies, { n });
    const card = (
      summary: AccountSummary,
      strings: { live: PluralForms; none: string } | { live: string; none: string },
      key: string,
    ) => ({
      line: accountLine(summary, locale, strings, fmt, key),
      note: otherCurrenciesLine(summary.others, fmtIn, more),
    });
    // Shared loans settle in their own group; here their principal is the nearest figure.
    const loansS = loansSummary(
      loans.map((loan) => ({
        direction: loan.direction,
        status: loan.status,
        currency: loan.currency,
        left: loan.synced ? loan.principal : loanOutstanding(loan, txns),
      })),
      dc,
    );
    const investedS = investedSummary(
      investments
        .filter((i) => i.status === 'active')
        .map((i) => {
          const currency = i.currency || dc;
          return { currency, amount: investedSoFar({ ...i, currency }, txns) };
        }),
      dc,
    );
    const rentalsS = rentalsSummary(
      properties
        .filter((p) => p.status === 'active')
        .map((p) => {
          const view = propertyView(p, tenancies, recurrings, txns, today);
          const rent = monthRent([view], txns, month);
          return {
            currency: p.currency || dc,
            amount: monthTotals(rent.received, rent.expected).due,
          };
        }),
      dc,
    );
    const vs = vehiclesSummary(vehicles, today);
    const vehiclesLine =
      vs.count === 0
        ? h.vehiclesNone
        : fill(plural(locale, vs.count, vs.nextDue ? h.vehiclesNext : h.vehiclesLine), {
            n: vs.count,
            date: vs.nextDue ? dayLabel(vs.nextDue) : '',
          });
    return {
      vehicles: { line: vehiclesLine, note: null },
      budgets: card(
        budgetsSummary(budgets, txns, month, dc),
        { live: h.budgetsLine, none: h.budgetsNone },
        'left',
      ),
      loans: card(loansS, { live: h.loansLine, none: h.loansNone }, 'amount'),
      investments: card(investedS, { live: h.investedLine, none: h.investNone }, 'amount'),
      rentals: card(rentalsS, { live: h.rentalsLine, none: h.rentalsNone }, 'amount'),
    };
    // fmt closes over the stable money formatter and currency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    budgets,
    loans,
    txns,
    recurrings,
    investments,
    properties,
    tenancies,
    vehicles,
    today,
    dc,
    locale,
    h,
  ]);

  const tools: { icon: keyof typeof Ionicons.glyphMap; title: string; onPress: () => void }[] = [
    {
      icon: 'calendar-outline',
      title: t.comingUp.seeCalendar,
      onPress: () => router.push('/personal/calendar'),
    },
    {
      icon: 'receipt-outline',
      title: t.comingUp.bigTitle,
      onPress: () => router.push('/personal/bigbills'),
    },
    {
      icon: 'sparkles-outline',
      title: t.spendingAsk.title,
      onPress: () => router.push('/personal/ask'),
    },
    {
      icon: 'grid-outline',
      title: t.allActions.open,
      onPress: () => router.push('/actions?space=personal'),
    },
  ];

  return (
    <Screen edges={[]}>
      <PersonalTabHeader title={h.navAccounts} />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        <ListCard>
          <AccountCard
            divider={false}
            icon="speedometer-outline"
            title={h.accBudgets}
            line={lines.budgets.line}
            note={lines.budgets.note}
            onPress={() => openPlanning('budgets')}
          />
          <AccountCard
            icon="people-outline"
            title={h.accLoans}
            line={lines.loans.line}
            note={lines.loans.note}
            onPress={() => openPlanning('loans')}
          />
          <AccountCard
            icon="trending-up-outline"
            title={h.accInvestments}
            line={lines.investments.line}
            note={lines.investments.note}
            onPress={() => router.push('/investments')}
          />
          <AccountCard
            icon="car-outline"
            title={t.vehicles.vehicles}
            line={lines.vehicles.line}
            note={null}
            onPress={() => router.push('/vehicles')}
          />
          <AccountCard
            icon="home-outline"
            title={h.accRentals}
            line={lines.rentals.line}
            note={lines.rentals.note}
            onPress={() => router.push('/rentals')}
          />
        </ListCard>
        {/* The tools that used to live in Home's ⋮ menu: one row each, so nothing is orphaned. */}
        <ListCard>
          {tools.map((tool, i) => (
            <ListItem
              key={tool.title}
              divider={i > 0}
              onPress={tool.onPress}
              accessibilityLabel={tool.title}
              leading={
                <RowTile tint={theme.color.brandSoft}>
                  <Ionicons name={tool.icon} size={iconSize.lg} color={theme.color.brand} />
                </RowTile>
              }
              title={tool.title}
              chevron
            />
          ))}
        </ListCard>
      </ScrollView>
    </Screen>
  );
}

export default function AccountsScreen() {
  return (
    <PersonalGuard>
      <AccountsBody />
    </PersonalGuard>
  );
}
