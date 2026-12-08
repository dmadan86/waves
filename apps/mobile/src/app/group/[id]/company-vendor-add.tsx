/**
 * Add a vendor. Three ways to fill the form (scan a code, paste a link, look up a Waves ID),
 * then the form itself. Nothing here links the vendor to a Waves account: the lookups only
 * prefill name and phone, which is all a vendor row stores.
 */
import { lazy, Suspense, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { vendorNameTaken } from '@waves/core';
import { Callout, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { SaveButton } from '@/components/company/EntryForm';
import {
  LIST_TILE,
  ListCard,
  ListItem,
  ScenicBody,
  ScenicHeader,
  StandardCard,
} from '@/components/standard';
import { findPerson } from '@/data/api';
import { useCompanyVendors, useSetVendor } from '@/data/companyVendors';
import { useStrings } from '@/i18n';
import { PressableScale } from '@/lib/anim';
import { useBottomClearance } from '@/lib/clearance';
import { channelFor } from '@/lib/linkMember';
import { categoryToKey, VENDOR_CATEGORY_KEYS } from '@/lib/vendorCategories';
import { router } from '@/lib/navigation';
import { cameraAvailable } from '@/lib/qrScan';
import { parseVendorShare } from '@/lib/vendorShare';
import { StatusScrollView } from '@/components/standard/StatusScrollView';

const VendorQrScan = lazy(() => import('@/components/company/vendors/VendorQrScan'));

type Mode = 'scan' | 'link' | 'id';
const MODES: { mode: Mode; icon: keyof typeof Ionicons.glyphMap }[] = [
  { mode: 'scan', icon: 'qr-code-outline' },
  { mode: 'link', icon: 'link-outline' },
  { mode: 'id', icon: 'at-outline' },
];

type Tone = 'brand' | 'positive' | 'warning' | 'negative' | 'textMuted';
/** One row per preset category: the tinted tile is the tone's own soft colour, so it follows dark mode. */
const CATEGORY_ROWS: {
  key: (typeof VENDOR_CATEGORY_KEYS)[number];
  icon: keyof typeof Ionicons.glyphMap;
  tone: Tone;
}[] = [
  { key: 'supplier', icon: 'cube-outline', tone: 'brand' },
  { key: 'contractor', icon: 'construct-outline', tone: 'warning' },
  { key: 'landlord', icon: 'home-outline', tone: 'positive' },
  { key: 'utilities', icon: 'flash-outline', tone: 'brand' },
  { key: 'transport', icon: 'bus-outline', tone: 'negative' },
  { key: 'other', icon: 'ellipsis-horizontal-circle-outline', tone: 'textMuted' },
];

function Field({
  icon,
  label,
  value,
  onChange,
  placeholder,
  maxLength = 120,
  keyboardType,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  /** A small caption over the value: shown once the field has a value (or always on a dropdown). */
  label?: string;
  value: string;
  onChange?: (v: string) => void;
  placeholder: string;
  maxLength?: number;
  keyboardType?: 'phone-pad' | 'email-address';
  onPress?: () => void;
}) {
  const theme = useTheme();
  const muted = theme.color.textMuted;
  const body = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        minHeight: 48,
        paddingHorizontal: theme.spacing.md,
        borderWidth: 1,
        borderColor: theme.color.border,
        borderRadius: theme.radius.md,
      }}
    >
      <Ionicons name={icon} size={20} color={muted} />
      {onPress ? (
        <View style={{ flex: 1, paddingVertical: theme.spacing.xs }}>
          {label ? (
            <Text variant="caption" tone="muted">
              {label}
            </Text>
          ) : null}
          <Text tone={value ? undefined : 'muted'}>{value || placeholder}</Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          {label && value ? (
            <Text variant="caption" tone="muted" style={{ marginTop: theme.spacing.xs }}>
              {label}
            </Text>
          ) : null}
          <TextInput
            accessibilityLabel={placeholder}
            value={value}
            onChangeText={onChange}
            placeholder={placeholder}
            placeholderTextColor={muted}
            maxLength={maxLength}
            keyboardType={keyboardType}
            autoCapitalize={keyboardType ? 'none' : 'words'}
            style={{ color: theme.color.text, fontSize: 16, paddingVertical: 10 }}
          />
        </View>
      )}
      {onPress ? <Ionicons name="chevron-down" size={18} color={theme.color.text} /> : null}
    </View>
  );
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label ?? placeholder}, ${value || placeholder}`}
      onPress={onPress}
    >
      {body}
    </Pressable>
  ) : (
    body
  );
}

export default function AddVendorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const groupId = id ?? '';
  const theme = useTheme();
  // The company bar is drawn over this route: a footer without this foot sits under it.
  const clearance = useBottomClearance();
  const { height } = useWindowDimensions();
  const { t } = useStrings();
  const s = t.companyVendors;
  const save = useSetVendor(groupId);
  // Only an admin writes vendors; a deep link must not hand an employee a form the server refuses.
  const { canManage, vendors } = useCompanyVendors(groupId);
  const [mode, setMode] = useState<Mode>('scan');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [picking, setPicking] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [category, setCategory] = useState('');
  const catLabels = {
    supplier: s.catSupplier,
    contractor: s.catContractor,
    landlord: s.catLandlord,
    utilities: s.catUtilities,
    transport: s.catTransport,
    other: s.catOther,
  };

  const help = { scan: s.helpScan, link: s.helpLink, id: s.helpId }[mode];
  const apply = (found: { name?: string; phone?: string } | null): void => {
    if (!found) return setNote(s.lookupFailed);
    setName(found.name ?? '');
    setPhone(found.phone ?? '');
    setNote(null);
  };
  const run = async (): Promise<void> => {
    if (mode === 'scan') {
      setNote(cameraAvailable() ? null : s.lookupFailed);
      if (cameraAvailable()) setScanning(true);
      return;
    }
    if (mode === 'link') return apply(parseVendorShare(code));
    const channel = channelFor(code);
    if (!channel) return setNote(s.idHint);
    setBusy(true);
    try {
      const person = await findPerson(channel, code.trim());
      apply(
        person
          ? { name: person.display_name, ...(channel === 'phone' && { phone: code.trim() }) }
          : null,
      );
    } catch {
      setNote(s.lookupFailed);
    } finally {
      setBusy(false);
    }
  };
  const valid = canManage && name.trim().length > 0 && !save.isPending;
  const modeLabel = { scan: s.scanQr, link: s.useLink, id: s.findId }[mode];

  return (
    <Screen edges={[]}>
      {/* The keyboard lifts the form and the pinned Save bar, as on Add vehicle, so the vendor
          fields stay in view while typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <StatusScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingBottom: theme.spacing.lg }}
        >
          <ScenicHeader
            title={s.addTitle}
            subtitle={s.addSubtitle}
            titleAlign="start"
            circleBack
            wash
          />
          <ScenicBody>
            <StandardCard>
              <View style={{ gap: theme.spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: theme.radius.md,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: theme.color.brandSoft,
                    }}
                  >
                    <Ionicons name="create-outline" size={20} color={theme.color.brand} />
                  </View>
                  <Text variant="heading" style={{ fontSize: 18 }}>
                    {s.enterManually}
                  </Text>
                </View>
                <Field
                  icon="person-outline"
                  label={`${s.name} *`}
                  value={name}
                  onChange={setName}
                  placeholder={`${s.name} *`}
                />
                {vendorNameTaken(vendors, name) ? (
                  <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
                    {s.nameTaken}
                  </Text>
                ) : null}
                <Field
                  icon="call-outline"
                  value={phone}
                  onChange={setPhone}
                  label={s.phoneOptional}
                  placeholder={s.phoneOptional}
                  maxLength={20}
                  keyboardType="phone-pad"
                />
                <Field
                  icon="pricetag-outline"
                  label={s.categoryOptional}
                  value={category}
                  placeholder={s.selectCategory}
                  onPress={() => setPicking(true)}
                />
              </View>
            </StandardCard>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
              <Text variant="caption" tone="muted" style={{ fontWeight: '700' }}>
                {s.or}
              </Text>
              <View style={{ flex: 1, height: 1, backgroundColor: theme.color.border }} />
            </View>
            <View style={{ gap: theme.spacing.sm }}>
              <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
                {MODES.map((m) => {
                  const on = m.mode === mode;
                  const label = { scan: s.scanQr, link: s.fromLink, id: s.wavesId }[m.mode];
                  return (
                    <PressableScale
                      key={m.mode}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected: on }}
                      onPress={() => {
                        setMode(m.mode);
                        setNote(null);
                      }}
                      style={{
                        flex: 1,
                        alignItems: 'center',
                        gap: theme.spacing.xs,
                        paddingVertical: theme.spacing.md,
                        borderRadius: theme.radius.lg,
                        borderWidth: 1.5,
                        borderColor: on ? theme.color.brand : 'transparent',
                        backgroundColor: on ? theme.color.brandSoft : theme.color.surface,
                      }}
                    >
                      <Ionicons
                        name={m.icon}
                        size={26}
                        color={on ? theme.color.brand : theme.color.textMuted}
                      />
                      <Text style={{ fontWeight: '700' }}>{label}</Text>
                    </PressableScale>
                  );
                })}
              </View>
              <Text variant="caption" tone="muted" align="center">
                {help}
              </Text>
            </View>
            {mode !== 'scan' ? (
              <Field
                icon={mode === 'link' ? 'link-outline' : 'at-outline'}
                value={code}
                onChange={setCode}
                placeholder={mode === 'link' ? s.linkPlaceholder : s.idPlaceholder}
                maxLength={300}
                keyboardType={mode === 'id' ? 'email-address' : undefined}
              />
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={busy || (mode !== 'scan' && !code.trim())}
              onPress={() => void run()}
              style={{
                height: 52,
                flexDirection: 'row',
                gap: theme.spacing.sm,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: theme.radius.md,
                backgroundColor: theme.color.brand,
                opacity: busy || (mode !== 'scan' && !code.trim()) ? 0.45 : 1,
              }}
            >
              {busy ? (
                <ActivityIndicator color={theme.color.onBrand} />
              ) : (
                <Ionicons
                  name={mode === 'scan' ? 'scan-outline' : 'search-outline'}
                  size={22}
                  color={theme.color.onBrand}
                />
              )}
              <Text style={{ color: theme.color.onBrand, fontWeight: '700', fontSize: 17 }}>
                {modeLabel}
              </Text>
            </Pressable>
            {note ? <Callout tone="negative">{note}</Callout> : null}
          </ScenicBody>
        </StatusScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: Math.max(theme.spacing.sm, clearance),
          }}
        >
          {!canManage ? (
            <Text variant="caption" tone="muted" style={{ marginBottom: theme.spacing.xs }}>
              {t.household.adminOnly}
            </Text>
          ) : null}
          <SaveButton
            label={s.saveVendor}
            disabled={!valid}
            onPress={() =>
              save.mutate(
                { name, phone, category: categoryToKey(category, catLabels) },
                {
                  onSuccess: (vendorId) =>
                    router.replace(`/group/${groupId}/company-vendor?vendorId=${vendorId}`),
                },
              )
            }
          />
        </View>
      </KeyboardAvoidingView>
      {scanning ? (
        <Suspense fallback={null}>
          <VendorQrScan
            onClose={() => setScanning(false)}
            onRead={(data) => {
              setScanning(false);
              apply(parseVendorShare(data));
            }}
          />
        </Suspense>
      ) : null}
      {picking ? (
        <Sheet visible onClose={() => setPicking(false)} closeLabel={s.close}>
          <Text variant="title">{s.chooseCategory}</Text>
          <ScrollView style={{ maxHeight: height * 0.55 }}>
            <ListCard>
              {CATEGORY_ROWS.map((c, i) => {
                const label = catLabels[c.key];
                const on = label === category;
                return (
                  <ListItem
                    key={c.key}
                    divider={i > 0}
                    title={label}
                    strong={on}
                    accessibilityState={{ selected: on }}
                    leading={
                      <View
                        style={{
                          width: LIST_TILE,
                          height: LIST_TILE,
                          borderRadius: theme.radius.md,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor:
                            c.tone === 'textMuted'
                              ? theme.color.surfaceMuted
                              : theme.color[`${c.tone}Soft`],
                        }}
                      >
                        <Ionicons name={c.icon} size={22} color={theme.color[c.tone]} />
                      </View>
                    }
                    trailing={
                      on ? (
                        <Ionicons name="checkmark" size={20} color={theme.color.brand} />
                      ) : undefined
                    }
                    onPress={() => {
                      setCategory(on ? '' : label);
                      setPicking(false);
                    }}
                  />
                );
              })}
            </ListCard>
          </ScrollView>
        </Sheet>
      ) : null}
    </Screen>
  );
}
