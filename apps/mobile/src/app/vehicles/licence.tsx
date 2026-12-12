/** The driving licence: it belongs to the person, so it sits above the vehicles. */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import { randomUUID } from 'expo-crypto';

import { DEFAULT_REMIND_DAYS } from '@waves/core';
import { Button, iconSize, Screen, Text, useTheme } from '@waves/ui';

import { PersonalGuard } from '@/components/PersonalGuard';
import { FieldLabel } from '@/components/company/EntryForm';
import { PlainHeader, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { DateAnswer, RecordMissing, TextAnswer } from '@/components/wealth/parts';
import { DocumentsCard } from '@/components/wealth/RentalExtras';
import { keepPhotosOnPhone, PendingPhotos } from '@/components/wealth/PendingPhotos';
import { useSpaceName } from '@/data/personalWealth';
import { usePersonalVehicles, useVehicleWrites } from '@/data/vehicles';
import { useStrings } from '@/i18n';
import { useAuth } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { friendlyError } from '@/lib/errors';
import { router } from '@/lib/navigation';
import { reportHandled } from '@/lib/observability';
import type { PendingPhoto } from '@/lib/pendingPhotos';
import { deleteAllDocs } from '@/lib/propertyDocs';
import { useToast } from '@/lib/toast';
import { regionOf } from '@/lib/wealthPlan';

function LicenceBody() {
  const [collapseRef, collapse] = useCollapsingTitle();
  const theme = useTheme();
  const clearance = useBottomClearance();
  const { t } = useStrings();
  const v = t.vehicles;
  const { profile } = useAuth();
  const { id, space } = useLocalSearchParams<{ id?: string; space?: string }>();
  const subtitle = useSpaceName(space);
  const { vehicles, licences } = usePersonalVehicles(space);
  const writes = useVehicleWrites(space);
  const { confirm } = useDialog();
  const toast = useToast();
  const existing = licences.find((l) => l.id === id);
  const [newId] = useState(() => randomUUID());
  const [holder, setHolder] = useState(existing?.holderName ?? profile?.display_name ?? '');
  const [number, setNumber] = useState(existing?.number ?? '');
  const [cls, setCls] = useState(existing?.licenceClass ?? '');
  const [expiry, setExpiry] = useState<string | null>(existing?.expiry ?? null);
  const [linked, setLinked] = useState<readonly string[]>(existing?.vehicleIds ?? []);
  // A new licence's photos wait here until it is saved; an existing one has its Documents card.
  const [photos, setPhotos] = useState<PendingPhoto[]>([]);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const active = vehicles.filter((x) => x.status === 'active');
  // The saved licence can arrive after the first render: fill the form once when it does.
  const filled = useRef(Boolean(existing));
  useEffect(() => {
    if (!existing || filled.current) return;
    filled.current = true;
    setHolder(existing.holderName);
    setNumber(existing.number ?? '');
    setCls(existing.licenceClass ?? '');
    setExpiry(existing.expiry ?? null);
    setLinked(existing.vehicleIds);
  }, [existing]);

  const save = async (): Promise<void> => {
    if (saving.current || picking) return;
    saving.current = true;
    setBusy(true);
    try {
      await writes.saveLicence({
        id: existing?.id ?? newId,
        holderName: holder.trim(),
        number: number.trim() || null,
        licenceClass: cls.trim() || null,
        expiry,
        remindDaysBefore: existing?.remindDaysBefore ?? DEFAULT_REMIND_DAYS,
        vehicleIds: linked,
        carried: existing?.carried,
      });
    } catch (caught) {
      toast.show(friendlyError(caught, t.couldNotSave, 'licence.save'), 'negative');
      saving.current = false;
      setBusy(false);
      return;
    }
    if (!existing && photos.length > 0) {
      const failed = await keepPhotosOnPhone(newId, photos, v.docLicence, 'licence.add.photos', {
        id: 'licence',
      });
      if (failed > 0) toast.show(v.photosNotSaved, 'warning');
    }
    saving.current = false;
    setBusy(false);
    router.back();
  };

  const remove = async (licenceId: string): Promise<void> => {
    const ok = await confirm({
      title: t.common.delete,
      body: v.deleteLicenceBody,
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await writes.deleteRecord(licenceId);
    } catch (caught) {
      toast.show(friendlyError(caught, t.comments.couldNotDelete, 'licence.delete'), 'negative');
      return;
    }
    // The record is gone, so a failed paper clean-up is reported, not shown.
    await deleteAllDocs(licenceId).catch((caught) => reportHandled(caught, 'licence.delete.docs'));
    router.back();
  };

  return (
    <Screen edges={[]}>
      <PlainHeader title={v.licenceTitle} subtitle={subtitle} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.lg,
          gap: theme.spacing.md,
        }}
      >
        <LargeTitle collapse={collapse} title={v.licenceTitle} subtitle={subtitle} />
        <FieldLabel>{v.holderName}</FieldLabel>
        <TextAnswer
          value={holder}
          onChange={setHolder}
          placeholder={profile?.display_name ?? v.holderName}
          label={v.holderName}
          bordered
        />
        <FieldLabel>{v.licenceNumber}</FieldLabel>
        <TextAnswer
          value={number}
          onChange={setNumber}
          placeholder={v.licenceNumber}
          label={v.licenceNumber}
          bordered
        />
        <FieldLabel>{v.licenceClass}</FieldLabel>
        <TextAnswer
          value={cls}
          onChange={setCls}
          placeholder={v.licenceClass}
          label={v.licenceClass}
          bordered
        />
        <DateAnswer
          label={v.licenceExpiry}
          value={expiry}
          onChange={setExpiry}
          clearLabel={v.notSet}
        />
        {active.length > 0 ? (
          <StandardCard style={{ gap: theme.spacing.sm }}>
            <Text variant="body" style={{ fontWeight: '700' }}>
              {v.vehicles}
            </Text>
            {active.map((x) => {
              const on = linked.includes(x.id);
              return (
                <Pressable
                  key={x.id}
                  accessibilityRole="checkbox"
                  accessibilityLabel={x.name}
                  accessibilityState={{ checked: on }}
                  onPress={() =>
                    setLinked(on ? linked.filter((i) => i !== x.id) : [...linked, x.id])
                  }
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: theme.spacing.md,
                    minHeight: 44,
                  }}
                >
                  <Ionicons
                    name={on ? 'checkbox' : 'square-outline'}
                    size={iconSize.md}
                    color={theme.color.brand}
                  />
                  <Text variant="body" style={{ flex: 1 }}>
                    {x.name}
                  </Text>
                </Pressable>
              );
            })}
          </StandardCard>
        ) : null}
        {existing ? (
          <DocumentsCard
            propertyId={existing.id}
            region={regionOf(profile?.country_code)}
            groupId={space}
            slotNames={{ licence: v.docLicence }}
          />
        ) : (
          <PendingPhotos
            photos={photos}
            onChange={setPhotos}
            disabled={busy}
            onPickingChange={setPicking}
          />
        )}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.md,
          gap: theme.spacing.sm,
        }}
      >
        {existing ? (
          <Button
            fullWidth
            variant="secondary"
            label={t.common.delete}
            onPress={() => void remove(existing.id)}
          />
        ) : null}
        <Button
          fullWidth
          label={t.common.save}
          disabled={!holder.trim() || busy || picking}
          onPress={() => void save()}
        />
      </View>
    </Screen>
  );
}

/** An edit link waits for its record: the form is filled once, so it must not mount empty. */
function LicenceGate() {
  const { id, space } = useLocalSearchParams<{ id?: string; space?: string }>();
  const { licences } = usePersonalVehicles(space);
  const { t } = useStrings();
  if (id && !licences.some((l) => l.id === id))
    return <RecordMissing title={t.vehicles.licenceTitle} />;
  return <LicenceBody />;
}

export default function LicenceScreen() {
  return (
    <PersonalGuard>
      <LicenceGate />
    </PersonalGuard>
  );
}
