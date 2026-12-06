'use client';

/** Money dates (wages due, vendor and customer bills) for the Upcoming page and the payments headline; same inputs as the phone. */
import { useMemo } from 'react';
import { deriveMoneyDates, type MoneyDate } from '@waves/core';

import { useCompanyDocs } from './useCompanyDocs';
import { useVendorsData } from './useVendors';
export {
  filterUpcoming,
  overdueTotals,
  paymentsHero,
  upcomingCounts,
  type UpcomingFilter,
} from './upcomingList';
import { memberName, todayIso, useCompanyView } from './view';

// shortcut: no repeating-bill rules (no web source for them yet); add them when recurring bills reach web.
export function useMoneyDates(groupId: string): readonly MoneyDate[] {
  const view = useCompanyView(groupId);
  const { vendors } = useVendorsData(groupId);
  const docs = useCompanyDocs(groupId);
  return useMemo(() => {
    if (view.isVendor) return [];
    const people = view.members
      .filter((m) => m.role === 'member' && !m.left_at)
      .map((m) => ({ id: m.id, name: memberName(m, ''), currency: view.currency }));
    return deriveMoneyDates(
      {
        currency: view.currency,
        entries: view.entries,
        people,
        vendors: vendors.vendors,
        vendorLines: vendors.lines,
        documents: docs.docs,
      },
      todayIso(),
    )
      .filter((item) => item.kind !== 'wage' || view.isOwner)
      .sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  }, [view, vendors.vendors, vendors.lines, docs.docs]);
}
