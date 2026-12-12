import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { canReviewVendorBill, vendorLineByBusiness } from '@waves/core';
import { Button, Screen, Text, useTheme } from '@waves/ui';

import { CompanyEntryPhotos } from '@/components/company/CompanyEntryPhotos';
import { RejectBillSheet } from '@/components/company/vendors/RejectBillSheet';
import { Pill, useMethodLabels, useVendorFormat } from '@/components/company/vendors/parts';
import { VendorLineActions } from '@/components/company/vendors/VendorLineActions';
import { PlainHeader, ScenicBody, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { useCompanyProjects, useCompanySuspended } from '@/data/companyEntries';
import { useCompanyVendors, useReviewVendorLine, useVoidVendorLine } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { useToast } from '@/lib/toast';
import { useGoBack } from '@/lib/navigation';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

/** One vendor bill or advance: its facts, photos, and the actions this viewer may take. */
export default function CompanyVendorLineScreen() {
  const { id = '', entryId = '' } = useLocalSearchParams<{ id: string; entryId?: string }>();
  const goBack = useGoBack(`/group/${id}`);
  const theme = useTheme();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const s = t.companyVendors;
  const raw = useCompanyVendors(id);
  const suspended = useCompanySuspended(id);
  const canManage = raw.canManage && !suspended;
  const f = useVendorFormat(raw.currency);
  const methods = useMethodLabels();
  const { confirm } = useDialog();
  const toast = useToast();
  const [rejecting, setRejecting] = useState(false);
  const review = useReviewVendorLine(id);
  const remove = useVoidVendorLine(id);
  const projects = useCompanyProjects(id);
  const line = raw.lines.find((l) => l.id === entryId);
  const vendor = line ? raw.vendors.find((v) => v.id === line.vendorId) : undefined;
  if (!line || !vendor)
    return (
      <Screen edges={[]}>
        <PlainHeader title={s.bill} />
        <ScenicBody flush>
          <Text tone="muted">{s.notFound}</Text>
        </ScenicBody>
      </Screen>
    );
  // Both null while the viewer's member row is still loading: that is not the vendor's own login.
  const vendorView = vendor.memberId !== null && vendor.memberId === raw.myMemberId;
  const pending = line.status === 'pending';
  const ownPendingBill =
    vendorView && line.kind === 'bill' && pending && line.createdBy === raw.myMemberId;
  const canRemove =
    !suspended &&
    line.createdBy === raw.myMemberId &&
    (vendorView ? line.kind === 'bill' && pending : raw.canManage && !pending);
  const status =
    line.pending || pending
      ? s.pending
      : line.status === 'rejected'
        ? s.rejected
        : line.kind === 'bill'
          ? s.confirmed
          : line.disputedAt
            ? s.notReceived
            : line.receivedAt
              ? s.received
              : s.recorded;
  const rows = [
    [
      s.date,
      [f.date(line.occurredOn), line.dueOn ? fill(s.dueOn, { date: f.date(line.dueOn) }) : null]
        .filter(Boolean)
        .join(' · '),
    ],
    [s.method, line.method ? methods[line.method] : null],
    [s.reference, line.reference],
    [s.invoiceNo, line.invoiceNo],
    [s.site, projects.find((p) => p.id === line.projectId)?.name],
    [s.noteShown, line.note],
    [s.rejected, line.status === 'rejected' ? line.reviewNote : null],
    [s.reply, line.replyNote],
    [s.vendorSays, line.disputedAt ? line.disputeNote : null],
  ].filter((r): r is [string, string] => !!r[1]);
  const withdraw = vendorView && pending;
  return (
    <Screen edges={[]}>
      <PlainHeader title={s[line.kind]} collapse={collapse} />
      <StatusScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{ paddingBottom: theme.spacing.xxl }}
      >
        <LargeTitle collapse={collapse} title={s[line.kind]} padded />
        <ScenicBody flush>
          <StandardCard style={{ gap: theme.spacing.md }}>
            <Text variant="caption" tone="muted">
              {vendor.name}
            </Text>
            <Text tabular style={{ fontSize: 28, fontWeight: '800' }}>
              {`${line.kind === 'bill' ? '+' : '−'}${f.money(line.amount)}`}
            </Text>
            <Pill
              label={status}
              tone={
                line.status === 'rejected' || line.disputedAt
                  ? 'bad'
                  : line.receivedAt
                    ? 'good'
                    : undefined
              }
            />
            {rows.map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                <Text tone="muted" style={{ width: '38%' }}>
                  {k}
                </Text>
                <Text style={{ flex: 1 }}>{v}</Text>
              </View>
            ))}
          </StandardCard>
          <StandardCard>
            <CompanyEntryPhotos
              kind="vendor"
              groupId={id}
              entryId={line.id}
              canAdd={
                // The business adds photos to its own lines; the vendor's bill is theirs to document.
                ((canManage && vendorLineByBusiness(line, vendor)) ||
                  (ownPendingBill && !suspended)) &&
                line.status !== 'rejected'
              }
              canRemove={(uploaderId) =>
                canManage || (ownPendingBill && !suspended && uploaderId === raw.myMemberId)
              }
            />
          </StandardCard>
          {canManage && canReviewVendorBill(line, 'approved') ? (
            <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
              {canReviewVendorBill(line, 'rejected') ? (
                <Button
                  style={{ flex: 1 }}
                  label={s.reject}
                  disabled={review.isPending}
                  onPress={() => setRejecting(true)}
                />
              ) : null}
              <Button
                style={{ flex: 1 }}
                label={s.confirm}
                variant="brand"
                disabled={review.isPending}
                onPress={() =>
                  review.mutate(
                    { line, to: 'approved' },
                    {
                      onSuccess: () => {
                        toast.show(s.billConfirmedToast);
                        goBack();
                      },
                    },
                  )
                }
              />
            </View>
          ) : null}
          {vendorView && !suspended ? <VendorLineActions groupId={id} line={line} /> : null}
          <RejectBillSheet
            visible={rejecting}
            pending={review.isPending}
            onClose={() => setRejecting(false)}
            onReject={(note) =>
              review.mutate(
                { line, to: 'rejected', note },
                {
                  onSuccess: () => {
                    toast.show(s.billRejectedToast);
                    goBack();
                  },
                  onSettled: () => setRejecting(false),
                },
              )
            }
          />
          {canRemove ? (
            <Button
              fullWidth
              label={withdraw ? s.withdraw : s.removeEntry}
              disabled={remove.isPending}
              onPress={() =>
                void confirm({
                  title: withdraw ? s.withdrawConfirm : s.removeConfirm,
                  confirmLabel: withdraw ? s.withdraw : s.removeEntry,
                  tone: 'danger',
                }).then((yes) => {
                  if (yes && !remove.isPending)
                    remove.mutate({ entryId: line.id }, { onSuccess: () => goBack() });
                })
              }
            />
          ) : null}
        </ScenicBody>
      </StatusScrollView>
    </Screen>
  );
}
