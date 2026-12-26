import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Linking, Pressable, Share, View } from 'react-native';

import {
  buildVendorStatement,
  lastVendorPayment,
  pendingVendorBills,
  sortVendorLines,
  vendorOverdue,
  type VendorLine,
} from '@waves/core';
import { Button, Screen, Text, useTheme } from '@waves/ui';

import { RejectBillSheet } from '@/components/company/vendors/RejectBillSheet';
import { StalledSyncBanner } from '@/components/SyncBanner';
import { OrderRow } from '@/components/company/vendors/orderParts';
import { useVendorOrders } from '@/data/companyVendorOrders';
import { todayIso } from '@/data/personal';
import { Pill, useVendorFormat, useMethodLabels } from '@/components/company/vendors/parts';
import { renderStatementHtml, shareHtmlAsPdf } from '@/lib/vendorPdf';
import { categoryLabel } from '@/lib/vendorCategories';
import { reminderUrls } from '@/lib/paymentProof';

import { CompanyEntryPhotos } from '@/components/company/CompanyEntryPhotos';
import { useMoney } from '@/components/company/dashboard/parts';
import { VendorForm, VendorLineForm } from '@/components/company/vendors/forms';
import { BankChangedNotice } from '@/components/company/details/DetailsCard';
import { useVendorCard, useBankNotice } from '@/data/companyDetails';
import { VendorActivity } from '@/components/company/vendors/VendorActivity';
import { VendorMore } from '@/components/company/vendors/VendorHistory';
import { OverflowMenu, type OverflowMenuItem } from '@/components/OverflowMenu';
import { useOverflowAnchor } from '@/lib/useOverflowAnchor';
import {
  ListRow,
  PlainHeader,
  ScenicBody,
  SectionHeader,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { useCompanyEntries, useCompanySuspended } from '@/data/companyEntries';
import {
  createVendorInviteLink,
  useCompanyVendors,
  useRemoveVendor,
  useReviewVendorLine,
} from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { useRemoveMember } from '@/data/hooks';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/errors';
import { router, useGoBack } from '@/lib/navigation';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

function RoundAction({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      hitSlop={2}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
      }}
    >
      <Ionicons name={icon} size={20} color={theme.color.brand} />
    </Pressable>
  );
}

function ActionTile({
  icon,
  label,
  onPress,
  filled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  filled?: boolean;
}) {
  const theme = useTheme();
  const ink = filled ? theme.color.onBrand : theme.color.text;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flex: filled ? 1.4 : 1,
        minHeight: 72,
        gap: theme.spacing.xs,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.lg,
        backgroundColor: filled ? theme.color.brand : theme.color.brandSoft,
      }}
    >
      <Ionicons name={icon} size={22} color={filled ? ink : theme.color.brand} />
      <Text variant="caption" style={{ color: ink, fontWeight: '700' }}>
        {label}
      </Text>
    </Pressable>
  );
}

export function VendorLedger({ groupId, vendorId }: { groupId: string; vendorId: string }) {
  const goBack = useGoBack(`/group/${groupId}`);
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const s = t.companyVendors;
  const catLabels = {
    supplier: s.catSupplier,
    contractor: s.catContractor,
    landlord: s.catLandlord,
    utilities: s.catUtilities,
    transport: s.catTransport,
    other: s.catOther,
  };
  const raw = useCompanyVendors(groupId);
  const suspended = useCompanySuspended(groupId);
  // A suspended company is read-only: nothing to add, confirm or remove.
  const view = { ...raw, canManage: raw.canManage && !suspended };
  const fmt = useMoney(view.currency);
  const f = useVendorFormat(view.currency);
  const methods = useMethodLabels();
  const company = useCompanyEntries(groupId);
  const { confirm, notify } = useDialog();
  const toast = useToast();
  const removeLogin = useRemoveMember(groupId);
  const remove = useRemoveVendor(groupId);
  const review = useReviewVendorLine(groupId);
  const [rejecting, setRejecting] = useState<VendorLine | null>(null);
  const [menu, setMenu] = useState(false);
  const menuAnchor = useOverflowAnchor();
  const [rename, setRename] = useState(false);
  const [form, setForm] = useState<'bill' | null>(null);
  const [tab, setTab] = useState<'tx' | 'orders' | 'bills'>('tx');
  const [pdfError, setPdfError] = useState(false);
  const [inviting, setInviting] = useState(false);
  const vendor = view.vendors.find((v) => v.id === vendorId);
  const detailView = useVendorCard(groupId, vendorId);
  const bankNotice = useBankNotice(detailView);
  const lines = view.lines.filter((l) => l.vendorId === vendorId);
  const pending = sortVendorLines(pendingVendorBills(lines));
  const balance = view.balances.get(vendorId) ?? 0n;
  const orders = useVendorOrders(groupId).filter((o) => o.vendorId === vendorId);
  const overdue = vendorOverdue(lines, todayIso());
  const last = lastVendorPayment(lines);
  const phoneUrls = reminderUrls(vendor?.phone, '');
  const statement = async () => {
    setPdfError(false);
    if (!vendor) return;
    const st = buildVendorStatement(lines);
    const html = renderStatementHtml(
      vendor.name,
      company.name,
      st.rows,
      st.balance,
      {
        ...s,
        kinds: { bill: s.bill, advance: s.advance, payment: s.payment },
      },
      f,
    );
    try {
      if (!(await shareHtmlAsPdf(html, `${s.statementTitle} ${vendor.name}`))) setPdfError(true);
    } catch {
      setPdfError(true);
    }
  };
  const items: OverflowMenuItem[] = vendor
    ? [
        { icon: 'download-outline' as const, label: s.statement, onPress: () => void statement() },
        ...(view.canManage
          ? ([
              ...(!vendor.memberId
                ? [
                    {
                      icon: 'person-add-outline' as const,
                      label: s.invite,
                      onPress: () => {
                        if (inviting) return;
                        setInviting(true);
                        void (async () => {
                          try {
                            await Share.share({ message: await createVendorInviteLink(vendor.id) });
                          } catch (error) {
                            await notify({
                              title: friendlyError(error, s.inviteFailed, 'vendor.invite'),
                              tone: 'danger',
                            });
                          } finally {
                            setInviting(false);
                          }
                        })();
                      },
                    },
                  ]
                : [
                    {
                      icon: 'log-out-outline' as const,
                      label: s.removeLogin,
                      tone: 'danger' as const,
                      onPress: () => {
                        void confirm({
                          title: fill(t.people.removeConfirmTitle, { name: vendor.name }),
                          body: fill(s.removeLoginBody, { name: vendor.name }),
                          confirmLabel: s.removeLogin,
                          tone: 'danger',
                        }).then((yes) => {
                          if (yes && vendor.memberId)
                            removeLogin.mutate(vendor.memberId, {
                              onSuccess: () =>
                                toast.show(fill(t.people.removedToast, { name: vendor.name })),
                              // A manager is refused (only the owner removes a login): say so, not nothing.
                              onError: (error) =>
                                void notify({
                                  title: friendlyError(
                                    /^NOT_ADMIN/.test(error.message)
                                      ? { code: 'ADMIN_ONLY' }
                                      : error,
                                    t.misc.tryAgainMoment,
                                    'vendor.removeLogin',
                                  ),
                                  tone: 'danger',
                                }),
                            });
                        });
                      },
                    },
                  ]),
              {
                icon: 'business-outline',
                label: t.companyDetails.title,
                route: `/group/${groupId}/company-details`,
              },
              { icon: 'pencil-outline', label: s.rename, onPress: () => setRename(true) },
              {
                icon: 'trash-outline',
                label: s.delete,
                tone: 'danger',
                onPress: () => {
                  void confirm({
                    title: s.deleteConfirm,
                    confirmLabel: s.delete,
                    tone: 'danger',
                  }).then((yes) => {
                    if (yes) remove.mutate(vendor.id, { onSuccess: goBack });
                  });
                },
              },
            ] as OverflowMenuItem[])
          : []),
      ]
    : [];
  return (
    <Screen edges={[]}>
      <StatusScrollView contentContainerStyle={{ paddingBottom: clearance + theme.spacing.xl }}>
        <PlainHeader
          title={s.vendorTitle}
          trailing={
            items.length ? (
              <VendorMore
                buttonRef={menuAnchor.ref}
                onPress={() => menuAnchor.open(() => setMenu(true))}
              />
            ) : undefined
          }
        />
        <ScenicBody flush>
          {/* A refused payment or review (OVERPAYMENT after someone else paid, say): the plain
              sentence, retry and let-go. The queued line itself is hidden, so without this the
              payment would just vanish from this screen. */}
          <StalledSyncBanner groupId={groupId} />
          {vendor ? (
            <>
              <StandardCard style={{ gap: theme.spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: theme.radius.lg,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons name="storefront-outline" size={24} color={theme.color.brand} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="heading" style={{ fontWeight: '800' }}>
                      {vendor.name}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {[
                        vendor.categories.map((c) => categoryLabel(c, catLabels)).join(' · '),
                        vendor.phone,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </View>
                  {vendor.phone ? (
                    <>
                      <RoundAction
                        icon="call-outline"
                        label={s.call}
                        onPress={() => void Linking.openURL(`tel:${vendor.phone}`)}
                      />
                      {phoneUrls.length ? (
                        <RoundAction
                          icon="logo-whatsapp"
                          label={s.whatsapp}
                          onPress={() => void Linking.openURL(phoneUrls[1]!)}
                        />
                      ) : null}
                    </>
                  ) : null}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View style={{ flex: 1, gap: theme.spacing.xs }}>
                    {overdue > 0n ? (
                      <Pill
                        icon="alert-circle"
                        tone="bad"
                        label={`${s.statusOverdue} ${fmt(overdue)}`}
                      />
                    ) : balance > 0n ? (
                      <Pill label={s.statusToPay} />
                    ) : balance < 0n ? (
                      <Pill label={s.advance} tone="warn" />
                    ) : (
                      <Pill icon="checkmark-circle" tone="good" label={s.settled} />
                    )}
                    <Text tabular style={{ fontSize: 28, fontWeight: '800' }}>
                      {fmt(balance < 0n ? -balance : balance)}
                    </Text>
                  </View>
                  {last ? (
                    <>
                      <View
                        style={{
                          width: 1,
                          alignSelf: 'stretch',
                          backgroundColor: theme.color.border,
                        }}
                      />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="caption" tone="muted">
                          {s.lastPaymentLabel}
                        </Text>
                        <Text tabular style={{ fontWeight: '700' }}>
                          {fmt(last.amount)}
                        </Text>
                        <Text variant="caption" tone="muted">
                          {`${f.date(last.occurredOn)}${last.method ? ` · ${methods[last.method]}` : ''}`}
                        </Text>
                      </View>
                    </>
                  ) : null}
                </View>
                {pdfError ? (
                  <Text accessibilityRole="alert" variant="caption" tone="negative">
                    {s.pdfFailed}
                  </Text>
                ) : null}
              </StandardCard>
              {view.canManage ? (
                <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                  <ActionTile
                    icon="document-attach-outline"
                    label={s.newOrder}
                    onPress={() =>
                      router.push(`/group/${groupId}/company-vendor-order?vendorId=${vendorId}`)
                    }
                  />
                  <ActionTile
                    icon="receipt-outline"
                    label={s.recordPayment}
                    filled
                    onPress={() =>
                      router.push(`/group/${groupId}/company-vendor-payment?vendorId=${vendorId}`)
                    }
                  />
                  <ActionTile
                    icon="scan-outline"
                    label={s.addBill}
                    onPress={() => setForm('bill')}
                  />
                </View>
              ) : null}
              {bankNotice.show ? (
                <BankChangedNotice
                  view={{ show: bankNotice.show, at: detailView.card?.bankChangedAt }}
                  onNoted={bankNotice.markNoted}
                />
              ) : null}
              <StandardCard>
                <ListRow
                  title={t.companyDetails.vendorDetails}
                  onPress={() =>
                    router.push(`/group/${groupId}/company-details?vendorId=${vendorId}`)
                  }
                />
              </StandardCard>
              {view.canManage && pending.length ? (
                <>
                  <SectionHeader title={s.pendingBills} />
                  <StandardCard>
                    {pending.map((line) => (
                      <ListRow
                        key={line.id}
                        title={s.bill}
                        subtitle={[f.date(line.occurredOn), line.note].filter(Boolean).join(' · ')}
                        subtitleLines={3}
                        amount={fmt(line.amount)}
                        onPress={() =>
                          router.push(`/group/${groupId}/company-vendor-line?entryId=${line.id}`)
                        }
                        footer={
                          <View style={{ gap: theme.spacing.sm }}>
                            <CompanyEntryPhotos
                              kind="vendor"
                              groupId={groupId}
                              entryId={line.id}
                              canAdd={view.canManage}
                              canRemove={() => view.canManage}
                            />
                            <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                              <Button
                                label={s.confirm}
                                variant="brand"
                                disabled={review.isPending}
                                onPress={() =>
                                  review.mutate(
                                    { line, to: 'approved' },
                                    { onSuccess: () => toast.show(s.billConfirmedToast) },
                                  )
                                }
                              />
                              <Button
                                label={s.reject}
                                variant="secondary"
                                disabled={review.isPending}
                                onPress={() => setRejecting(line)}
                              />
                            </View>
                          </View>
                        }
                      />
                    ))}
                  </StandardCard>
                </>
              ) : null}
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                <SegmentedPills
                  options={[
                    { value: 'tx', label: s.activityTab },
                    { value: 'orders', label: `${s.ordersTab} (${orders.length})` },
                    {
                      value: 'bills',
                      label: `${s.billsTab} (${lines.filter((l) => l.kind === 'bill').length})`,
                    },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
              </View>
              {tab === 'orders' ? (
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
                          router.push(
                            `/group/${groupId}/company-vendor-order-detail?orderId=${o.id}`,
                          )
                        }
                      />
                    ))
                  )}
                </StandardCard>
              ) : (
                <VendorActivity
                  groupId={groupId}
                  lines={lines}
                  money={fmt}
                  date={f.date}
                  billsOnly={tab === 'bills'}
                />
              )}
            </>
          ) : (
            <Text tone="muted">{s.notFound}</Text>
          )}
        </ScenicBody>
      </StatusScrollView>
      <RejectBillSheet
        visible={rejecting !== null}
        pending={review.isPending}
        onClose={() => setRejecting(null)}
        onReject={(note) => {
          if (rejecting)
            review.mutate(
              { line: rejecting, to: 'rejected', note },
              {
                onSuccess: () => toast.show(s.billRejectedToast),
                onSettled: () => setRejecting(null),
              },
            );
        }}
      />
      <OverflowMenu
        visible={menu}
        onClose={() => setMenu(false)}
        items={items}
        anchor={menuAnchor.anchor}
      />
      {rename && vendor ? (
        <VendorForm groupId={groupId} vendor={vendor} onClose={() => setRename(false)} />
      ) : null}
      {form && vendor && view.canManage ? (
        <VendorLineForm
          groupId={groupId}
          vendorId={vendor.id}
          currency={view.currency}
          onClose={() => setForm(null)}
        />
      ) : null}
    </Screen>
  );
}
