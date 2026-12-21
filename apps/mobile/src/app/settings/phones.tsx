/** Your phones: the phones that can read your shared rentals. Remove one you no longer use. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { lazy, Suspense, useEffect, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';

import { Button, iconSize, Screen, Sheet, Text, useTheme } from '@waves/ui';

import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { ListCard, ListItem, PlainHeader, RowTile } from '@/components/standard';
import { HistoryGrantSheet } from '@/components/HistoryGrantSheet';
import {
  ensureDeviceId,
  getActiveE2eeProfileId,
  getActiveMailbox,
  getTrustGroupIds,
} from '@/e2ee/runtime';
import { useFlagEnabled } from '@/lib/flags';
import { fill, useStrings } from '@/i18n';
import { backend } from '@/lib/backend';
import { useBottomClearance } from '@/lib/clearance';
import { useDialog } from '@/lib/dialog';
import { useViewerId } from '@/lib/auth';
import { friendlyError } from '@/lib/errors';
import { formatDateTime } from '@/lib/dates/format';
import {
  approveDevice,
  formatSafetyNumber,
  getTrustState,
  markVerified,
  type TrustState,
} from '@/e2ee/trust';

const QrScan = lazy(() => import('@/components/company/vendors/VendorQrScan'));

interface Phone {
  id: string;
  last_seen_at: string;
}

export default function PhonesScreen() {
  const theme = useTheme();
  const { t, locale } = useStrings();
  const clearance = useBottomClearance();
  const { confirm } = useDialog();
  const queryClient = useQueryClient();
  useEffect(() => {
    const unsubscribe = getActiveMailbox().onDirectoryChange(() => {
      void queryClient.invalidateQueries({ queryKey: ['e2ee-trust'] });
    });
    return () => {
      unsubscribe();
    };
  }, [queryClient]);
  const [approveTarget, setApproveTarget] = useState<{ groupId: string; deviceId: string } | null>(
    null,
  );
  const moneyOn = useFlagEnabled('shared_e2ee_money');
  const [grantTarget, setGrantTarget] = useState<{ groupId: string; profileId: string } | null>(
    null,
  );
  const [scanning, setScanning] = useState(false);
  const [typed, setTyped] = useState('');
  const approveWith = async (proof: string) => {
    if (!approveTarget) return;
    setTrustError(null);
    try {
      await approveDevice(approveTarget.groupId, approveTarget.deviceId, proof);
      // Family money in the E2EE store: ask what a NEW member may see of past bills (not own phones).
      if (moneyOn) {
        const who = (await getActiveMailbox().groupDevices(approveTarget.groupId)).find(
          (d) => d.deviceId === approveTarget.deviceId,
        )?.profileId;
        if (who && who !== getActiveE2eeProfileId())
          setGrantTarget({ groupId: approveTarget.groupId, profileId: who });
      }
      setApproveTarget(null);
      setTyped('');
      await queryClient.invalidateQueries({ queryKey: ['e2ee-trust'] });
    } catch (caught) {
      setTrustError(friendlyError(caught, t.e2eeTrust.approveFailed, 'phones.approve'));
    }
  };
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [trustError, setTrustError] = useState<string | null>(null);
  const [safetyTarget, setSafetyTarget] = useState<{
    groupId: string;
    deviceId: string;
    number: string;
    fingerprint: string;
  } | null>(null);
  const viewerId = useViewerId();
  const [collapseRef, collapse] = useCollapsingTitle();
  const phones = useQuery({
    queryKey: ['e2ee-phones'],
    enabled: viewerId !== null,
    queryFn: async () => {
      const { data, error } = await backend
        .from('e2ee_devices')
        .select('id, last_seen_at')
        .order('last_seen_at', { ascending: false });
      if (error) throw error;
      return { rows: (data ?? []) as Phone[], mine: await ensureDeviceId().catch(() => '') };
    },
  });
  const trustGroups = getTrustGroupIds();
  const trust = useQuery({
    queryKey: ['e2ee-trust', trustGroups],
    enabled: viewerId !== null && trustGroups.length > 0,
    queryFn: async () =>
      Promise.all(
        trustGroups.map(async (groupId) => ({ groupId, state: await getTrustState(groupId) })),
      ),
  });
  const remove = async (id: string): Promise<void> => {
    const ok = await confirm({
      title: t.wealth.removePhone,
      body: t.wealth.removePhoneConfirm,
      confirmLabel: t.wealth.removePhone,
      tone: 'danger',
    });
    if (!ok) return;
    setRemoveError(null);
    try {
      const { error } = await backend.rpc('waves_remove_device', { p_device_id: id });
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['e2ee-phones'] });
    } catch (caught) {
      setRemoveError(friendlyError(caught, t.wealth.removePhoneFailed, 'phones.remove'));
    }
  };
  return (
    <Screen edges={[]}>
      <PlainHeader
        title={t.wealth.yourPhones}
        subtitle={t.wealth.yourPhonesSub}
        collapse={collapse}
      />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance + theme.spacing.xl,
          gap: theme.spacing.sm,
        }}
      >
        <LargeTitle
          collapse={collapse}
          title={t.wealth.yourPhones}
          subtitle={t.wealth.yourPhonesSub}
        />
        {phones.error ? (
          <Text tone="muted">{friendlyError(phones.error, t.loadErrorBody, 'phones.load')}</Text>
        ) : null}
        {removeError ? <Text tone="muted">{removeError}</Text> : null}
        {trustError ? <Text tone="muted">{trustError}</Text> : null}
        {trust.isError ? (
          <View style={{ gap: theme.spacing.sm }}>
            <Text tone="muted">{t.e2eeTrust.trustLoadFailed}</Text>
            <Button label={t.e2eeTrust.retry} onPress={() => void trust.refetch()} />
          </View>
        ) : null}
        {!trust.isError && trust.data?.some((item) => item.state.enabled) ? (
          <>
            {trust.data
              .filter((item) => item.state.enabled)
              .map(({ groupId, state }) => (
                <TrustGroup
                  key={groupId}
                  groupId={groupId}
                  state={state}
                  onSafety={setSafetyTarget}
                  onApprove={(deviceId) => setApproveTarget({ groupId, deviceId })}
                />
              ))}
          </>
        ) : null}
        {phones.data && phones.data.rows.length > 0 ? (
          <ListCard>
            {phones.data.rows.map((p, index) => {
              const mine = p.id === phones.data.mine;
              return (
                <ListItem
                  key={p.id}
                  divider={index > 0}
                  leading={
                    <RowTile tint={theme.color.brandSoft}>
                      <Ionicons
                        name="phone-portrait-outline"
                        size={iconSize.md}
                        color={theme.color.brand}
                      />
                    </RowTile>
                  }
                  title={mine ? t.wealth.thisPhone : fill(t.wealth.phoneNumbered, { n: index + 1 })}
                  subtitle={fill(t.wealth.phoneLastSeen, {
                    when: formatDateTime(new Date(p.last_seen_at), locale),
                  })}
                  trailing={
                    mine || !phones.data.mine ? undefined : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t.wealth.removePhone}
                        hitSlop={10}
                        onPress={() => void remove(p.id)}
                      >
                        <Text
                          variant="body"
                          style={{ color: theme.color.negative, fontWeight: '700' }}
                        >
                          {t.wealth.removePhone}
                        </Text>
                      </Pressable>
                    )
                  }
                />
              );
            })}
          </ListCard>
        ) : null}
      </ScrollView>
      <Sheet
        visible={approveTarget !== null}
        onClose={() => setApproveTarget(null)}
        closeLabel={t.common.close}
      >
        <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
          <Text>{t.e2eeTrust.approveHelp}</Text>
          <Button
            testID="trust-scan"
            label={t.e2eeTrust.scanCode}
            onPress={() => setScanning(true)}
          />
          <Text tone="muted">{t.e2eeTrust.typeDigits}</Text>
          <TextInput
            testID="trust-type-digits"
            accessibilityLabel={t.e2eeTrust.typeDigitsInput}
            value={typed}
            onChangeText={setTyped}
            keyboardType="number-pad"
            style={{
              color: theme.color.text,
              borderWidth: 1,
              borderColor: theme.color.border,
              padding: 10,
            }}
          />
          {approveTarget && trustError ? <Text tone="muted">{trustError}</Text> : null}
          <Button
            testID="trust-approve-confirm"
            label={t.e2eeTrust.approve}
            onPress={() => void approveWith(typed)}
          />
        </View>
      </Sheet>
      <HistoryGrantSheet
        visible={grantTarget !== null}
        onClose={() => setGrantTarget(null)}
        onPick={(grant) => {
          const target = grantTarget;
          setGrantTarget(null);
          if (target)
            void getActiveMailbox().setHistoryGrant(target.groupId, target.profileId, grant);
        }}
      />
      {scanning ? (
        <Suspense fallback={null}>
          <QrScan
            onClose={() => setScanning(false)}
            onRead={(data) => {
              setScanning(false);
              void approveWith(data);
            }}
          />
        </Suspense>
      ) : null}
      <Sheet
        visible={safetyTarget !== null}
        onClose={() => setSafetyTarget(null)}
        closeLabel={t.common.close}
      >
        {safetyTarget ? (
          <View style={{ padding: theme.spacing.lg, gap: theme.spacing.md }}>
            <Text variant="title">{t.e2eeTrust.safetyNumber}</Text>
            <Text
              testID="safety-number-value"
              accessibilityLabel={formatSafetyNumber(safetyTarget.number)}
              style={{ flexWrap: 'wrap' }}
            >
              {formatSafetyNumber(safetyTarget.number)}
            </Text>
            {trustError ? <Text tone="muted">{trustError}</Text> : null}
            <Button
              testID="safety-number-verify"
              label={t.e2eeTrust.markVerified}
              onPress={async () => {
                setTrustError(null);
                try {
                  await markVerified(
                    safetyTarget.groupId,
                    safetyTarget.deviceId,
                    safetyTarget.fingerprint,
                  );
                  await queryClient.invalidateQueries({ queryKey: ['e2ee-trust'] });
                  setSafetyTarget(null);
                } catch (caught) {
                  setTrustError(friendlyError(caught, t.e2eeTrust.noTrustInfo, 'phones.verify'));
                }
              }}
            />
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function TrustGroup({
  groupId,
  state,
  onSafety,
  onApprove,
}: {
  groupId: string;
  state: TrustState;
  onSafety: (target: {
    groupId: string;
    deviceId: string;
    number: string;
    fingerprint: string;
  }) => void;
  onApprove: (deviceId: string) => void;
}) {
  const { t } = useStrings();
  const pending = state.members.flatMap((member) =>
    member.devices
      .filter(
        (device) => device.status === 'pending' && device.deviceId !== state.ownDevice?.deviceId,
      )
      .map((device) => ({ ...device, memberId: member.memberId })),
  );
  return (
    <>
      {state.ownDevice?.status === 'pending' ? (
        <ListCard>
          <ListItem testID="trust-waiting-approval" title={t.e2eeTrust.waitingApproval} />
          {state.ownDevice.fingerprint ? (
            <View style={{ alignItems: 'center', padding: 12, gap: 12 }}>
              <Text testID="trust-own-digits" style={{ flexWrap: 'wrap', textAlign: 'center' }}>
                {formatSafetyNumber(state.ownDevice.fingerprint.digits)}
              </Text>
              <View testID="trust-own-qr">
                <QRCode value={state.ownDevice.fingerprint.hex} size={160} />
              </View>
            </View>
          ) : null}
        </ListCard>
      ) : null}
      {pending.length ? (
        <>
          <PlainHeader title={t.e2eeTrust.newPhones} />
          <ListCard>
            {pending.map((device, index) => (
              <ListItem
                key={`${groupId}:${device.deviceId}`}
                divider={index > 0}
                title={fill(t.wealth.phoneNumbered, { n: index + 1 })}
                trailing={
                  <Pressable
                    testID="trust-approve-device"
                    accessibilityRole="button"
                    accessibilityLabel={t.e2eeTrust.approve}
                    onPress={() => onApprove(device.deviceId)}
                  >
                    <Text style={{ fontWeight: '700' }}>{t.e2eeTrust.approve}</Text>
                  </Pressable>
                }
              />
            ))}
          </ListCard>
        </>
      ) : null}
      {state.members
        .flatMap((member) =>
          member.devices
            .filter(
              (device) =>
                device.deviceId !== state.ownDevice?.deviceId &&
                (device.safetyNumber !== null || device.status === 'quarantined'),
            )
            .map((device) => ({ ...device, memberId: member.memberId })),
        )
        .map((device) => (
          <ListCard key={`${groupId}:${device.deviceId}`}>
            <ListItem
              testID="trust-safety-row"
              title={
                device.status === 'quarantined'
                  ? t.e2eeTrust.securityKeyChanged
                  : t.e2eeTrust.safetyNumber
              }
              subtitle={device.verified ? t.e2eeTrust.verified : undefined}
              trailing={device.verified ? <Text>{t.e2eeTrust.verified}</Text> : undefined}
              onPress={
                device.safetyNumber
                  ? () =>
                      onSafety({
                        groupId,
                        deviceId: device.deviceId,
                        number: device.safetyNumber!,
                        fingerprint: device.safetyFingerprint!,
                      })
                  : undefined
              }
            />
          </ListCard>
        ))}
    </>
  );
}
