/**
 * A vendor's view of a business, on the dashboard Home and Personal open on: the hero carries
 * where they stand with the business (what it owes them, or their advance), their orders and
 * history counts, and their actions (business details, their details, add a bill); below sit
 * the orders and the history.
 */
import { useState } from 'react';
import { View } from 'react-native';

import { vendorLineDisputed } from '@waves/core';
import { Text, useTheme } from '@waves/ui';

import { CompanyDashboardScreen } from '@/components/company/dashboard/CompanyDashboardScreen';
import { useMoney } from '@/components/company/dashboard/parts';
import { VendorLineForm } from '@/components/company/vendors/forms';
import { BankChangedNotice } from '@/components/company/details/DetailsCard';
import { DashboardActions } from '@/components/dashboard/DashboardActions';
import { DashboardStats } from '@/components/dashboard/DashboardStats';
import { BALANCE_MASK, HomeBalanceCard } from '@/components/home/ScenicBalanceCard';
import { useCompanyCard, useBankNotice } from '@/data/companyDetails';
import { VendorHistory } from '@/components/company/vendors/VendorHistory';
import { StalledSyncBanner } from '@/components/SyncBanner';
import { SectionHeader, StandardCard } from '@/components/standard';
import { useCompanyEntries, useCompanySuspended } from '@/data/companyEntries';
import { OrderRow } from '@/components/company/vendors/orderParts';
import { useVendorOrders } from '@/data/companyVendorOrders';
import { useCompanyVendors } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { useBalanceHidden } from '@/lib/balanceHidden';
import { router } from '@/lib/navigation';

export function VendorHome({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const eye = useBalanceHidden();
  const { t, locale } = useStrings();
  const s = t.companyVendors;
  const company = useCompanyEntries(groupId);
  const view = useCompanyVendors(groupId);
  const fmt = useMoney(view.currency);
  const [adding, setAdding] = useState(false);
  // A suspended or lapsed company is read-only (the header shows why); the server refuses with COMPANY_BLOCKED.
  const suspended = useCompanySuspended(groupId);
  const vendor = view.vendors.find((v) => v.memberId === view.myMemberId);
  const companyCard = useCompanyCard(groupId);
  const bankNotice = useBankNotice(companyCard);
  const orders = useVendorOrders(groupId);
  const balance = vendor ? (view.balances.get(vendor.id) ?? 0n) : 0n;
  // A payment marked Not received still counts until the business voids it: never call that "All settled".
  const disputed = vendor
    ? view.lines.some((l) => l.vendorId === vendor.id && vendorLineDisputed(l))
    : false;
  const masked = eye.hidden || !eye.ready;
  const vendorLines = vendor ? view.lines.filter((l) => l.vendorId === vendor.id) : [];
  const amount = fmt(balance < 0n ? -balance : balance);
  const standing = fill(
    balance > 0n
      ? s.companyOwes
      : balance < 0n
        ? s.yourAdvance
        : disputed
          ? s.booksSettled
          : s.allSettled,
    { amount: masked ? BALANCE_MASK : amount },
  );
  return (
    <CompanyDashboardScreen
      groupId={groupId}
      view={company}
      showGear={false}
      subtitle={vendor?.name ?? s.title}
      overlays={
        adding && vendor && !suspended ? (
          <VendorLineForm
            groupId={groupId}
            vendorId={vendor.id}
            currency={view.currency}
            submitted
            onClose={() => setAdding(false)}
          />
        ) : null
      }
      hero={(blurTarget) => (
        <HomeBalanceCard
          net={0n}
          owed={0n}
          owing={0n}
          owedGroups={0}
          owingGroups={0}
          label={t.dashboard.vendorBalance}
          amountText={vendor ? amount : '—'}
          currency={view.currency}
          locale={locale}
          hidden={masked}
          onToggleHide={eye.toggle}
          settling={false}
          loading={!eye.ready}
          blurTarget={blurTarget}
          sides={
            <DashboardStats
              hidden={masked}
              loading={false}
              items={[
                {
                  key: 'orders',
                  icon: 'cube-outline',
                  tone: 'brand',
                  label: s.ordersTab,
                  value: String(orders.length),
                  notMoney: true,
                },
                {
                  key: 'history',
                  icon: 'time-outline',
                  tone: 'warning',
                  label: s.history,
                  value: String(vendorLines.length),
                  notMoney: true,
                },
              ]}
            />
          }
          extra={
            vendor ? (
              <View style={{ gap: 2, paddingHorizontal: theme.spacing.lg }}>
                <Text variant="caption" style={{ fontWeight: '600' }}>
                  {standing}
                </Text>
                {disputed ? (
                  <Text variant="caption" tone="muted">
                    {s.disputedNote}
                  </Text>
                ) : null}
              </View>
            ) : null
          }
          footer={
            vendor ? (
              <DashboardActions
                items={[
                  {
                    key: 'business',
                    label: t.companyDetails.title,
                    icon: 'business-outline',
                    onPress: () => router.push(`/group/${groupId}/company-details`),
                  },
                  {
                    key: 'mine',
                    label: t.companyDetails.myDetails,
                    icon: 'person-outline',
                    onPress: () =>
                      router.push(`/group/${groupId}/company-details?vendorId=${vendor.id}&mine=1`),
                  },
                  // A suspended or lapsed company is read-only: no new bills.
                  ...(suspended
                    ? []
                    : [
                        {
                          key: 'bill',
                          label: s.addBill,
                          icon: 'add' as const,
                          primary: true,
                          onPress: () => setAdding(true),
                        },
                      ]),
                ]}
              />
            ) : undefined
          }
        />
      )}
    >
      {/* A refused bill or reply says why here, instead of the line silently disappearing. */}
      <StalledSyncBanner groupId={groupId} />
      {vendor ? (
        <>
          {bankNotice.show ? (
            <BankChangedNotice
              view={{ show: bankNotice.show, at: companyCard.card?.bankChangedAt }}
              onNoted={bankNotice.markNoted}
            />
          ) : null}
          <SectionHeader title={s.ordersTab} />
          <StandardCard>
            {orders.length === 0 ? (
              <Text tone="muted">{s.noOrders}</Text>
            ) : (
              orders.map((o, index) => (
                <OrderRow
                  key={o.id}
                  order={o}
                  money={fmt}
                  divider={index < orders.length - 1}
                  onPress={() =>
                    router.push(`/group/${groupId}/company-vendor-order-detail?orderId=${o.id}`)
                  }
                />
              ))
            )}
          </StandardCard>
          <SectionHeader title={s.history} />
          <VendorHistory groupId={groupId} lines={vendorLines} vendorView />
        </>
      ) : (
        <Text tone="muted">{s.notFound}</Text>
      )}
    </CompanyDashboardScreen>
  );
}
