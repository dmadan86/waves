import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { KeyboardAvoidingView, View } from 'react-native';
import { randomUUID } from 'expo-crypto';

import {
  paymentOutcome,
  splitVendorPayment,
  vendorOverdue,
  type CurrencyCode,
  type VendorPayMethod,
} from '@waves/core';
import { AmountField, Screen, Text, useTheme } from '@waves/ui';

import { FieldLabel, SaveButton } from '@/components/company/EntryForm';
import {
  PhotoStrip,
  useLinePhotos,
  validIsoDate,
  VendorDateField,
  VendorField,
} from '@/components/company/vendors/forms';
import { Pill, useVendorFormat } from '@/components/company/vendors/parts';
import {
  PillButton,
  PlainHeader,
  ScenicBody,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { SuspendedGate } from '@/components/company/SuspendedBanner';
import { useAddVendorLine, useCompanyVendors } from '@/data/companyVendors';
import { todayIso } from '@/data/personal';
import { deviceSupportsUpi, fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useToast } from '@/lib/toast';
import { router } from '@/lib/navigation';
import { StatusScrollView } from '@/components/standard/StatusScrollView';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';

/** Record a payment (or an advance) against a vendor. It records; it never sends money. */
export default function CompanyVendorPaymentScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return (
    <SuspendedGate groupId={id}>
      <PaymentForm />
    </SuspendedGate>
  );
}

function PaymentForm() {
  const { id = '', vendorId = '' } = useLocalSearchParams<{ id: string; vendorId?: string }>();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const s = t.companyVendors;
  const view = useCompanyVendors(id);
  const { money } = useVendorFormat(view.currency);
  const toast = useToast();
  const [collapseRef, collapse] = useCollapsingTitle();
  const add = useAddVendorLine(id);
  const vendor = view.vendors.find((v) => v.id === vendorId);
  const lines = view.lines.filter((l) => l.vendorId === vendorId);
  const balance = view.balances.get(vendorId) ?? 0n;
  const overdue = vendorOverdue(lines, todayIso());
  const [amount, setAmount] = useState(0n);
  const [kind, setKind] = useState<'payment' | 'advance'>('payment');
  const [method, setMethod] = useState<VendorPayMethod>(deviceSupportsUpi() ? 'upi' : 'bank');
  const [date, setDate] = useState(todayIso());
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const { photos, setPhotos, uploadPhotos, pickPhoto } = useLinePhotos(id);
  // One id per form, so a double tap or a retry is the same request to the server.
  const entryId = useRef(randomUUID()).current;
  const out = paymentOutcome(balance, amount);
  const valid = amount > 0n && validIsoDate(date) && !!vendor && view.canManage;
  // The server refuses a payment above what is owed, so the part beyond the balance is recorded as an advance.
  const advanceId = useRef(randomUUID()).current;
  const submit = async () => {
    if (!valid || add.isPending || add.isSuccess) return;
    const split = splitVendorPayment(balance, amount, kind);
    const base = { vendorId, occurredOn: date, note };
    try {
      let firstId: string | null = null;
      if (split.payment > 0n)
        firstId = await add.mutateAsync({
          ...base,
          entryId,
          kind: 'payment',
          amountMinor: split.payment,
          method,
          reference,
        });
      if (split.advance > 0n) {
        const id2 = await add.mutateAsync({
          ...base,
          entryId: split.payment > 0n ? advanceId : entryId,
          kind: 'advance',
          amountMinor: split.advance,
          method: null,
          reference: null,
        });
        firstId ??= id2;
      }
      if (photos.length && firstId) void uploadPhotos(firstId, photos);
      // A toast, as everywhere else a save lands: the receipt that opens next is the proof.
      toast.show(s.paymentRecorded);
      // A payment opens its receipt; a pure advance goes back to the vendor.
      if (split.payment > 0n && firstId)
        router.replace(`/group/${id}/company-vendor-receipt?entryId=${firstId}`);
      else router.back();
    } catch {
      // useMutation surfaces the error through add.error; the form stays open to retry.
    }
  };
  return (
    <Screen edges={[]}>
      <PlainHeader title={s.recordPayment} collapse={collapse} />
      {/* The keyboard lifts the form, as on Add vehicle, so the amount stays in view while typing.
          The Save bar floats over the screen and stays outside. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <StatusScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: clearance + 96 }}
        >
          <LargeTitle collapse={collapse} title={s.recordPayment} padded />
          <ScenicBody flush>
            <StandardCard style={{ gap: theme.spacing.md }}>
              <Text style={{ fontWeight: '600' }}>{vendor?.name ?? s.notFound}</Text>
              <Text variant="caption" tone="muted">
                {`${balance < 0n ? s.advanceWithVendor : s.currentOutstanding}: ${money(balance < 0n ? -balance : balance)}`}
              </Text>
              <SegmentedPills
                options={[
                  { value: 'payment', label: s.payment },
                  { value: 'advance', label: s.advance },
                ]}
                value={kind}
                onChange={setKind}
              />
              <FieldLabel>{s.amountLabel}</FieldLabel>
              <AmountField
                currency={view.currency as CurrencyCode}
                value={amount}
                onChange={setAmount}
                size="compact"
              />
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm, flexWrap: 'wrap' }}>
                {balance > 0n ? (
                  <PillButton
                    label={fill(s.quickFull, { amount: money(balance) })}
                    chevron={false}
                    onPress={() => setAmount(balance)}
                  />
                ) : null}
                {overdue > 0n ? (
                  <PillButton
                    label={fill(s.quickOverdue, { amount: money(overdue) })}
                    chevron={false}
                    onPress={() => setAmount(overdue)}
                  />
                ) : null}
              </View>
              {amount > 0n ? (
                <View style={{ gap: 4 }}>
                  <Text style={{ fontWeight: '600' }}>
                    {fill(s.stillToPay, { amount: money(out.remaining > 0n ? out.remaining : 0n) })}
                  </Text>
                  {out.advance > 0n ? (
                    <Pill
                      label={fill(s.keptAsAdvance, { amount: money(out.advance) })}
                      tone="warn"
                    />
                  ) : null}
                </View>
              ) : null}
            </StandardCard>
            <StandardCard style={{ gap: theme.spacing.md }}>
              {kind === 'payment' ? (
                <>
                  <FieldLabel>{s.paidBy}</FieldLabel>
                  <SegmentedPills
                    options={[
                      ...(deviceSupportsUpi() || method === 'upi'
                        ? [{ value: 'upi' as const, label: s.mUpi }]
                        : []),
                      { value: 'bank', label: s.mBank },
                      { value: 'cash', label: s.mCash },
                      { value: 'other', label: s.mOther },
                    ]}
                    value={method}
                    onChange={setMethod}
                  />
                </>
              ) : null}
              <VendorDateField label={s.date} value={date} onChange={setDate} />
              {kind === 'payment' ? (
                <VendorField
                  label={s.reference}
                  value={reference}
                  onChange={setReference}
                  maxLength={64}
                />
              ) : null}
              <VendorField label={s.note} value={note} onChange={setNote} maxLength={500} />
              <FieldLabel>{s.proofPhoto}</FieldLabel>
              <PhotoStrip photos={photos} setPhotos={setPhotos} pickPhoto={pickPhoto} />
            </StandardCard>
            <Text variant="caption" tone="muted" align="center">
              {s.recordsNote}
            </Text>
          </ScenicBody>
        </StatusScrollView>
      </KeyboardAvoidingView>
      <View
        style={{
          position: 'absolute',
          start: 0,
          end: 0,
          bottom: 0,
          padding: theme.spacing.lg,
          paddingBottom: Math.max(theme.spacing.lg, clearance),
          // Solid, so the form scrolls behind the button and not through it.
          backgroundColor: theme.color.bg,
        }}
      >
        <SaveButton
          label={s.recordPayment}
          disabled={!valid || add.isPending || add.isSuccess}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}
