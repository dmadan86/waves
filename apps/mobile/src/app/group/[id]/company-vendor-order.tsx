import { useRef, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { KeyboardAvoidingView, Pressable, TextInput, View } from 'react-native';

import {
  orderLineTotal,
  orderTotal,
  qtyThousandths,
  VENDOR_ORDER_UNITS,
  type CurrencyCode,
  type VendorOrderUnit,
} from '@waves/core';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AmountField, ChipRow, iconSize, Screen, Text, useTheme } from '@waves/ui';

import { SuspendedGate } from '@/components/company/SuspendedBanner';
import { FieldLabel, SaveButton } from '@/components/company/EntryForm';
import { useOrderLabels } from '@/components/company/vendors/orderParts';
import { validIsoDate, VendorDateField, VendorField } from '@/components/company/vendors/forms';
import { useVendorFormat } from '@/components/company/vendors/parts';
import {
  PillButton,
  PlainHeader,
  ScenicBody,
  SegmentedPills,
  StandardCard,
} from '@/components/standard';
import { useCompanyVendors } from '@/data/companyVendors';
import { useSetVendorOrder, useVendorOrders } from '@/data/companyVendorOrders';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { router } from '@/lib/navigation';
import { StatusScrollView } from '@/components/standard/StatusScrollView';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';

interface Row {
  key: string;
  name: string;
  qty: string;
  unit: VendorOrderUnit;
  price: bigint;
}
const blank = (): Row => ({ key: randomUUID(), name: '', qty: '1', unit: 'pieces', price: 0n });

/** New material order (or edit one that is still sent). */
export default function CompanyVendorOrderScreen() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  return (
    <SuspendedGate groupId={id}>
      <OrderForm />
    </SuspendedGate>
  );
}

function OrderForm() {
  const {
    id = '',
    vendorId: vendorParam,
    orderId,
  } = useLocalSearchParams<{
    id: string;
    vendorId?: string;
    orderId?: string;
  }>();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const s = t.companyVendors;
  const view = useCompanyVendors(id);
  const orders = useVendorOrders(id);
  const existing = orderId ? orders.find((o) => o.id === orderId) : undefined;
  const { money } = useVendorFormat(view.currency);
  const labels = useOrderLabels();
  const { notify } = useDialog();
  const save = useSetVendorOrder(id);
  const [vendorId, setVendorId] = useState(existing?.vendorId ?? vendorParam ?? '');
  const [rows, setRows] = useState<Row[]>(
    existing
      ? existing.items.map((i) => ({
          key: randomUUID(),
          name: i.name,
          qty: i.qty.includes('.') ? i.qty.replace(/\.?0+$/, '') : i.qty,
          unit: i.unit,
          price: i.unitPrice,
        }))
      : [blank()],
  );
  const [expectedOn, setExpectedOn] = useState(existing?.expectedOn ?? '');
  const [note, setNote] = useState(existing?.note ?? '');
  const [query, setQuery] = useState('');
  // One id per form: a double tap or a retry is the same request to the server.
  const newId = useRef(randomUUID()).current;
  const patch = (key: string, p: Partial<Row>) =>
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...p } : x)));
  const items = rows.map((r) => ({ name: r.name, qty: r.qty, unit: r.unit, unitPrice: r.price }));
  const valid =
    !!vendorId &&
    rows.length > 0 &&
    rows.every((r) => r.name.trim() && qtyThousandths(r.qty) !== null) &&
    (!expectedOn || validIsoDate(expectedOn)) &&
    view.canManage;
  const submit = () => {
    if (!valid || save.isPending || save.isSuccess) return;
    save.mutate(
      { orderId: existing?.id ?? newId, vendorId, expectedOn, note, items },
      {
        onSuccess: (oid) => {
          void notify({ title: s.orderSent });
          router.replace(`/group/${id}/company-vendor-order-detail?orderId=${oid}`);
        },
      },
    );
  };
  return (
    <Screen edges={[]}>
      <PlainHeader title={existing ? s.editOrder : s.orderTitle} collapse={collapse} />
      {/* The keyboard lifts the form, as on Add vehicle, so the order fields stay in view while
          typing. The Save bar floats over the screen and stays outside. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <StatusScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: clearance + 96 }}
        >
          <LargeTitle collapse={collapse} title={existing ? s.editOrder : s.orderTitle} padded />
          <ScenicBody flush>
            <StandardCard style={{ gap: theme.spacing.md }}>
              <FieldLabel>{s.vendorLabel}</FieldLabel>
              {existing ? (
                <Text style={{ fontWeight: '600' }}>
                  {view.vendors.find((v) => v.id === vendorId)?.name}
                </Text>
              ) : (
                <>
                  {view.vendors.length > 6 ? (
                    <TextInput
                      accessibilityLabel={s.search}
                      placeholder={s.search}
                      placeholderTextColor={theme.color.textMuted}
                      value={query}
                      onChangeText={setQuery}
                      style={{
                        color: theme.color.text,
                        fontSize: 16,
                        paddingVertical: theme.spacing.sm,
                        borderBottomWidth: 1,
                        borderBottomColor: theme.color.border,
                      }}
                    />
                  ) : null}
                  <ChipRow
                    variant="brand"
                    wrap
                    value={vendorId}
                    onChange={setVendorId}
                    options={view.vendors
                      .filter(
                        (v) =>
                          v.id === vendorId ||
                          v.name.toLowerCase().includes(query.trim().toLowerCase()),
                      )
                      .map((v) => ({ value: v.id, label: v.name }))}
                  />
                  {view.vendors.length === 0 && view.canManage ? (
                    <View style={{ flexDirection: 'row' }}>
                      <PillButton
                        label={s.addVendor}
                        icon="add"
                        chevron={false}
                        onPress={() => router.push(`/group/${id}/company-vendor-add`)}
                      />
                    </View>
                  ) : null}
                </>
              )}
            </StandardCard>
            {rows.map((r) => (
              <StandardCard key={r.key} style={{ gap: theme.spacing.md }}>
                <VendorField
                  label={s.itemName}
                  value={r.name}
                  onChange={(name) => patch(r.key, { name })}
                  maxLength={120}
                />
                <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
                  <View style={{ width: 96, gap: theme.spacing.sm }}>
                    <FieldLabel>{s.itemQty}</FieldLabel>
                    <TextInput
                      accessibilityLabel={s.itemQty}
                      value={r.qty}
                      onChangeText={(qty) => patch(r.key, { qty: qty.replace(',', '.') })}
                      keyboardType="decimal-pad"
                      maxLength={13}
                      style={{
                        color: theme.color.text,
                        fontSize: 16,
                        paddingVertical: theme.spacing.sm,
                        borderBottomWidth: 1,
                        borderBottomColor:
                          qtyThousandths(r.qty) === null
                            ? theme.color.negative
                            : theme.color.border,
                      }}
                    />
                  </View>
                  <View style={{ flex: 1, gap: theme.spacing.sm }}>
                    <FieldLabel>{s.itemPrice}</FieldLabel>
                    <AmountField
                      currency={view.currency as CurrencyCode}
                      value={r.price}
                      onChange={(price) => patch(r.key, { price })}
                      size="compact"
                    />
                  </View>
                </View>
                <FieldLabel>{s.itemUnit}</FieldLabel>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm }}>
                  <SegmentedPills
                    options={VENDOR_ORDER_UNITS.map((u) => ({ value: u, label: labels.unit[u]! }))}
                    value={r.unit}
                    onChange={(unit) => patch(r.key, { unit })}
                  />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text tabular tone="muted">
                    {`${r.qty || '0'} × ${money(r.price)} =`}
                  </Text>
                  <Text tabular style={{ fontWeight: '700' }}>
                    {money(orderLineTotal(r.qty, r.price))}
                  </Text>
                </View>
                {rows.length > 1 ? (
                  <Pressable
                    hitSlop={2}
                    accessibilityRole="button"
                    accessibilityLabel={s.removeItem}
                    onPress={() => setRows((x) => x.filter((y) => y.key !== r.key))}
                    style={{
                      width: 40,
                      height: 40,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={iconSize.md}
                      color={theme.color.negative}
                    />
                  </Pressable>
                ) : null}
              </StandardCard>
            ))}
            {rows.length < 50 ? (
              <View style={{ flexDirection: 'row' }}>
                <PillButton
                  label={s.addItem}
                  icon="add"
                  chevron={false}
                  onPress={() => setRows((r) => [...r, blank()])}
                />
              </View>
            ) : null}
            <StandardCard style={{ gap: theme.spacing.md }}>
              <VendorDateField
                label={s.expectedDelivery}
                value={expectedOn}
                onChange={setExpectedOn}
                optional
              />
              <VendorField label={s.note} value={note} onChange={setNote} maxLength={500} />
            </StandardCard>
            <StandardCard style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text>{fill(s.orderTotalItems, { n: String(rows.length) })}</Text>
                <Text tabular style={{ fontWeight: '800' }}>
                  {money(orderTotal(items))}
                </Text>
              </View>
              <Text variant="caption" tone="muted">
                {s.orderNotBill}
              </Text>
            </StandardCard>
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
          label={existing ? s.save : s.sendOrder}
          disabled={!valid || save.isPending || save.isSuccess}
          onPress={submit}
        />
      </View>
    </Screen>
  );
}
