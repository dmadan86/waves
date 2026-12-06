/**
 * The Transactions screen's one filter sheet: category, payment method, an amount range,
 * reimbursable and has-a-receipt. It narrows the list live and the summary follows.
 */

import { ScrollView, TextInput, View } from 'react-native';

import { Button, Chip, Row, Sheet, Text, Toggle, useTheme } from '@waves/ui';

import { CategoryPicker } from '@/components/Category';
import { useStrings } from '@/i18n';
import { cleanBoundText } from '@/lib/txnLedger';

export interface TxnFilterValue {
  category: string | null;
  method: string | null;
  minMajor: string;
  maxMajor: string;
  reimbursable: boolean;
  hasReceipt: boolean;
}

/** How many of the sheet's narrowings are on: the badge on the filter button. */
export function filterCount(v: TxnFilterValue): number {
  return (
    (v.category ? 1 : 0) +
    (v.method ? 1 : 0) +
    (v.minMajor.trim() || v.maxMajor.trim() ? 1 : 0) +
    (v.reimbursable ? 1 : 0) +
    (v.hasReceipt ? 1 : 0)
  );
}

export function TxnFilterSheet({
  visible,
  onClose,
  value,
  onChange,
  methods,
  methodLabel,
  onClear,
}: {
  visible: boolean;
  onClose: () => void;
  value: TxnFilterValue;
  onChange: (patch: Partial<TxnFilterValue>) => void;
  /** The payment methods the ledger actually uses. */
  methods: readonly string[];
  methodLabel: (id: string) => string;
  onClear: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const f = t.personalTools.filters;
  const field = {
    flex: 1,
    height: 44,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.border,
    paddingHorizontal: theme.spacing.md,
    color: theme.color.text,
    backgroundColor: theme.color.surface,
  } as const;
  const toggleRow = (label: string, on: boolean, set: (next: boolean) => void) => (
    <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
      <Toggle value={on} onValueChange={set} accessibilityLabel={label} />
    </Row>
  );
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      padded={false}
      closeLabel={t.common.close}
      style={{ paddingHorizontal: theme.spacing.xl, paddingTop: theme.spacing.lg }}
    >
      <Text variant="title" style={{ marginBottom: theme.spacing.md }}>
        {f.title}
      </Text>
      <ScrollView
        style={{ maxHeight: 460 }}
        contentContainerStyle={{ gap: theme.spacing.lg, paddingBottom: theme.spacing.md }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="caption" tone="muted">
            {t.personal.filterCategory}
          </Text>
          <CategoryPicker
            wrap
            value={value.category}
            onChange={(key) => onChange({ category: key })}
          />
        </View>
        {methods.length > 0 ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Text variant="caption" tone="muted">
              {f.method}
            </Text>
            <Row style={{ flexWrap: 'wrap', gap: theme.spacing.sm }}>
              {methods.map((id) => (
                <Chip
                  key={id}
                  repeatable
                  label={methodLabel(id)}
                  selected={value.method === id}
                  onPress={() => onChange({ method: value.method === id ? null : id })}
                />
              ))}
            </Row>
          </View>
        ) : null}
        <View style={{ gap: theme.spacing.sm }}>
          <Text variant="caption" tone="muted">
            {f.amount}
          </Text>
          <Row style={{ gap: theme.spacing.sm }}>
            <TextInput
              value={value.minMajor}
              onChangeText={(text) => onChange({ minMajor: cleanBoundText(text) })}
              keyboardType="decimal-pad"
              placeholder={f.min}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={f.min}
              style={field}
            />
            <TextInput
              value={value.maxMajor}
              onChangeText={(text) => onChange({ maxMajor: cleanBoundText(text) })}
              keyboardType="decimal-pad"
              placeholder={f.max}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={f.max}
              style={field}
            />
          </Row>
        </View>
        {toggleRow(f.reimbursable, value.reimbursable, (next) => onChange({ reimbursable: next }))}
        {toggleRow(f.receipt, value.hasReceipt, (next) => onChange({ hasReceipt: next }))}
      </ScrollView>
      <Row style={{ gap: theme.spacing.sm, paddingTop: theme.spacing.sm }}>
        {filterCount(value) > 0 ? (
          <View style={{ flex: 1 }}>
            <Button
              label={t.personal.clearFilters}
              variant="secondary"
              fullWidth
              onPress={onClear}
            />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Button label={t.common.done} fullWidth onPress={onClose} />
        </View>
      </Row>
    </Sheet>
  );
}
