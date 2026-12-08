import { useState } from 'react';

import { vendorLineDisputed } from '@waves/core';
import { Button, Screen, Text, useTheme } from '@waves/ui';

import { DashBody, DashHeader, useMoney } from '@/components/company/dashboard/parts';
import { useCompanyRefresh } from '@/components/company/useCompanyRefresh';
import { VendorLineForm } from '@/components/company/vendors/forms';
import { BankChangedNotice } from '@/components/company/details/DetailsCard';
import { useCompanyCard, useBankNotice } from '@/data/companyDetails';
import { VendorHistory } from '@/components/company/vendors/VendorHistory';
import { StalledSyncBanner } from '@/components/SyncBanner';
import { ListRow, SectionHeader, StandardCard } from '@/components/standard';
import { useCompanyEntries, useCompanySuspended } from '@/data/companyEntries';
import { OrderRow } from '@/components/company/vendors/orderParts';
import { useVendorOrders } from '@/data/companyVendorOrders';
import { useCompanyVendors } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useBottomClearance } from '@/lib/clearance';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

export function VendorHome({ groupId }: { groupId: string }) {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const refresh = useCompanyRefresh();
  const { t } = useStrings();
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
  return (
    <Screen edges={[]}>
      <StatusScrollView
        refreshControl={refresh}
        contentContainerStyle={{ paddingBottom: clearance + theme.spacing.xl }}
      >
        <DashHeader
          groupId={groupId}
          view={company}
          subtitle={vendor?.name ?? s.title}
          showGear={false}
        />
        <DashBody>
          {/* A refused bill or reply says why here, instead of the line silently disappearing. */}
          <StalledSyncBanner groupId={groupId} />
          {vendor ? (
            <>
              <StandardCard style={{ gap: theme.spacing.lg }}>
                <Text variant="title">
                  {fill(
                    balance > 0n
                      ? s.companyOwes
                      : balance < 0n
                        ? s.yourAdvance
                        : disputed
                          ? s.booksSettled
                          : s.allSettled,
                    { amount: fmt(balance < 0n ? -balance : balance) },
                  )}
                </Text>
                {disputed ? <Text tone="muted">{s.disputedNote}</Text> : null}
                {suspended ? null : (
                  <Button fullWidth label={s.addBill} onPress={() => setAdding(true)} />
                )}
              </StandardCard>
              {bankNotice.show ? (
                <BankChangedNotice
                  view={{ show: bankNotice.show, at: companyCard.card?.bankChangedAt }}
                  onNoted={bankNotice.markNoted}
                />
              ) : null}
              <StandardCard>
                <ListRow
                  title={t.companyDetails.title}
                  onPress={() => router.push(`/group/${groupId}/company-details`)}
                  divider
                />
                <ListRow
                  title={t.companyDetails.myDetails}
                  onPress={() =>
                    router.push(`/group/${groupId}/company-details?vendorId=${vendor.id}&mine=1`)
                  }
                />
              </StandardCard>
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
              <VendorHistory
                groupId={groupId}
                lines={view.lines.filter((l) => l.vendorId === vendor.id)}
                vendorView
              />
            </>
          ) : (
            <Text tone="muted">{s.notFound}</Text>
          )}
        </DashBody>
      </StatusScrollView>
      {adding && vendor && !suspended ? (
        <VendorLineForm
          groupId={groupId}
          vendorId={vendor.id}
          currency={view.currency}
          submitted
          onClose={() => setAdding(false)}
        />
      ) : null}
    </Screen>
  );
}
