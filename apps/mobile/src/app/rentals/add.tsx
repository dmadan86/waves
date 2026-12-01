/**
 * Add a property to rent out: one form. When it is rented, "Next" swaps the same
 * screen to `TenantFlow` (the tenant, rent, day, deposit and dates, one question
 * at a time) and the property is saved with its tenant when that finishes.
 */
import { useState, type ReactElement } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';

import { PROPERTY_TYPES, type CurrencyCode, type PropertyType } from '@waves/core';
import { Button, Callout, iconSize, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { PlainHeader } from '@/components/standard';
import { YesNoPills } from '@/components/wealth/FormParts';
import { TextAnswer } from '@/components/wealth/parts';
import { TENANT_STEPS, TenantFlow, type TenantDraft } from '@/components/wealth/TenantFlow';
import { todayIso } from '@/data/personal';
import {
  FREE_CAP_ERROR,
  useMyMemberId,
  useOwnPropertyCount,
  useSpaceName,
  useWealthWrites,
  type RentalDraft,
} from '@/data/personalWealth';
import { useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { CurrencyPickField } from '@/components/personal/CurrencyPickField';
import { useDefaultCurrency } from '@/lib/currency';
import { useEntitlement } from '@/lib/useEntitlement';
import { router } from '@/lib/navigation';
import { friendlyError } from '@/lib/errors';
import { writesReady } from '@/lib/rentalScope';
import { useAuth } from '@/lib/auth';
import { atPropertyLimit, regionOf } from '@/lib/wealthPlan';
import { PROPERTY_ICON } from '@/lib/wizardIcons';

function AddBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const w = t.wealth;
  const defaultCurrency = useDefaultCurrency();
  const [currency, setCurrency] = useState<string>(defaultCurrency);
  const { space } = useLocalSearchParams<{ space?: string }>();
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
  const [sheet, setSheet] = useState<'type' | null>(null);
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

  const row = (label: string, selected: boolean, onPress: () => void, icon?: ReactElement) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        minHeight: 48,
      }}
    >
      {icon}
      <Text variant="body" style={{ flex: 1, fontWeight: selected ? '700' : '400' }}>
        {label}
      </Text>
      {selected ? <Ionicons name="checkmark" size={iconSize.md} color={theme.color.brand} /> : null}
    </Pressable>
  );

  return (
    <Screen edges={[]}>
      <PlainHeader title={w.addProperty} subtitle={subtitle} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <FieldLabel>{w.propertyTypeLabel}</FieldLabel>
        <SelectField
          label={w.propertyTypeLabel}
          icon={PROPERTY_ICON[type]}
          text={w.propertyTypes[type]}
          onPress={() => setSheet('type')}
        />
        <FieldLabel>{w.propertyNameLabel}</FieldLabel>
        <TextAnswer
          value={name}
          onChange={setName}
          placeholder={w.propNamePlaceholder}
          label={w.propertyNameLabel}
          bordered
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

      <Sheet
        visible={sheet === 'type'}
        onClose={() => setSheet(null)}
        title={w.propertyTypeLabel}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ maxHeight: 360 }}>
          {PROPERTY_TYPES.map((v) =>
            row(
              w.propertyTypes[v],
              v === type,
              () => {
                setType(v);
                setSheet(null);
              },
              <Ionicons name={PROPERTY_ICON[v]} size={iconSize.md} color={theme.color.brand} />,
            ),
          )}
        </ScrollView>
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
