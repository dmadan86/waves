/**
 * Money: what you hold (Investments, Vehicles, Rentals) with a live one-line summary each, then the
 * tools that have no tab of their own. Budgets and Loans live in one place only: the Plan tab.
 */

import { useMemo, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView } from 'react-native';

import { investedSoFar, type CurrencyCode } from '@waves/core';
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
import {
  accountLine,
  otherCurrenciesLine,
  type AccountSummary,
  investedSummary,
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
  const { txns, recurrings } = usePersonalLedger();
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
      investments: card(investedS, { live: h.investedLine, none: h.investNone }, 'amount'),
      rentals: card(rentalsS, { live: h.rentalsLine, none: h.rentalsNone }, 'amount'),
    };
    // fmt closes over the stable money formatter and currency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [txns, recurrings, investments, properties, tenancies, vehicles, today, dc, locale, h]);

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
