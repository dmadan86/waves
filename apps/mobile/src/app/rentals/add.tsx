/**
 * Add a property to rent out: one form, one Save. When "Currently rented" is on, the rent, how
 * often it is paid, a yearly increase and an optional tenant are asked right here and the
 * property is saved with its tenancy in one go (due day = today, no deposit, open-ended: all
 * editable later from the property page).
 */
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import {
  currencySymbol,
  type CurrencyCode,
  type PropertyType,
  type RentFrequency,
} from '@waves/core';
import {
  AmountField,
  Button,
  Callout,
  Card,
  iconSize,
  Row,
  Screen,
  Sheet,
  Text,
  Toggle,
  useTheme,
} from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { CurrencySheet } from '@/components/expense/CurrencySheet';
import { PlainHeader } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { Pick } from '@/components/wealth/parts';
import { todayIso } from '@/data/personal';
import {
  FREE_CAP_ERROR,
  useMyMemberId,
  useOwnPropertyCount,
  useWealthWrites,
  type RentalDraft,
  useSpaceCurrency,
} from '@/data/personalWealth';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { useEntitlement } from '@/lib/useEntitlement';
import { router } from '@/lib/navigation';
import { friendlyError } from '@/lib/errors';
import { writesReady } from '@/lib/rentalScope';
import { atPropertyLimit, quickTenant, rescaleMinor } from '@/lib/wealthPlan';
import { PROPERTY_ICON } from '@/lib/wizardIcons';

/** The picker's five cards; `room` and `other` stay valid stored types but are not offered. */
const SHOWN_TYPES: readonly PropertyType[] = ['house', 'apartment', 'shop', 'commercial', 'land'];
const FREQS: readonly RentFrequency[] = ['monthly', 'quarterly', 'yearly'];
const INCREASES = [3, 5, 7, 10];

function AddBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, locale } = useStrings();
  const w = t.wealth;
  const { space } = useLocalSearchParams<{ space?: string }>();
  const defaultCurrency = useSpaceCurrency(space);
  const [currency, setCurrency] = useState<string>(defaultCurrency);
  const writes = useWealthWrites(space);
  const ownCount = useOwnPropertyCount(space);
  const { isPro } = useEntitlement();
  const [today] = useState(() => todayIso());

  const [type, setType] = useState<PropertyType>('house');
  const [name, setName] = useState('');
  const [rented, setRented] = useState(false);
  const [rent, setRent] = useState(0n);
  const [frequency, setFrequency] = useState<RentFrequency>('monthly');
  const [increase, setIncrease] = useState<number | null>(null);
  const [tenantName, setTenantName] = useState('');
  const [tenantPhone, setTenantPhone] = useState('');
  const [sheet, setSheet] = useState<'currency' | 'increase' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const memberId = useMyMemberId(space);

  const FREQ_LABEL: Record<string, string> = {
    monthly: w.payMonthly,
    quarterly: w.payQuarterly,
    yearly: w.payYearly,
  };
  const loaded = writesReady(space, memberId);

  const save = async (): Promise<void> => {
    setError(null);
    if (atPropertyLimit(ownCount, isPro)) {
      router.push('/paywall');
      return;
    }
    const draft: RentalDraft = {
      type,
      name: name.trim() || w.propertyTypes[type],
      currency: currency as CurrencyCode,
      today,
      tenant: rented
        ? quickTenant({
            name: tenantName,
            phone: tenantPhone,
            rent,
            frequency,
            escalationPct: increase,
            today,
            fallbackName: w.tenantRow,
          })
        : null,
    };
    try {
      await writes.createRental(draft);
      router.back();
    } catch (error) {
      if (error instanceof Error && error.message === FREE_CAP_ERROR) {
        router.push('/paywall');
        return;
      }
      setError(friendlyError(error, t.couldNotSave, 'rentals.add.save'));
    }
  };

  const field = {
    minHeight: 46,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.color.border,
  };
  const input = {
    flex: 1,
    fontSize: 16,
    color: theme.color.text,
    // Height from minHeight, not vertical padding: iOS drew the placeholder below
    // the icon's centre when the height came from padding, though typed text sat
    // right. A minimum, not a fixed height, so large accessibility text sizes still fit.
    minHeight: 44,
    paddingVertical: 0,
  };
  const textField = (
    icon: 'business-outline' | 'person-outline' | 'call-outline',
    value: string,
    onChange: (v: string) => void,
    placeholder: string,
    keyboardType?: 'phone-pad',
  ) => (
    <SelectField
      label={placeholder}
      icon={icon}
      input={
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={theme.color.textFaint}
          accessibilityLabel={placeholder}
          keyboardType={keyboardType}
          style={input}
        />
      }
    />
  );

  return (
    <Screen edges={[]}>
      <PlainHeader title={w.addProperty} collapse={collapse} />
      {/* The keyboard lifts the form and the pinned Save bar, as on Add vehicle, so the
          tenant fields at the foot stay in view while typing. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <ScrollView
          ref={collapseRef}
          scrollEventThrottle={16}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: theme.spacing.lg,
            gap: theme.spacing.md,
          }}
        >
          <LargeTitle collapse={collapse} title={w.addProperty} />
          <FieldLabel>{w.propertyTypeLabel}</FieldLabel>
          <Row accessibilityRole="radiogroup" style={{ gap: theme.spacing.sm }}>
            {SHOWN_TYPES.map((v) => {
              const selected = v === type;
              return (
                <Pressable
                  key={v}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={w.propertyTypes[v]}
                  onPress={() => setType(v)}
                  style={{
                    flex: 1,
                    minHeight: 72,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: theme.spacing.xs,
                    borderRadius: theme.radius.lg,
                    borderWidth: selected ? 2 : 1,
                    borderColor: selected ? theme.color.brand : theme.color.border,
                    backgroundColor: selected ? theme.color.brandSoft : theme.color.surface,
                  }}
                >
                  <Ionicons
                    name={PROPERTY_ICON[v]}
                    size={iconSize.lg}
                    color={selected ? theme.color.brand : theme.color.textMuted}
                  />
                  <Text
                    variant="micro"
                    numberOfLines={1}
                    style={{ fontWeight: selected ? '700' : '500' }}
                  >
                    {w.propertyTypes[v]}
                  </Text>
                  {selected ? (
                    <View
                      style={{
                        position: 'absolute',
                        top: -8,
                        right: -4,
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brand,
                      }}
                    >
                      <Ionicons name="checkmark" size={iconSize.xs} color={theme.color.onBrand} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Row>

          <FieldLabel>{w.propertyNameLabel}</FieldLabel>
          {textField('business-outline', name, setName, w.propNamePlaceholder)}

          <Card style={{ gap: theme.spacing.md }}>
            <Row style={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <Text variant="heading">{w.rentDetails}</Text>
              <Row style={{ alignItems: 'center', gap: theme.spacing.sm }}>
                <Text variant="body">{w.currentlyRented}</Text>
                <Toggle
                  value={rented}
                  onValueChange={setRented}
                  accessibilityLabel={w.currentlyRented}
                />
              </Row>
            </Row>
            {rented ? (
              <>
                <FieldLabel>{w.rentAmountLabel}</FieldLabel>
                <View style={field}>
                  {/* The space's currency; tapping the symbol picks another (a property abroad). */}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${t.captures.currencyPickerTitle}: ${currency}`}
                    onPress={() => setSheet('currency')}
                    style={{
                      minWidth: 32,
                      alignSelf: 'stretch',
                      justifyContent: 'center',
                      borderRightWidth: 1,
                      borderRightColor: theme.color.border,
                      paddingRight: theme.spacing.md,
                    }}
                  >
                    <Text variant="body" style={{ fontWeight: '700' }}>
                      {currencySymbol(currency, locale)}
                    </Text>
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <AmountField
                      currency={currency as CurrencyCode}
                      value={rent}
                      onChange={setRent}
                      size="compact"
                      align="start"
                      showSymbol={false}
                      label={w.enterAmount}
                    />
                  </View>
                </View>
                <Row style={{ alignItems: 'center', gap: theme.spacing.md }}>
                  <Text variant="body">{w.paymentEvery}</Text>
                  <View style={{ flex: 1 }}>
                    <Pick<RentFrequency>
                      value={frequency}
                      options={FREQS.map((f) => ({ value: f, label: FREQ_LABEL[f] }))}
                      onPick={setFrequency}
                    />
                  </View>
                </Row>
                <SelectField
                  label={w.rentIncreaseOpt}
                  icon="trending-up-outline"
                  text={
                    increase === null ? w.noIncrease : fill(w.increasePerYear, { pct: increase })
                  }
                  onPress={() => setSheet('increase')}
                />
              </>
            ) : null}
          </Card>

          {rented ? (
            <>
              <FieldLabel>{w.tenantOptional}</FieldLabel>
              {textField('person-outline', tenantName, setTenantName, w.tenantNameLabel)}
              {textField(
                'call-outline',
                tenantPhone,
                setTenantPhone,
                w.tenantPhoneLabel,
                'phone-pad',
              )}
            </>
          ) : null}
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.md,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            label={loaded ? w.savePropertyBtn : t.common.loading}
            disabled={!loaded || (rented && rent <= 0n)}
            fullWidth
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>

      {sheet === 'currency' ? (
        <CurrencySheet
          value={currency}
          onPick={(code) => {
            setRent(rescaleMinor(rent, currency as CurrencyCode, code as CurrencyCode));
            setCurrency(code);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      <Sheet
        visible={sheet === 'increase'}
        onClose={() => setSheet(null)}
        title={w.rentIncreaseOpt}
        closeLabel={t.common.close}
      >
        {[null, ...INCREASES].map((pct) => {
          const label = pct === null ? w.noIncrease : fill(w.increasePerYear, { pct });
          const selected = pct === increase;
          return (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => {
                setIncrease(pct);
                setSheet(null);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 48,
                gap: theme.spacing.md,
              }}
            >
              <Text variant="body" style={{ flex: 1, fontWeight: selected ? '700' : '400' }}>
                {label}
              </Text>
              {selected ? (
                <Ionicons name="checkmark" size={iconSize.md} color={theme.color.brand} />
              ) : null}
            </Pressable>
          );
        })}
      </Sheet>
    </Screen>
  );
}

export default function AddRentalScreen() {
  return (
    <PersonalGuard>
      <AddBody />
    </PersonalGuard>
  );
}
