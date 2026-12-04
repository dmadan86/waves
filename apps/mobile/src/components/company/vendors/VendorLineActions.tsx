import { useState } from 'react';
import { View } from 'react-native';

import { canRemindVendorBill, type VendorLine } from '@waves/core';
import { Button, useTheme } from '@waves/ui';

import { VendorLineForm, VendorNoteSheet } from '@/components/company/vendors/forms';
import {
  useCompanyVendors,
  useMarkVendorPaymentReceived,
  useRemindVendorBill,
} from '@/data/companyVendors';
import { useStrings } from '@/i18n';

/**
 * What the vendor's own login may still do with one line: fix a pending bill, answer a rejected one,
 * nudge about an unpaid confirmed one, and say whether a recorded payment arrived. The server holds
 * the same rules; this only hides what would be a no-op.
 */
export function VendorLineActions({ groupId, line }: { groupId: string; line: VendorLine }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.companyVendors;
  const view = useCompanyVendors(groupId);
  const received = useMarkVendorPaymentReceived(groupId);
  const remind = useRemindVendorBill(groupId);
  const [sheet, setSheet] = useState<'edit' | 'dispute' | 'reply' | null>(null);
  const mine = line.createdBy === view.myMemberId;
  const buttons: { key: string; label: string; onPress: () => void; disabled?: boolean }[] = [];

  if (line.kind === 'bill' && mine && line.status === 'pending')
    buttons.push({ key: 'edit', label: s.editBill, onPress: () => setSheet('edit') });
  if (line.kind === 'bill' && mine && line.status === 'rejected' && !line.replyNote)
    buttons.push({ key: 'reply', label: s.reply, onPress: () => setSheet('reply') });
  if (line.kind === 'bill' && line.status === 'approved' && !line.deleted) {
    const open = canRemindVendorBill(line, view.lines);
    // Only an unpaid bill is worth a button; one just nudged shows as done instead of vanishing.
    if (open || line.lastRemindedAt)
      buttons.push({
        key: 'remind',
        label: open ? s.remind : s.reminded,
        disabled: !open || remind.isPending,
        onPress: () => remind.mutate(line.id),
      });
  }
  if (line.kind !== 'bill' && line.status === 'approved' && !line.receivedAt) {
    buttons.push({
      key: 'received',
      label: s.markReceived,
      disabled: received.isPending,
      onPress: () => received.mutate({ entryId: line.id, received: true }),
    });
    if (!line.disputedAt)
      buttons.push({ key: 'dispute', label: s.notReceived, onPress: () => setSheet('dispute') });
  }
  if (buttons.length === 0) return null;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
        {buttons.map((b) => (
          <Button key={b.key} label={b.label} disabled={b.disabled} onPress={b.onPress} />
        ))}
      </View>
      {sheet === 'edit' ? (
        <VendorLineForm
          groupId={groupId}
          vendorId={line.vendorId}
          currency={view.currency}
          line={line}
          onClose={() => setSheet(null)}
        />
      ) : sheet ? (
        <VendorNoteSheet
          groupId={groupId}
          entryId={line.id}
          mode={sheet}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </>
  );
}
