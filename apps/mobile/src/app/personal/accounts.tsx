/**
 * Money: what you hold (Investments, Vehicles, Rentals) with a live one-line summary each, then the
 * tools that have no tab of their own. Budgets and Loans live in one place only: the Plan tab.
 */

import { useMemo, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScrollView } from 'react-native';

import { investedSoFar, type CurrencyCode } from '@waves/core';
import { iconSize, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import { PersonalTabScreen } from '@/components/personal/PersonalTabScreen';
import { ListCard, ListItem, RowTile, SectionHeader } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import { usePersonalWealth } from '@/data/personalWealth';
import { usePersonalVehicles } from '@/data/vehicles';
import { useKids } from '@/data/kids';
import { unpaidTerms } from '@/lib/kidsPlan';
import { fill, plural, useStrings, type PluralForms } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDefaultCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { openPlanning } from '@/lib/openPlanning';
import { spaceParams } from '@/lib/rentalScope';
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

export interface MoneyTool {
  readonly icon: keyof typeof Ionicons.glyphMap;
  readonly title: string;
  readonly onPress: () => void;
}

/**
 * The Money tab's body. Personal's own, and (with `space`) a household's: the same cards over the
 * group's investments, vehicles and rentals, then the space's own `tools`.
 */
export function AccountsBody({
  space,
  header,
  frame,
  tools: spaceTools,
  currency,
  wealth = true,
}: {
  space?: string;
  /** The plain header over the page (a household). Without it, `frame` draws the screen. */
  header?: ReactNode;
  /**
   * Personal's tab root: the first card (what you hold) and the rest, handed to the dashboard
   * shell the other Personal tabs wear (`PersonalTabScreen`).
   */
  frame?: (card: ReactNode, rest: ReactNode) => ReactNode;
  tools?: readonly MoneyTool[];
  currency?: string;
  /** False for a space with nothing to hold (a trip-like household): only the tools. */
  wealth?: boolean;
}) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const h = t.personalHome;
  const deviceCurrency = useDefaultCurrency();
  const dc = currency ?? deviceCurrency;
  const fmtMoney = useWealthMoney();
  const fmt = (amount: bigint): string => fmtMoney(amount, dc);
  const { txns, recurrings } = usePersonalLedger(space);
  const { investments, properties, tenancies } = usePersonalWealth(space);
  const { vehicles } = usePersonalVehicles(space);
  const kids = useKids(space);
  const dayLabel = (iso: string): string =>
    dateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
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
    const nextKid = unpaidTerms(kids, today).find((d) => d.inDays >= -60);
    const kidsLine =
      kids.length === 0
        ? t.kids.accountsCardSub
        : nextKid
          ? fill(plural(locale, kids.length, t.kids.kidsNext), {
              n: kids.length,
              date: dayLabel(nextKid.date),
            })
          : plural(locale, kids.length, t.kids.childrenCount);
    return {
      kids: { line: kidsLine, note: null },
      vehicles: { line: vehiclesLine, note: null },
      investments: card(investedS, { live: h.investedLine, none: h.investNone }, 'amount'),
      rentals: card(rentalsS, { live: h.rentalsLine, none: h.rentalsNone }, 'amount'),
    };
    // fmt closes over the stable money formatter and currency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    txns,
    recurrings,
    investments,
    properties,
    tenancies,
    vehicles,
    kids,
    today,
    dc,
    locale,
    h,
    t,
  ]);

  const personalTools: readonly MoneyTool[] = [
    // Planning left the bottom bar (4 tabs + the add/mic capsule); this row is its way in.
    {
      icon: 'calendar-number-outline',
      title: h.navPlanning,
      onPress: () => openPlanning('recurring'),
    },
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

  const holdCard = wealth ? (
    <ListCard>
      <AccountCard
        divider={false}
        icon="trending-up-outline"
        title={h.accInvestments}
        line={lines.investments.line}
        note={lines.investments.note}
        onPress={() => router.push({ pathname: '/investments', params: spaceParams(space) })}
      />
      <AccountCard
        icon="car-outline"
        title={t.vehicles.vehicles}
        line={lines.vehicles.line}
        note={null}
        onPress={() => router.push({ pathname: '/vehicles', params: spaceParams(space) })}
      />
      <AccountCard
        icon="school-outline"
        title={t.kids.kids}
        line={lines.kids.line}
        note={null}
        onPress={() => router.push({ pathname: '/kids', params: spaceParams(space) })}
      />
      <AccountCard
        icon="home-outline"
        title={h.accRentals}
        line={lines.rentals.line}
        note={lines.rentals.note}
        onPress={() => router.push({ pathname: '/rentals', params: spaceParams(space) })}
      />
    </ListCard>
  ) : null;
  const toolsCard = (
    <ListCard>
      {(spaceTools ?? personalTools).map((tool, i) => (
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
  );
  const toolsTitle = <SectionHeader title={h.sectionTools} />;

  if (frame)
    return frame(
      holdCard ?? toolsCard,
      holdCard ? (
        <>
          {/* The tools that used to live in Home's ⋮ menu: one row each, so nothing is orphaned. */}
          {toolsTitle}
          {toolsCard}
        </>
      ) : null,
    );

  return (
    <Screen edges={[]}>
      {header}
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
        showsVerticalScrollIndicator={false}
      >
        {wealth ? <SectionHeader title={h.sectionHold} /> : null}
        {holdCard}
        {/* The tools that used to live in Home's ⋮ menu: one row each, so nothing is orphaned. */}
        {toolsTitle}
        {toolsCard}
      </ScrollView>
    </Screen>
  );
}

export default function AccountsScreen() {
  const { t } = useStrings();
  return (
    <PersonalGuard>
      {/* The tab root wears Personal Home's dashboard, like every Personal bar tab. */}
      <AccountsBody
        frame={(card, rest) => (
          <PersonalTabScreen title={t.personalHome.navAccounts} icon="wallet" card={() => card}>
            {rest}
          </PersonalTabScreen>
        )}
      />
    </PersonalGuard>
  );
}
