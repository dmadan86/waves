/** Payments: record wages / money given, wage runs and recent payments. Records only; Waves never moves money. */

import { useState } from 'react';

import { paidToVendors } from '@waves/core';

import { SectionShell } from '@/components/company/bar/SectionShell';
import { RecentActivity, useMoney } from '@/components/company/dashboard/parts';
import {
  EmptyCard,
  ListRow,
  SectionHeader,
  SegmentedPills,
  StandardCard,
  SummaryCard,
} from '@/components/standard';
import { useCompanyDocs } from '@/data/companyDocuments';
import { useCompanyEntries } from '@/data/companyEntries';
import { useCompanyVendors } from '@/data/companyVendors';
import { todayIso } from '@/data/personal';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { paymentQuickActions, paymentsHero } from '@/lib/paymentRows';

export function CompanyPayments({ groupId }: { groupId: string }) {
  const { t } = useStrings();
  const view = useCompanyEntries(groupId);
  const { canUse: canDocs } = useCompanyDocs(groupId);
  const fmt = useMoney(view.currency);
  const [tab, setTab] = useState<'tx' | 'exp'>('tx');
  const [showAllPayments, setShowAllPayments] = useState(false);
  const me = view.me;
  const teamIds = new Set(view.members.filter((m) => m.id !== me?.id).map((m) => m.id));
  const mine = view.entries.filter((e) => !e.deleted && (view.isOwner || teamIds.has(e.memberId)));
  const payments = mine.filter(
    (e) =>
      e.kind === 'wage_payment' ||
      e.kind === 'wages' ||
      e.kind === 'advance' ||
      e.kind === 'reimbursement',
  );
  const expenses = mine.filter((e) => e.kind === 'expense');
  const vendors = useCompanyVendors(groupId);
  let toVendors = 0n;
  if (view.isOwner) for (const v of vendors.balances.values()) if (v > 0n) toVendors += v;
  // Same inputs as the Overview's "Payments due" tile, so the two never disagree.
  // Departed people included, like the Overview: what they are owed or owe is still open.
  const ids = view.members.filter((m) => view.isOwner || teamIds.has(m.id)).map((m) => m.id);
  const { paid: totalPaid, pending: totalPending } = paymentsHero(
    view.entries,
    ids,
    todayIso(),
    toVendors,
  );
  const paidVendors = view.isOwner ? paidToVendors(vendors.lines, todayIso()).thisMonth : 0n;
  const sorted = [...payments].sort((a, b) => b.occurredOn.localeCompare(a.occurredOn));
  const rows = showAllPayments ? sorted : sorted.slice(0, 5);
  return (
    // The bar's Payments tab wears the Overview's dashboard: the pending total rides on the photo.
    <SectionShell
      groupId={groupId}
      view={view}
      tab
      title={t.company.tabPayments}
      icon="cash"
      card={() => (
        <SummaryCard
          title={t.company.totalPending}
          headline={fmt(totalPending)}
          onHeadlinePress={() => router.push(`/group/${groupId}/company-upcoming`)}
          headlineActionLabel={t.company.viewPending}
          footnote={`${t.companyVendors.paidThisMonth} ${fmt(totalPaid + paidVendors)}`}
        />
      )}
    >
      <>
        <SegmentedPills
          options={[
            { value: 'tx' as const, label: t.companyVendors.transactions },
            { value: 'exp' as const, label: t.company.expenses },
          ]}
          value={tab}
          onChange={setTab}
        />
        {/* Wages are listed below; what went to vendors is one line, and their tab has the rest. */}
        {tab === 'tx' && paidVendors > 0n ? (
          <StandardCard>
            <ListRow
              title={t.companyVendors.title}
              subtitle={t.companyVendors.paidThisMonth}
              amount={fmt(paidVendors)}
              onPress={() => router.push(`/group/${groupId}/company-vendors`)}
            />
          </StandardCard>
        ) : null}
        <SectionHeader
          title={tab === 'exp' ? t.company.expenses : t.company.recentTransactions}
          action={
            tab === 'tx' && !showAllPayments && sorted.length > 5
              ? { label: t.company.viewAll, onPress: () => setShowAllPayments(true) }
              : undefined
          }
        />
        {tab === 'exp' ? (
          <RecentActivity
            groupId={groupId}
            view={view}
            entries={expenses}
            limit={expenses.length}
          />
        ) : rows.length === 0 ? (
          <EmptyCard
            icon="cash-outline"
            title={t.company.paymentsNone}
            helper={t.company.paymentsNoneBody}
            action={
              paymentQuickActions({ canDocs }).includes('payWages')
                ? {
                    label: t.company.payWages,
                    onPress: () => router.push(`/group/${groupId}/company-wages`),
                  }
                : undefined
            }
          />
        ) : (
          <RecentActivity groupId={groupId} view={view} entries={rows} limit={rows.length} />
        )}
      </>
    </SectionShell>
  );
}
