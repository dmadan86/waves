'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';

import type { MoneyDate } from '@waves/core';

import { CompanyPage } from '@/components/CompanyPage';
import { money } from '@/lib/money';
import { SegmentedTabs } from '@/components/SegmentedTabs';
import { fill } from '@/i18n';
import { useStrings } from '@/i18n-context';
import { b58 } from '@/lib/company/b58Strings';
import { useLocalized } from '@/lib/company/localized';
import {
  filterUpcoming,
  overdueTotals,
  upcomingCounts,
  useMoneyDates,
  type UpcomingFilter,
} from '@/lib/company/moneyDates';
import { useCompanyView } from '@/lib/company/view';

/** The screen each kind already opens on web (the stored `route` is not reliable). */
function pathFor(groupId: string, item: MoneyDate): string {
  const key = item.id.slice(item.id.indexOf(':') + 1);
  const base = `/c/${groupId}`;
  if (item.kind === 'vendor_bill') return `${base}/vendors/${key}`;
  if (item.kind === 'customer_bill') return `${base}/bills/${key}`;
  if (item.kind === 'advance') return `${base}/statement/${key}`;
  return `${base}/wages`;
}

export default function CompanyUpcomingPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const { t, locale } = useStrings();
  const s = useLocalized(b58);
  const cal = t.company.calendar;
  const view = useCompanyView(groupId);
  const all = useMoneyDates(groupId);
  const [filter, setFilter] = useState<UpcomingFilter>('all');
  const [query, setQuery] = useState('');
  const counts = upcomingCounts(all);
  const items = filterUpcoming(all, filter, query);
  const kindLabel: Record<MoneyDate['kind'], string> = {
    wage: cal.kindWage,
    vendor_bill: cal.kindVendorBill,
    customer_bill: cal.kindCustomerBill,
    advance: cal.kindAdvance,
    recurring: cal.kindEvent,
  };
  const empty = query.trim()
    ? s.noMatch
    : filter === 'overdue'
      ? s.nothingOverdue
      : filter === 'upcoming'
        ? s.nothingUpcoming
        : s.nothingDue;
  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );

  return (
    <CompanyPage groupId={groupId} title={s.upcomingTitle} back={`/c/${groupId}/payments`}>
      {!view.isAdmin ? null : (
        <>
          <SegmentedTabs
            label={s.filtersLabel}
            value={filter}
            onChange={setFilter}
            tabs={[
              { value: 'all', label: s.filterAll, badge: counts.all },
              { value: 'overdue', label: s.filterOverdue, badge: counts.overdue },
              { value: 'upcoming', label: s.filterUpcoming, badge: counts.upcoming },
            ]}
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={s.searchPlaceholder}
            aria-label={s.search}
            style={{ marginBottom: 12 }}
          />
          {counts.overdue > 0 ? (
            <section className="panel" role="status">
              <strong>{fill(s.overdueItems, { n: counts.overdue })}</strong>
              <p className="faint">
                {fill(s.totalDue, {
                  amount: overdueTotals(all)
                    .map(([currency, minor]) => money(minor, currency, locale))
                    .join(' · '),
                })}
              </p>
            </section>
          ) : null}
          <section className="panel" id={`panel-${filter}`} role="tabpanel">
            {items.length === 0 ? <p className="faint">{empty}</p> : null}
            {items.map((item) => (
              <Link key={item.id} href={pathFor(groupId, item)} className="item">
                <span className="grow">
                  <span className="title">{item.title}</span>
                  <span className="meta">
                    {kindLabel[item.kind]} · {day(item.day)}
                    {item.overdue ? ` · ${cal.overdue}` : ''}
                  </span>
                </span>
                {item.amountMinor == null ? null : (
                  <span>{money(item.amountMinor, item.currency, locale)}</span>
                )}
              </Link>
            ))}
          </section>
        </>
      )}
    </CompanyPage>
  );
}
