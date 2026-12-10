/**
 * The Kids report, for one child or all of them: spent this year and this school year, by what it
 * was for, the next 12 months of dues, paid against due, and set aside against needed. Figures
 * are in one currency; other currencies are named under the spend, never added in.
 */

import { View } from 'react-native';

import type { CurrencyCode, PersonalChild, PersonalTxn } from '@waves/core';
import { BarList, Row, Text, useTheme } from '@waves/ui';

import { StandardCard } from '@/components/standard';
import { useWealthMoney } from '@/components/wealth/parts';
import { fill, plural, useStrings } from '@/i18n';
import { dateTimeFormat } from '@/lib/dateTimeFormat';
import {
  calendarYear,
  otherCurrencySpend,
  paidVsDue,
  savedVsNeeded,
  schoolYear,
  spendBy,
  upcomingByMonth,
  type DayRange,
} from '@/lib/kidsPlan';

export function KidsReport({
  kids,
  txns,
  currency,
  today,
}: {
  kids: readonly PersonalChild[];
  /** Expenses tagged to these children. */
  txns: readonly PersonalTxn[];
  currency: CurrencyCode;
  today: string;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const k = t.kids;
  const fmt = useWealthMoney();
  const cal = calendarYear(today);
  // One school year for the whole report only when every child starts on the same month.
  const months = [...new Set(kids.map((c) => c.yearStartMonth))];
  const startMonth = months.length === 1 ? months[0] : null;
  const school: DayRange | null = startMonth ? schoolYear(today, startMonth) : null;
  const year = spendBy(txns, cal, currency, k.otherLabel);
  const term = school ? spendBy(txns, school, currency, k.otherLabel) : null;
  const others = otherCurrencySpend(txns, school ?? cal, currency);
  const byItem = (term ?? year).rows;
  const upcoming = upcomingByMonth(kids, today, currency).filter((m) => m.total > 0n);
  const pvd = paidVsDue(
    kids,
    (c) => (c.yearStartMonth ? schoolYear(today, c.yearStartMonth) : cal),
    currency,
  );
  const saved = savedVsNeeded(kids, currency, today);
  const monthName = (m: string): string =>
    dateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${m}-01T00:00:00Z`),
    );

  const figure = (label: string, amount: bigint) => (
    <View style={{ flex: 1, gap: 2 }}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <Text variant="title" style={{ fontWeight: '800' }} numberOfLines={1}>
        {fmt(amount, currency)}
      </Text>
    </View>
  );

  return (
    <View style={{ gap: theme.spacing.md }}>
      <StandardCard style={{ gap: theme.spacing.sm }}>
        <Row style={{ gap: theme.spacing.md }}>
          {figure(k.thisYear, year.total)}
          {term ? figure(k.schoolYear, term.total) : null}
        </Row>
        {others.length > 0 ? (
          <Text variant="caption" tone="muted">
            {others.map((o) => fmt(o.amount, o.currency as CurrencyCode)).join(' · ')}
          </Text>
        ) : null}
        {pvd.due > 0n || pvd.unknown > 0 ? (
          <Text variant="caption" tone="muted">
            {[
              pvd.due > 0n
                ? fill(k.paidVsDue, { paid: fmt(pvd.paid, currency), due: fmt(pvd.due, currency) })
                : null,
              pvd.unknown > 0 ? plural(locale, pvd.unknown, k.unknownAmounts) : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        {saved.plans > 0 ? (
          <Text variant="caption" tone="muted">
            {fill(k.savedVsNeeded, {
              saved: fmt(saved.saved, currency),
              needed: fmt(saved.needed, currency),
            })}
          </Text>
        ) : null}
      </StandardCard>

      <StandardCard style={{ gap: theme.spacing.md }}>
        <Text variant="body" style={{ fontWeight: '700' }}>
          {k.byItem}
        </Text>
        {byItem.length === 0 ? (
          <Text variant="caption" tone="muted">
            {k.noSpend}
          </Text>
        ) : (
          <BarList
            data={byItem.map((r) => ({
              key: r.label,
              label: r.label,
              value: r.total,
              formatted: fmt(r.total, currency),
            }))}
          />
        )}
      </StandardCard>

      {upcoming.length > 0 ? (
        <StandardCard style={{ gap: theme.spacing.md }}>
          <Text variant="body" style={{ fontWeight: '700' }}>
            {k.next12}
          </Text>
          <BarList
            data={upcoming.map((m) => ({
              key: m.month,
              label: monthName(m.month),
              value: m.total,
              formatted: fmt(m.total, currency),
              tint: 'peach',
            }))}
          />
        </StandardCard>
      ) : null}
    </View>
  );
}
