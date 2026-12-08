import { useState, type Ref } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { receiptLabel, sortVendorLines, vendorLineByBusiness, type VendorLine } from '@waves/core';
import { Text, useTheme } from '@waves/ui';

import { CompanyEntryPhotos } from '@/components/company/CompanyEntryPhotos';
import { useMoney } from '@/components/company/dashboard/parts';
import { Pill, useMethodLabels } from '@/components/company/vendors/parts';
import { VendorLineActions } from '@/components/company/vendors/VendorLineActions';
import { OverflowMenu } from '@/components/OverflowMenu';
import { useRowAnchors } from '@/lib/useOverflowAnchor';
import { ListRow, StandardCard } from '@/components/standard';
import { useCompanyVendors, useVoidVendorLine } from '@/data/companyVendors';
import { fill, useStrings } from '@/i18n';
import { useDialog } from '@/lib/dialog';
import { router } from '@/lib/navigation';
import { showDate } from '@/lib/expenseDay';

export function VendorMore({
  onPress,
  buttonRef,
}: {
  onPress: () => void;
  /** To measure the button for a menu that drops from it. */
  buttonRef?: Ref<View>;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Pressable
      ref={buttonRef}
      collapsable={false}
      accessibilityRole="button"
      accessibilityLabel={t.companyVendors.more}
      onPress={onPress}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name="ellipsis-vertical" size={20} color={theme.color.text} />
    </Pressable>
  );
}

export function VendorHistory({
  groupId,
  lines,
  vendorView = false,
}: {
  groupId: string;
  lines: readonly VendorLine[];
  vendorView?: boolean;
}) {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const s = t.companyVendors;
  const view = useCompanyVendors(groupId);
  const fmt = useMoney(view.currency);
  const methods = useMethodLabels();
  const { confirm } = useDialog();
  const remove = useVoidVendorLine(groupId);
  const [selected, setSelected] = useState<VendorLine | null>(null);
  const anchors = useRowAnchors<string>();
  const withdraw = vendorView && selected?.status === 'pending';
  return (
    <>
      <StandardCard>
        {lines.length === 0 ? (
          <Text tone="muted">{s.historyEmpty}</Text>
        ) : (
          sortVendorLines(lines).map((line, index) => {
            const ownPendingBill =
              vendorView &&
              line.kind === 'bill' &&
              line.status === 'pending' &&
              line.createdBy === view.myMemberId;
            const canRemove =
              line.createdBy === view.myMemberId &&
              (vendorView
                ? line.kind === 'bill' && line.status === 'pending'
                : view.canManage && line.status !== 'pending');
            const status =
              line.pending || line.status === 'pending'
                ? s.pending
                : line.status === 'rejected'
                  ? s.rejected
                  : line.kind !== 'bill'
                    ? line.disputedAt
                      ? s.notReceived
                      : line.receivedAt
                        ? s.received
                        : s.recorded
                    : vendorView
                      ? s.confirmed
                      : null;
            return (
              <ListRow
                key={line.id}
                title={
                  line.kind === 'payment' && line.receiptNo
                    ? `${s.payment} ${receiptLabel(line.receiptNo)}`
                    : s[line.kind]
                }
                onPress={
                  line.kind === 'payment'
                    ? () =>
                        router.push(`/group/${groupId}/company-vendor-receipt?entryId=${line.id}`)
                    : () => router.push(`/group/${groupId}/company-vendor-line?entryId=${line.id}`)
                }
                amount={`${line.kind === 'bill' ? '+' : '−'}${fmt(line.amount)}`}
                subtitle={[
                  showDate(line.occurredOn, locale),
                  line.method ? methods[line.method] : null,
                  line.dueOn ? fill(s.dueOn, { date: showDate(line.dueOn, locale) }) : null,
                  line.invoiceNo ? `${s.invoiceNo} ${line.invoiceNo}` : null,
                  line.note,
                  line.disputedAt && line.disputeNote
                    ? `${s.vendorSays}: ${line.disputeNote}`
                    : null,
                  line.replyNote ? `${s.yourReply}: ${line.replyNote}` : null,
                  line.status === 'rejected' ? line.reviewNote : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                subtitleLines={3}
                divider={index < lines.length - 1}
                trailing={
                  canRemove ? (
                    <VendorMore
                      buttonRef={anchors.ref(line.id)}
                      onPress={() => anchors.open(line.id, () => setSelected(line))}
                    />
                  ) : undefined
                }
                footer={
                  <View style={{ gap: theme.spacing.sm, alignItems: 'flex-start' }}>
                    <View style={{ alignSelf: 'stretch' }}>
                      <CompanyEntryPhotos
                        kind="vendor"
                        groupId={groupId}
                        entryId={line.id}
                        canAdd={
                          ((view.canManage &&
                            vendorLineByBusiness(
                              line,
                              view.vendors.find((v) => v.id === line.vendorId),
                            )) ||
                            ownPendingBill) &&
                          line.status !== 'rejected'
                        }
                        canRemove={(uploaderId) =>
                          view.canManage || (ownPendingBill && uploaderId === view.myMemberId)
                        }
                      />
                    </View>
                    {status ? (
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
                    ) : null}
                    {vendorView ? <VendorLineActions groupId={groupId} line={line} /> : null}
                  </View>
                }
              />
            );
          })
        )}
      </StandardCard>
      <OverflowMenu
        visible={!!selected}
        onClose={() => setSelected(null)}
        anchor={anchors.anchor}
        items={[
          {
            icon: 'trash-outline',
            label: withdraw ? s.withdraw : s.removeEntry,
            tone: 'danger',
            onPress: () => {
              if (!selected) return;
              const entryId = selected.id;
              void confirm({
                title: withdraw ? s.withdrawConfirm : s.removeConfirm,
                confirmLabel: withdraw ? s.withdraw : s.removeEntry,
                tone: 'danger',
              }).then((yes) => {
                if (yes) remove.mutate({ entryId });
              });
            },
          },
        ]}
      />
    </>
  );
}
