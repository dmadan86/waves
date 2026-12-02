/** Rentals: what came in this month, who owes now with Remind / Mark paid on the row, and the properties. */

import { PersonalEmpty } from '@/components/personal/PersonalEmpty';
import { useState, type ReactElement } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { iconSize, initialsOf, Row, Screen, Text, useTheme } from '@waves/ui';

import { FormerCouples, NewPhoneNotice } from '@/components/couple/CoupleRentalsExtras';
import { PersonalGuard } from '@/components/PersonalGuard';
import { isFormer } from '@/e2ee/space';
import {
  ListCard,
  ListItem,
  LIST_TILE,
  MonthSwitcher,
  PlainHeader,
  SegmentedPills,
} from '@/components/standard';
import { HEADER_BUTTON } from '@/components/standard/HeaderBar';
import { DoneLine } from '@/components/calm/DoneLine';
import { NeedRow } from '@/components/calm/NeedsYouCard';
import { DueCard, RentSummaryCard } from '@/components/rentals/RentalsParts';
import { NudgeRow } from '@/components/calm/NudgeRow';
import { useRentActions } from '@/components/calm/useRentActions';
import { monthHorizon, rentItems } from '@/lib/calm/rentDue';
import { dueNow, leaseNudge, nameList, paidTenancies } from '@/lib/calm/rentSummary';
import { monthLabel, shiftMonth } from '@/lib/monthNav';
import { shareCsv } from '@/lib/shareCsv';
import { friendlyError } from '@/lib/errors';
import { useToast } from '@/lib/toast';
import { StatusPill, useWealthMoney, type PillTone } from '@/components/wealth/parts';
import { todayIso, usePersonalLedger } from '@/data/personal';
import {
  useOwnPropertyCount,
  usePersonalWealth,
  useSpaceName,
  useSpaceType,
  useSpaceCurrency,
} from '@/data/personalWealth';
import { fill, plural, useStrings } from '@/i18n';
import { otherCurrenciesLine } from '@/lib/personalAccounts';
import type { CurrencyCode } from '@waves/core';
import { useBottomClearance } from '@/lib/clearance';
import { summaryCurrency } from '@/lib/currency';
import { router } from '@/lib/navigation';
import { e2eeNoteFor, spaceParams } from '@/lib/rentalScope';
import { useEntitlement } from '@/lib/useEntitlement';
import { PROPERTY_ICON } from '@/lib/wizardIcons';
import {
  atPropertyLimit,
  dateInMonth,
  monthTotals,
  propertyView,
  rentPeriod,
  yearTotalsCsv,
} from '@/lib/wealthPlan';

export const STATUS_TONE: Record<string, PillTone> = {
  paid: 'positive',
  part: 'warning',
  due: 'negative',
  overdue: 'negative',
  vacant: 'neutral',
};

function RentalsBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const fmt = useWealthMoney();
  const { space } = useLocalSearchParams<{ space?: string }>();
  const defaultCurrency = useSpaceCurrency(space);
  const subtitle = useSpaceName(space);
  const spaceType = useSpaceType(space);
  const ledger = usePersonalLedger(space);
  const { properties, tenancies } = usePersonalWealth(space);
  const ownCount = useOwnPropertyCount(space);
  const { isPro } = useEntitlement();
  const today = todayIso();
  const actions = useRentActions(space, today);
  const [showAll, setShowAll] = useState(false);
  const toast = useToast();
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(() => todayIso().slice(0, 7));
  const [year, setYear] = useState(() => Number(todayIso().slice(0, 4)));

  const active = properties.filter((p) => p.status === 'active');
  // Not the device-region guess ($) while the profile has not loaded: that totalled a wrong $0.
  const dc = summaryCurrency(
    defaultCurrency,
    active.map((p) => p.currency),
  );
  const views = active.map((p) => ({
    p,
    v: propertyView(p, tenancies, ledger.recurrings, ledger.txns, today),
  }));
  const inDc = views.filter((x) => (x.p.currency || dc) === dc);
  const periodOf = (id: string, from: string, to: string) =>
    rentPeriod(id, tenancies, ledger.recurrings, ledger.txns, from, to);
  const monthPeriods = inDc.map((x) => periodOf(x.p.id, `${month}-01`, dateInMonth(month, 31)));
  const sum = {
    received: monthPeriods.reduce((n, p) => n + p.received, 0n),
    expected: monthPeriods.reduce((n, p) => n + p.expected, 0n),
  };
  const yearRows = inDc.map((x) => ({
    id: x.p.id,
    name: x.p.name,
    period: periodOf(x.p.id, `${year}-01-01`, `${year}-12-31`),
  }));
  const yearSum = (k: 'expected' | 'received' | 'pending' | 'expenses' | 'net'): bigint =>
    yearRows.reduce((n, r) => n + r.period[k], 0n);
  const isNow = month === today.slice(0, 7);
  const limit = atPropertyLimit(ownCount, isPro);
  // A former couple is a read-only copy: nothing to add.
  const readOnly = isFormer(space ?? '');
  const add = (): void =>
    router.push(limit ? '/paywall' : { pathname: '/rentals/add', params: spaceParams(space) });
  const statusText: Record<string, string> = {
    paid: w.statusPaid,
    part: w.statusPart,
    due: w.statusDue,
    overdue: w.statusOverdue,
    vacant: w.statusVacant,
  };

  const totals = monthTotals(sum.received, sum.expected);
  const pill = (status: string): ReactElement => (
    <StatusPill label={statusText[status] ?? ''} tone={STATUS_TONE[status] ?? 'neutral'} />
  );
  // Only in a couple/home space: what is said there is read by its members alone.
  const lock = space ? (
    <Row style={{ alignItems: 'center', justifyContent: 'center', gap: theme.spacing.xs }}>
      <Ionicons name="lock-closed-outline" size={iconSize.sm} color={theme.color.textMuted} />
      <Text variant="micro" tone="muted" style={{ flexShrink: 1, textAlign: 'center' }}>
        {e2eeNoteFor(w, spaceType)}
      </Text>
    </Row>
  ) : null;

  if (active.length === 0) {
    return (
      <Screen edges={[]}>
        <PlainHeader title={w.rentals} subtitle={subtitle} />
        <View style={{ flex: 1 }}>
          <PersonalEmpty
            fill
            title={w.trackRentTitle}
            body={w.trackRentSub}
            action={readOnly ? undefined : w.addProperty}
            onAction={readOnly ? undefined : add}
          />
          <View
            style={{
              paddingHorizontal: theme.spacing.xl,
              paddingBottom: clearance + theme.spacing.xl,
            }}
          >
            {lock}
            {space ? null : <FormerCouples />}
          </View>
        </View>
      </Screen>
    );
  }

  const items = rentItems({
    properties: active,
    tenancies,
    recurrings: ledger.recurrings,
    txns: ledger.txns,
    today,
    horizonDays: 7,
    fallbackCurrency: dc,
  });
  const activeTenancies = views.flatMap(({ v }) => (v.tenancy ? [v.tenancy] : []));
  const due = dueNow(items, dc);
  // The total is the default currency only; rows in another currency are named, never added in.
  const otherTotals = new Map<string, bigint>();
  for (const r of items)
    if (r.currency !== dc)
      otherTotals.set(r.currency, (otherTotals.get(r.currency) ?? 0n) + r.amount);
  const otherDue = otherCurrenciesLine(
    [...otherTotals].map(([currency, amount]) => ({ currency, amount })),
    (amount, currency) => fmt(amount, currency as CurrencyCode),
    (n) => fill(t.personalHome.moreCurrencies, { n }),
  );
  // Paid means this month's rent is settled, not merely "outside the week's horizon".
  const unsettled = rentItems({
    properties: active,
    tenancies,
    recurrings: ledger.recurrings,
    txns: ledger.txns,
    today,
    horizonDays: monthHorizon(today),
    fallbackCurrency: dc,
  });
  const paid = paidTenancies(activeTenancies, unsettled);
  const lease = readOnly ? null : leaseNudge(activeTenancies, today);
  const c = t.calm;
  const shortDate = (iso: string): string =>
    new Date(`${iso}T12:00:00`).toLocaleDateString(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
    });
  const names = nameList(
    paid.map((x) => x.tenantName),
    (parts) => {
      try {
        return new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(parts);
      } catch {
        return parts.join(', ');
      }
    },
    (n) => fill(c.andMore, { n: String(n) }),
  );
  const open = (id: string): void =>
    router.push({ pathname: '/rentals/[id]', params: { id, ...spaceParams(space) } });
  const shownViews = showAll ? views : views.slice(0, 3);

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={w.rentals}
        subtitle={mode === 'year' ? String(year) : monthLabel(month, locale)}
        trailing={
          readOnly ? undefined : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={w.addRental}
              onPress={add}
              style={{
                width: HEADER_BUTTON,
                height: HEADER_BUTTON,
                borderRadius: HEADER_BUTTON / 2,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.brandSoft,
              }}
            >
              <Ionicons name="add" size={iconSize.xl} color={theme.color.brand} />
            </Pressable>
          )
        }
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.md,
        }}
      >
        {lock}
        <NewPhoneNotice groupId={space} />
        <SegmentedPills
          value={mode}
          onChange={setMode}
          options={[
            { value: 'month', label: w.viewMonth },
            { value: 'year', label: w.viewYear },
          ]}
        />
        <MonthSwitcher
          label={mode === 'year' ? String(year) : monthLabel(month, locale)}
          prevLabel={w.prevPeriod}
          nextLabel={w.nextPeriod}
          onPrev={() => (mode === 'year' ? setYear(year - 1) : setMonth(shiftMonth(month, -1)))}
          onNext={() => (mode === 'year' ? setYear(year + 1) : setMonth(shiftMonth(month, 1)))}
        />
        {mode === 'year' ? (
          <>
            <ListCard>
              <ListItem
                title={w.yearReceived}
                amount={fmt(yearSum('received'), dc)}
                subtitle={`${w.yearExpected} ${fmt(yearSum('expected'), dc)} · ${w.yearPending} ${fmt(yearSum('pending'), dc)}`}
              />
              <ListItem
                divider
                title={w.yearNet}
                amount={fmt(yearSum('net'), dc)}
                subtitle={`${w.yearExpenses} ${fmt(yearSum('expenses'), dc)}`}
              />
            </ListCard>
            <ListCard>
              {yearRows.map((r, i) => (
                <ListItem
                  key={r.id}
                  divider={i > 0}
                  accessibilityLabel={r.name}
                  onPress={() =>
                    router.push({
                      pathname: '/rentals/[id]',
                      params: { id: r.id, year: String(year), ...spaceParams(space) },
                    })
                  }
                  title={r.name}
                  subtitle={`${w.yearReceived} ${fmt(r.period.received, dc)} / ${fmt(r.period.expected, dc)} · ${w.yearPending} ${fmt(r.period.pending, dc)}`}
                  amount={fmt(r.period.net, dc)}
                  caption={`${w.yearExpenses} ${fmt(r.period.expenses, dc)}`}
                  chevron
                />
              ))}
            </ListCard>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                void shareCsv(
                  `rentals-${year}.csv`,
                  yearTotalsCsv(yearRows, dc, {
                    property: w.csvProperty,
                    expected: w.yearExpected,
                    received: w.yearReceived,
                    pending: w.yearPending,
                    expenses: w.yearExpenses,
                    net: w.yearNet,
                    total: w.csvTotal,
                  }),
                  w.exportYear,
                ).catch((caught) =>
                  toast.show(
                    friendlyError(caught, t.couldNotSave, 'rentals.exportYear'),
                    'negative',
                  ),
                )
              }
              style={{ minHeight: 36, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="body" tone="brand" style={{ fontWeight: '600' }}>
                {w.exportYear}
              </Text>
            </Pressable>
          </>
        ) : null}
        {mode === 'month' ? (
          <>
            <RentSummaryCard
              head={fill(c.rentCollectedHead, {
                received: fmt(sum.received, dc),
                expected: fmt(sum.expected, dc),
              })}
              sub={fill(c.rentPaidCount, {
                paid: String(paid.length),
                count: String(activeTenancies.length),
              })}
              ratio={totals.percent / 100}
            />
          </>
        ) : null}

        {isNow && mode === 'month' ? (
          <>
            {items.length > 0 ? (
              <DueCard title={fill(c.dueNow, { total: fmt(due.total, dc) })}>
                {otherDue ? (
                  <Text variant="caption" tone="muted">
                    {otherDue}
                  </Text>
                ) : null}
                {items.map((r) => {
                  const amount = fmt(r.amount, r.currency);
                  return (
                    <NeedRow
                      key={r.key}
                      icon="person-outline"
                      leading={<Avatar name={r.tenant} />}
                      title={fill(c.rentRowTitle, { tenant: r.tenant, unit: r.unit })}
                      subtitle={
                        r.inDays < 0
                          ? plural(locale, -r.inDays, c.billOverdue).replaceAll('{amount}', amount)
                          : r.inDays === 0
                            ? fill(c.rentRowDueToday, { amount })
                            : fill(c.rentRowDue, { amount, date: shortDate(r.dueDate) })
                      }
                      subtitleTone={r.inDays < 0 ? 'negative' : 'muted'}
                      actions={
                        readOnly
                          ? []
                          : [
                              { label: c.remind, onPress: () => actions.remind(r, amount) },
                              {
                                label: c.markPaid,
                                primary: true,
                                accessibilityLabel: `${c.markPaid}, ${r.tenant}`,
                                onPress: () => actions.markReceived(r),
                              },
                            ]
                      }
                    />
                  );
                })}
              </DueCard>
            ) : (
              <View style={{ paddingVertical: theme.spacing.sm }}>
                <Text variant="subheading">{c.allSet}</Text>
              </View>
            )}

            {paid.length > 0 ? <DoneLine positive text={fill(c.paidInFull, { names })} /> : null}

            {lease ? (
              <NudgeRow
                title={fill(c.leaseEnds, {
                  unit: lease.tenancy.unit ?? '',
                  date: shortDate(lease.tenancy.endDate ?? today),
                })}
                body={plural(locale, lease.days, c.leaseAway).replaceAll(
                  '{tenant}',
                  lease.tenancy.tenantName,
                )}
                action={c.renew}
                onAction={() => open(lease.tenancy.propertyId)}
              />
            ) : null}
          </>
        ) : null}
        {mode === 'month' ? (
          <>
            <Text accessibilityRole="header" variant="subheading">
              {fill(c.properties, { n: String(active.length) })}
            </Text>
            <ListCard>
              {shownViews.map(({ p, v }, i) => (
                <ListItem
                  key={p.id}
                  divider={i > 0}
                  accessibilityLabel={p.name}
                  onPress={() => open(p.id)}
                  leading={
                    <View
                      style={{
                        width: LIST_TILE,
                        height: LIST_TILE,
                        borderRadius: theme.radius.md,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brandSoft,
                      }}
                    >
                      <Ionicons
                        name={PROPERTY_ICON[p.type]}
                        size={iconSize.md}
                        color={theme.color.brand}
                      />
                    </View>
                  }
                  title={p.name}
                  subtitle={`${w.propertyTypes[p.type]} · ${v.tenancy ? v.tenancy.tenantName : w.vacantNote}`}
                  trailing={pill(v.status)}
                  chevron
                />
              ))}
            </ListCard>
            {views.length > 3 ? (
              <Pressable
                hitSlop={{ top: 4, bottom: 4 }}
                accessibilityRole="button"
                onPress={() => setShowAll((x) => !x)}
                style={{ minHeight: 36, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text variant="body" tone="brand" style={{ fontWeight: '600' }}>
                  {showAll ? c.showLess : fill(c.showMore, { n: String(views.length - 3) })}
                </Text>
              </Pressable>
            ) : null}
          </>
        ) : null}
        {limit ? (
          <Text variant="caption" tone="muted">
            {w.freeRentalLimit}
          </Text>
        ) : null}
        {space ? null : <FormerCouples />}
      </ScrollView>
    </Screen>
  );
}

function Avatar({ name }: { name: string }) {
  const theme = useTheme();
  return (
    <View
      style={{
        width: LIST_TILE,
        height: LIST_TILE,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Text variant="caption" tone="brand" style={{ fontWeight: '700' }}>
        {initialsOf(name)}
      </Text>
    </View>
  );
}

export default function RentalsScreen() {
  return (
    <PersonalGuard>
      <RentalsBody />
    </PersonalGuard>
  );
}
