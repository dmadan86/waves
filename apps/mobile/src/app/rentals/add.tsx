/**
 * Add a property to rent out: one form. When it is rented, "Next" swaps the same
 * screen to `TenantFlow` (the tenant, rent, day, deposit and dates, one question
 * at a time) and the property is saved with its tenant when that finishes.
 */
import { useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { PROPERTY_TYPES, type CurrencyCode, type PropertyType } from '@waves/core';
import { Button, Callout, iconSize, Row, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { PlainHeader } from '@/components/standard';
import { YesNoPills } from '@/components/wealth/FormParts';
import { TENANT_STEPS, TenantFlow, type TenantDraft } from '@/components/wealth/TenantFlow';
import { todayIso } from '@/data/personal';
import {
  FREE_CAP_ERROR,
  useMyMemberId,
  useOwnPropertyCount,
  useSpaceName,
  useWealthWrites,
  type RentalDraft,
  useSpaceCurrency,
} from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { CurrencyPickField } from '@/components/personal/CurrencyPickField';
import { useEntitlement } from '@/lib/useEntitlement';
import { router } from '@/lib/navigation';
import { friendlyError } from '@/lib/errors';
import { writesReady } from '@/lib/rentalScope';
import { useAuth } from '@/lib/auth';
import { atPropertyLimit, regionOf } from '@/lib/wealthPlan';
import { PROPERTY_ICON } from '@/lib/wizardIcons';

/** The mockup's six cards; `other` stays a valid stored type but is not offered. */
const SHOWN_TYPES = PROPERTY_TYPES.filter((v) => v !== 'other');

function AddBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const w = t.wealth;
  const { space } = useLocalSearchParams<{ space?: string }>();
  const defaultCurrency = useSpaceCurrency(space);
  const [currency, setCurrency] = useState<string>(defaultCurrency);
  const writes = useWealthWrites(space);
  const ownCount = useOwnPropertyCount(space);
  const subtitle = useSpaceName(space);
  const { isPro } = useEntitlement();
  const [today] = useState(() => todayIso());

  const [type, setType] = useState<PropertyType>('house');
  const [name, setName] = useState('');
  const [rented, setRented] = useState<'yes' | 'no'>('no');
  const [stage, setStage] = useState<'form' | 'tenant'>('form');
  const [tenant, setTenant] = useState<TenantDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const memberId = useMyMemberId(space);
  const { profile } = useAuth();

  const isRented = rented === 'yes';
  const loaded = writesReady(space, memberId);
  const ready = loaded;

  const save = async (tn: TenantDraft | null): Promise<void> => {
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
      tenant: tn,
    };
    try {
      await writes.createRental(draft);
      router.back();
    } catch (error) {
      if (error instanceof Error && error.message === FREE_CAP_ERROR) {
        router.push('/paywall');
        return;
      }
      // The write never reached the phone: back to the form, tenant kept, and say so.
      setStage('form');
      setError(friendlyError(error, t.couldNotSave, 'rentals.add.save'));
    }
  };

  if (stage === 'tenant') {
    return (
      <TenantFlow
        currency={currency as CurrencyCode}
        region={regionOf(profile?.country_code)}
        today={today}
        offset={0}
        total={TENANT_STEPS}
        onSkip={() => void save(null)}
        onDone={(done) => {
          setTenant(done);
          void save(done);
        }}
      />
    );
  }

  return (
    <Screen edges={[]}>
      <PlainHeader
        title={w.addProperty}
        subtitle={subtitle}
        subtitleIcon={
          <Ionicons name="people-outline" size={iconSize.sm} color={theme.color.textMuted} />
        }
      />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <FieldLabel>{w.propertyTypeLabel}</FieldLabel>
        {[SHOWN_TYPES.slice(0, 3), SHOWN_TYPES.slice(3)].map((line) => (
          <Row key={line[0]} style={{ gap: theme.spacing.sm }}>
            {line.map((v) => {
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
                  <Text variant="body" style={{ fontWeight: selected ? '700' : '500' }}>
                    {w.propertyTypes[v]}
                  </Text>
                  {selected ? (
                    <View
                      style={{
                        position: 'absolute',
                        top: -8,
                        right: -6,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: theme.color.brand,
                      }}
                    >
                      <Ionicons name="checkmark" size={iconSize.sm} color={theme.color.onBrand} />
                    </View>
                  ) : null}
                </Pressable>
              );
            })}
          </Row>
        ))}
        <FieldLabel>{w.propertyNameLabel}</FieldLabel>
        <SelectField
          label={w.propertyNameLabel}
          icon="home-outline"
          input={
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={w.propNamePlaceholder}
              placeholderTextColor={theme.color.textFaint}
              accessibilityLabel={w.propertyNameLabel}
              style={{ flex: 1, fontSize: 16, color: theme.color.text, paddingVertical: 12 }}
            />
          }
        />
        <CurrencyPickField value={currency} onPick={setCurrency} />
        <FieldLabel>{w.currentlyRentedQ}</FieldLabel>
        <YesNoPills
          value={rented}
          onChange={setRented}
          options={[
            { value: 'yes', label: w.yes },
            { value: 'no', label: w.no },
          ]}
        />
      </ScrollView>
      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.md,
        }}
      >
        {error ? <Callout tone="negative">{error}</Callout> : null}
        <Button
          label={
            !loaded
              ? t.common.loading
              : isRented && !tenant
                ? t.personalSetup.cont
                : w.savePropertyBtn
          }
          disabled={!ready}
          fullWidth
          onPress={() =>
            isRented && !tenant ? setStage('tenant') : void save(isRented ? tenant : null)
          }
        />
      </View>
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
