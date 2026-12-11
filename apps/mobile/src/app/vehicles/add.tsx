/** Add a vehicle: one form, saved together. */
import { useRef, useState } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { KeyboardAvoidingView, Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';

import {
  DEFAULT_REMIND_DAYS,
  FUEL_TYPES,
  VEHICLE_TYPES,
  type CurrencyCode,
  type FuelType,
  type VehicleRenewal,
  type VehicleType,
} from '@waves/core';
import { AmountField, Button, Callout, iconSize, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel, SelectField } from '@/components/company/EntryForm';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { PlainHeader } from '@/components/standard';
import { DateAnswer, TextAnswer } from '@/components/wealth/parts';
import { keepPhotosOnPhone, PendingPhotos } from '@/components/wealth/PendingPhotos';
import { useMyMemberId, useSpaceName, useSpaceCurrency } from '@/data/personalWealth';
import { FREE_VEHICLE_CAP_ERROR, useVehicleWrites } from '@/data/vehicles';
import { fill, useStrings } from '@/i18n';
import { useBottomClearance } from '@/lib/clearance';
import { CurrencyPickField } from '@/components/personal/CurrencyPickField';
import { useAuth } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import type { PendingPhoto } from '@/lib/pendingPhotos';
import { useToast } from '@/lib/toast';
import { distanceUnit, secondRenewal } from '@/lib/vehiclePlan';
import { kindName } from '@/lib/vehicleText';
import { regionOf } from '@/lib/wealthPlan';
import { router } from '@/lib/navigation';
import { writesReady } from '@/lib/rentalScope';
import { VEHICLE_ICON } from '@/lib/wizardIcons';

function AddBody() {
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const v = t.vehicles;
  const { profile } = useAuth();
  const region = regionOf(profile?.country_code);
  const second = secondRenewal(region);
  // India's fitness certificate (FC). Elsewhere the second date already asks for the inspection.
  const askFitness = region === 'IN' && second !== 'inspection';
  const unit = distanceUnit(region);
  const { space } = useLocalSearchParams<{ space?: string }>();
  const defaultCurrency = useSpaceCurrency(space);
  const [currency, setCurrency] = useState<string>(defaultCurrency);
  const writes = useVehicleWrites(space);
  const subtitle = useSpaceName(space);
  const memberId = useMyMemberId(space);

  const [type, setType] = useState<VehicleType>('car');
  const [name, setName] = useState('');
  const [reg, setReg] = useState('');
  const [makeModel, setMakeModel] = useState('');
  const [year, setYear] = useState('');
  const [fuel, setFuel] = useState<FuelType>('petrol');
  const [insurance, setInsurance] = useState<string | null>(null);
  const [insuranceAmount, setInsuranceAmount] = useState(0n);
  const [emission, setEmission] = useState<string | null>(null);
  const [fitness, setFitness] = useState<string | null>(null);
  const [service, setService] = useState<string | null>(null);
  const [odometer, setOdometer] = useState('');
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [picking, setPicking] = useState(false);
  const toast = useToast();
  const [sheet, setSheet] = useState<'type' | 'fuel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // One save at a time: a second tap while the first is writing would add the vehicle twice.
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const loaded = writesReady(space, memberId);
  const [collapseRef, collapse] = useCollapsingTitle();

  const save = async (): Promise<void> => {
    if (saving.current || picking) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    const renew = (
      kind: VehicleRenewal['kind'],
      dueDate: string | null,
      amount: bigint = 0n,
    ): VehicleRenewal[] =>
      dueDate
        ? [
            {
              id: randomUUID(),
              kind,
              label: null,
              dueDate,
              remindDaysBefore: DEFAULT_REMIND_DAYS,
              policyNumber: null,
              provider: null,
              // Stored only with a date: the amount belongs to the renewal it was typed under.
              amount:
                amount > 0n && amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : null,
            },
          ]
        : [];
    const y = Number(year);
    const km = Number(odometer);
    try {
      const id = await writes.createVehicle({
        type,
        name: name.trim() || v.types[type],
        registration: reg.trim().toUpperCase() || null,
        makeModel: makeModel.trim() || null,
        year: Number.isInteger(y) && y >= 1900 && y <= 2200 ? y : null,
        fuel,
        currency,
        odometer: odometer && Number.isSafeInteger(km) ? km : null,
        renewals: [
          ...renew('insurance', insurance, insuranceAmount),
          ...renew(second, emission),
          ...(askFitness ? renew('inspection', fitness) : []),
          ...renew('service', service),
        ],
      });
      // Photos go to this phone only, after the vehicle exists; a lost photo never undoes the save.
      if (photos.length > 0) {
        const failed = await keepPhotosOnPhone(id, photos, v.photoName, 'vehicles.add.photos');
        if (failed > 0) toast.show(v.photosNotSaved, 'warning');
      }
      router.back();
    } catch (e) {
      if (e instanceof Error && e.message === FREE_VEHICLE_CAP_ERROR) {
        router.push('/paywall');
        return;
      }
      setError(friendlyError(e, t.couldNotSave, 'vehicles.add.save'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const pick = <T extends string>(
    list: readonly T[],
    value: T,
    label: (x: T) => string,
    set: (x: T) => void,
    icon?: (x: T) => keyof typeof Ionicons.glyphMap,
  ) =>
    list.map((x) => (
      <Pressable
        key={x}
        accessibilityRole="button"
        accessibilityLabel={label(x)}
        accessibilityState={{ selected: x === value }}
        onPress={() => {
          set(x);
          setSheet(null);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md, minHeight: 48 }}
      >
        {icon ? <Ionicons name={icon(x)} size={iconSize.md} color={theme.color.brand} /> : null}
        <Text variant="body" style={{ flex: 1, fontWeight: x === value ? '700' : '400' }}>
          {label(x)}
        </Text>
        {x === value ? (
          <Ionicons name="checkmark" size={iconSize.md} color={theme.color.brand} />
        ) : null}
      </Pressable>
    ));

  return (
    <Screen edges={[]}>
      <PlainHeader title={v.addVehicle} subtitle={subtitle} collapse={collapse} />
      {/* The keyboard lifts the pinned Save bar; dragging the form dismisses it (also on Android: edge-to-edge). */}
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
          <LargeTitle collapse={collapse} title={v.addVehicle} subtitle={subtitle} />
          <FieldLabel>{v.typeLabel}</FieldLabel>
          <SelectField
            label={v.typeLabel}
            icon={VEHICLE_ICON[type]}
            text={v.types[type]}
            onPress={() => setSheet('type')}
          />
          <FieldLabel>{v.nameLabel}</FieldLabel>
          <TextAnswer
            value={name}
            onChange={setName}
            placeholder={v.namePlaceholder}
            label={v.nameLabel}
            bordered
          />
          <CurrencyPickField value={currency} onPick={setCurrency} />
          <FieldLabel>{v.registrationLabel}</FieldLabel>
          <TextAnswer
            value={reg}
            onChange={setReg}
            placeholder={v.registrationLabel}
            label={v.registrationLabel}
            bordered
          />
          <FieldLabel>{v.makeModelLabel}</FieldLabel>
          <TextAnswer
            value={makeModel}
            onChange={setMakeModel}
            placeholder={v.makeModelLabel}
            label={v.makeModelLabel}
            bordered
          />
          <FieldLabel>{v.yearLabel}</FieldLabel>
          <TextAnswer
            value={year}
            onChange={(x) => setYear(x.replace(/\D/g, '').slice(0, 4))}
            placeholder={v.yearLabel}
            label={v.yearLabel}
            keyboardType="numeric"
            bordered
          />
          <FieldLabel>{v.fuelLabel}</FieldLabel>
          <SelectField
            label={v.fuelLabel}
            icon="flame-outline"
            text={v.fuels[fuel]}
            onPress={() => setSheet('fuel')}
          />
          <DateAnswer
            label={v.insuranceExpiry}
            value={insurance}
            onChange={setInsurance}
            clearLabel={v.notSet}
          />
          {/* The amount is the premium of that policy, so it is asked once there is a policy date. */}
          {insurance ? (
            <>
              <FieldLabel>{v.insuranceAmount}</FieldLabel>
              <AmountField
                currency={currency as CurrencyCode}
                value={insuranceAmount}
                onChange={setInsuranceAmount}
                label={v.insuranceAmount}
                size="compact"
                align="start"
                framed
              />
            </>
          ) : null}
          <DateAnswer
            label={kindName(v, second, region)}
            value={emission}
            onChange={setEmission}
            clearLabel={v.notSet}
          />
          {askFitness ? (
            <DateAnswer
              label={kindName(v, 'inspection', region)}
              value={fitness}
              onChange={setFitness}
              clearLabel={v.notSet}
            />
          ) : null}
          <DateAnswer
            label={v.nextService}
            value={service}
            onChange={setService}
            clearLabel={v.notSet}
          />
          <FieldLabel>{fill(v.odometer, { unit })}</FieldLabel>
          <TextAnswer
            value={odometer}
            onChange={(x) => setOdometer(x.replace(/\D/g, '').slice(0, 9))}
            placeholder={fill(v.odometer, { unit })}
            label={fill(v.odometer, { unit })}
            keyboardType="numeric"
            bordered
          />
          <PendingPhotos
            photos={photos}
            onChange={setPhotos}
            disabled={busy}
            onPickingChange={setPicking}
          />
        </ScrollView>
        <View
          style={{
            paddingHorizontal: theme.spacing.lg,
            paddingBottom: clearance + theme.spacing.md,
            gap: theme.spacing.sm,
          }}
        >
          {error ? <Callout tone="negative">{error}</Callout> : null}
          <Button
            label={loaded ? v.saveVehicle : t.common.loading}
            disabled={!loaded || busy || picking}
            fullWidth
            onPress={() => void save()}
          />
        </View>
      </KeyboardAvoidingView>
      <Sheet
        visible={sheet === 'type'}
        onClose={() => setSheet(null)}
        title={v.typeLabel}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ maxHeight: 360 }}>
          {pick(
            VEHICLE_TYPES,
            type,
            (x) => v.types[x],
            setType,
            (x) => VEHICLE_ICON[x],
          )}
        </ScrollView>
      </Sheet>
      <Sheet
        visible={sheet === 'fuel'}
        onClose={() => setSheet(null)}
        title={v.fuelLabel}
        closeLabel={t.common.close}
      >
        <ScrollView style={{ maxHeight: 360 }}>
          {pick(FUEL_TYPES, fuel, (x) => v.fuels[x], setFuel)}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

export default function AddVehicleScreen() {
  return (
    <PersonalGuard>
      <AddBody />
    </PersonalGuard>
  );
}
