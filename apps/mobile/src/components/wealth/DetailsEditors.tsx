/** Edit sheets for the rental Details card: contacts, occupants, maintenance, custom details, multi-line text. */

import { useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { TextInput } from 'react-native';

import {
  CONTACTS_MAX,
  CUSTOM_FIELDS_MAX,
  CUSTOM_KEY_MAX,
  CUSTOM_VALUE_MAX,
  MAINTENANCE_FREQUENCIES,
  normaliseContacts,
  normaliseCustomFields,
  OCCUPANTS_MAX,
  type CurrencyCode,
  type MaintenanceFrequency,
} from '@waves/core';
import { AmountField, Button, iconSize, Sheet, Text, useTheme } from '@waves/ui';

import { PersonalNoteField } from '@/components/PersonalNoteField';
import { useStrings } from '@/i18n';

type Contact = { label: string; phone: string };
type Custom = { key: string; value: string };
type Icon = keyof typeof Ionicons.glyphMap;

/** The one details-editor sheet: icon tile + title + one-line subtitle, the body, then a compact Save / Cancel. */
function EditorSheet({
  icon,
  title,
  subtitle,
  onSave,
  onClose,
  children,
}: {
  icon: Icon;
  title: string;
  subtitle: string;
  onSave: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <Sheet visible onClose={onClose} closeLabel={t.common.close}>
      <View style={{ gap: theme.spacing.lg }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: theme.radius.md,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.brandSoft,
            }}
          >
            <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="title" accessibilityRole="header" style={{ fontWeight: '700' }}>
              {title}
            </Text>
            <Text variant="caption" tone="muted">
              {subtitle}
            </Text>
          </View>
        </View>
        {children}
        <View style={{ flexDirection: 'row', gap: theme.spacing.md }}>
          <Button label={t.common.save} onPress={onSave} style={{ flex: 1 }} />
          <Button
            label={t.common.cancel}
            variant="ghost"
            onPress={onClose}
            style={{ flex: 1, borderWidth: 1, borderColor: theme.color.border }}
          />
        </View>
      </View>
    </Sheet>
  );
}

/** A rounded, filled field with a leading icon and a clear button once a single-line field holds text. */
function Box({
  value,
  onChange,
  label,
  icon,
  maxLength,
  multiline,
  phone,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  icon: Icon;
  maxLength?: number;
  multiline?: boolean;
  phone?: boolean;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: multiline ? 'flex-start' : 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.color.surfaceMuted,
        // iOS squeezed an empty single-line box until its placeholder spilled over the next one.
        flexShrink: 0,
        minHeight: multiline ? 64 : 48,
      }}
    >
      <Ionicons
        name={icon}
        size={iconSize.md}
        color={theme.color.textMuted}
        style={multiline ? { marginTop: 12 } : undefined}
      />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={label}
        placeholderTextColor={theme.color.textFaint}
        accessibilityLabel={label}
        maxLength={maxLength}
        multiline={multiline}
        keyboardType={phone ? 'phone-pad' : 'default'}
        style={{
          flex: 1,
          fontSize: 16,
          color: theme.color.text,
          paddingVertical: 10,
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
      {value !== '' && !multiline ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t.wealth.clearField} ${label}`}
          hitSlop={12}
          onPress={() => onChange('')}
        >
          <Ionicons name="close-circle-outline" size={iconSize.md} color={theme.color.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** The soft brand-tinted "+ Add another ..." pill, left-aligned. */
function AddPill({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Button
      label={label}
      variant="secondary"
      size="sm"
      icon={<Ionicons name="add" size={iconSize.md} color={theme.color.brand} />}
      onPress={onPress}
    />
  );
}

/** Multi-line text (address, notes) that grows, ~4 lines to start; notes also get the mic. */
export function MultilineSheet({
  title,
  initial,
  dictate,
  onSave,
  onClose,
}: {
  title: string;
  initial: string;
  dictate?: boolean;
  onSave: (v: string) => void;
  onClose: () => void;
}) {
  const { t } = useStrings();
  const [v, setV] = useState(initial);
  return (
    <EditorSheet
      icon={dictate ? 'document-text-outline' : 'location-outline'}
      title={title}
      subtitle={dictate ? t.wealth.notesSub : t.wealth.addressSub}
      onSave={() => onSave(v.trim())}
      onClose={onClose}
    >
      {dictate ? (
        <PersonalNoteField
          value={v}
          onChange={setV}
          placeholder={title}
          accessibilityLabel={title}
          minHeight={96}
        />
      ) : (
        <Box value={v} onChange={setV} label={title} icon="location-outline" multiline />
      )}
    </EditorSheet>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={10} onPress={onPress}>
      <Ionicons name="close-circle-outline" size={iconSize.md} color={theme.color.textMuted} />
    </Pressable>
  );
}

export function ContactsSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: readonly Contact[];
  onSave: (list: Contact[]) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const [list, setList] = useState<Contact[]>(
    initial.length ? [...initial] : [{ label: '', phone: '' }],
  );
  const set = (i: number, patch: Partial<Contact>): void =>
    setList((l) => l.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <EditorSheet
      icon="call-outline"
      title={w.contactsTitle}
      subtitle={w.contactsSub}
      onSave={() => onSave(normaliseContacts(list))}
      onClose={onClose}
    >
      <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: theme.spacing.md }}>
          {list.map((c, i) => (
            <View
              key={i}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
            >
              <View style={{ flex: 1, gap: theme.spacing.sm }}>
                <Box
                  value={c.label}
                  onChange={(v) => set(i, { label: v })}
                  label={w.contactName}
                  icon="person-outline"
                  maxLength={60}
                />
                <Box
                  value={c.phone}
                  onChange={(v) => set(i, { phone: v })}
                  label={w.contactPhone}
                  icon="call-outline"
                  maxLength={30}
                  phone
                />
              </View>
              {i > 0 || list.length > 1 ? (
                <RemoveButton
                  label={w.removeContact}
                  onPress={() => setList((l) => l.filter((_, j) => j !== i))}
                />
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
      {list.length < CONTACTS_MAX ? (
        <AddPill
          label={w.addContact}
          onPress={() => setList((l) => [...l, { label: '', phone: '' }])}
        />
      ) : null}
    </EditorSheet>
  );
}

export function OccupantsSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: number | null;
  onSave: (n: number) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const [n, setN] = useState(initial ?? 0);
  const step = (label: string, icon: 'remove' | 'add', next: number, off: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => setN(next)}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.brandSoft,
        opacity: off ? 0.4 : 1,
      }}
    >
      <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
    </Pressable>
  );
  return (
    <EditorSheet
      icon="people-outline"
      title={w.occupantsLabel}
      subtitle={w.occupantsSub}
      onSave={() => onSave(n)}
      onClose={onClose}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.spacing.xl,
        }}
      >
        {step(w.occupantsFewer, 'remove', n - 1, n <= 0)}
        <Text
          variant="title"
          accessibilityLabel={`${w.occupantsLabel} ${n}`}
          style={{ minWidth: 48, textAlign: 'center' }}
        >
          {String(n)}
        </Text>
        {step(w.occupantsMore, 'add', n + 1, n >= OCCUPANTS_MAX)}
      </View>
    </EditorSheet>
  );
}

export function MaintenanceSheet({
  currency,
  amount,
  frequency,
  onSave,
  onClose,
}: {
  currency: CurrencyCode;
  amount: bigint;
  frequency: MaintenanceFrequency;
  onSave: (amount: bigint | null, frequency: MaintenanceFrequency) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const [a, setA] = useState(amount);
  const [f, setF] = useState(frequency);
  return (
    <EditorSheet
      icon="construct-outline"
      title={w.maintenanceLabel}
      subtitle={w.maintenanceSub}
      onSave={() => onSave(a > 0n ? a : null, f)}
      onClose={onClose}
    >
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="subheading" style={{ fontWeight: '700' }}>
          {w.amountLabel}
        </Text>
        <AmountField
          currency={currency}
          value={a}
          onChange={setA}
          label={w.maintenanceAmount}
          framed
          align="start"
        />
      </View>
      <View style={{ gap: theme.spacing.sm }}>
        <Text variant="subheading" style={{ fontWeight: '700' }}>
          {w.frequencyLabel}
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {MAINTENANCE_FREQUENCIES.map((x) => {
            const on = f === x;
            return (
              <Pressable
                key={x}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={w.frequencies[x]}
                onPress={() => setF(x)}
                style={{
                  flex: 1,
                  minHeight: 76,
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: theme.spacing.xs,
                  padding: theme.spacing.sm,
                  borderRadius: theme.radius.lg,
                  backgroundColor: on ? theme.color.brand : theme.color.surfaceMuted,
                }}
              >
                {on ? (
                  <View
                    style={{
                      position: 'absolute',
                      top: 6,
                      end: 6,
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.onBrand,
                    }}
                  >
                    <Ionicons name="checkmark" size={iconSize.xs} color={theme.color.brand} />
                  </View>
                ) : null}
                <Ionicons
                  name="calendar-outline"
                  size={iconSize.lg}
                  color={on ? theme.color.onBrand : theme.color.textMuted}
                />
                <Text
                  variant="caption"
                  style={{
                    fontWeight: '600',
                    textAlign: 'center',
                    color: on ? theme.color.onBrand : theme.color.text,
                  }}
                >
                  {w.frequencies[x]}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </EditorSheet>
  );
}

export function CustomFieldsSheet({
  initial,
  onSave,
  onClose,
}: {
  initial: readonly Custom[];
  onSave: (list: Custom[]) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const w = t.wealth;
  const [list, setList] = useState<Custom[]>(
    initial.length ? [...initial] : [{ key: '', value: '' }],
  );
  const set = (i: number, patch: Partial<Custom>): void =>
    setList((l) => l.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <EditorSheet
      icon="list-outline"
      title={w.customTitle}
      subtitle={w.customSub}
      onSave={() => onSave(normaliseCustomFields(list))}
      onClose={onClose}
    >
      <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
        <View style={{ gap: theme.spacing.md }}>
          {list.map((c, i) => (
            <View
              key={i}
              style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}
            >
              <View style={{ flex: 1, gap: theme.spacing.sm }}>
                <Box
                  value={c.key}
                  onChange={(v) => set(i, { key: v })}
                  label={w.customKey}
                  icon="pricetag-outline"
                  maxLength={CUSTOM_KEY_MAX}
                />
                <Box
                  value={c.value}
                  onChange={(v) => set(i, { value: v })}
                  label={w.customValue}
                  icon="create-outline"
                  maxLength={CUSTOM_VALUE_MAX}
                  multiline
                />
              </View>
              <RemoveButton
                label={w.removeCustom}
                onPress={() => setList((l) => l.filter((_, j) => j !== i))}
              />
            </View>
          ))}
        </View>
      </ScrollView>
      {list.length < CUSTOM_FIELDS_MAX ? (
        <AddPill
          label={w.addCustom}
          onPress={() => setList((l) => [...l, { key: '', value: '' }])}
        />
      ) : null}
    </EditorSheet>
  );
}
