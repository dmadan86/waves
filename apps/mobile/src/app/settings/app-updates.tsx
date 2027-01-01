import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { useLocalSearchParams, usePathname } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';

import { directionalIcon, iconSize, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { ListRow, PlainHeader, RowTile, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { UpdateRing } from '@/components/UpdateRing';
import { useStrings } from '@/i18n';
import { router } from '@/lib/navigation';
import { useAppStatus } from '@/lib/appStatus';
import { formatUpdateDate, shortUpdateId, storeUpdateRow } from '@/lib/otaStatus';
import { markOtaPending, restartIntoUpdate } from '@/lib/otaUpdate';
import { loadUpdates } from '@/lib/restart';
import { useStoreUpdate } from '@/lib/storeUpdate';
import { storeRow } from '@/lib/storeUpdatePhase';

/** The native build number, or null when expo-application is absent from this binary. */
function buildNumber(): string | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const app = require('expo-application') as { nativeBuildVersion?: string | null };
    return app.nativeBuildVersion ?? null;
  } catch {
    return null;
  }
}

type Phase = 'idle' | 'checking' | 'downloading' | 'upToDate' | 'ready' | 'failed';

/**
 * Is this phone running the JavaScript it shipped with, or an over-the-air
 * update — and a button to look for a newer one. It checks once on open, so the
 * card can say "You're up to date" instead of asking the question back.
 *
 * `loadUpdates()` is null on web and in binaries built before expo-updates, and
 * `isEnabled` is false in development and Expo Go; in both the screen says so
 * and offers no button, rather than a check that can only fail.
 */
export default function AppUpdatesScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t } = useStrings();
  const { installed, latestVersion, openStore } = useAppStatus();
  const { storePhase, update: startStoreUpdate, restart: finishStoreUpdate } = useStoreUpdate();
  const [showTech, setShowTech] = useState(false);
  const updates = loadUpdates();
  const enabled = updates?.isEnabled === true;
  const canCheck = enabled && !!updates?.checkForUpdateAsync && !!updates.fetchUpdateAsync;
  const [phase, setPhase] = useState<Phase>(canCheck ? 'checking' : 'idle');
  const [restarting, setRestarting] = useState(false);
  const busy = phase === 'checking' || phase === 'downloading';
  const pathname = usePathname();
  const params = useLocalSearchParams();

  // The same restart the root banner uses: it notes this screen first, so the
  // reloaded app opens back here instead of on Home.
  const restart = () => {
    if (restarting) return;
    setRestarting(true);
    void restartIntoUpdate(pathname, params).then((ok) => {
      if (!ok) setRestarting(false);
    });
  };

  // Starts in 'checking' (set by the caller), so the on-open check sets no state before its first await.
  const look = async () => {
    if (!updates?.checkForUpdateAsync || !updates.fetchUpdateAsync) return;
    try {
      const { isAvailable } = await updates.checkForUpdateAsync();
      if (!isAvailable) return setPhase('upToDate');
      setPhase('downloading');
      const { isNew } = await updates.fetchUpdateAsync();
      if (isNew) markOtaPending();
      setPhase(isNew ? 'ready' : 'upToDate');
    } catch {
      setPhase('failed');
    }
  };

  const check = () => {
    setPhase('checking');
    void look();
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- state changes only after the network await
    if (canCheck) void look();
    // Once per visit; the button repeats it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const title = !enabled
    ? t.otaUpdates.row
    : {
        idle: t.otaUpdates.row,
        checking: t.otaUpdates.checking,
        downloading: t.otaUpdates.downloading,
        upToDate: t.otaUpdates.upToDateTitle,
        ready: t.otaUpdates.ready,
        failed: t.otaUpdates.failed,
      }[phase];

  const build = buildNumber();
  const policy = storeUpdateRow(installed, latestVersion);
  const store = storeRow(storePhase, policy);
  const available =
    policy === 'available'
      ? t.otaUpdates.storeAvailable.replace('{version}', latestVersion ?? '')
      : t.storeUpdate.available;
  const downloaded = storePhase.kind === 'downloading' ? storePhase.progress : null;
  const storeLine =
    store.kind === 'current'
      ? t.otaUpdates.storeCurrent
      : storePhase.kind === 'ready'
        ? t.storeUpdate.readyTitle
        : storePhase.kind === 'downloading'
          ? downloaded === null
            ? t.storeUpdate.downloading
            : `${t.storeUpdate.downloadingAction} ${Math.round(downloaded * 100)}%`
          : available;
  // The same update the card above the navigation runs; the store page is only
  // for a build the store itself has nothing to say about.
  const storeAction =
    store.kind === 'store-page'
      ? { label: t.otaUpdates.storeUpdate, run: openStore }
      : storePhase.kind === 'ready'
        ? { label: t.storeUpdate.restart, run: finishStoreUpdate }
        : storePhase.kind === 'available'
          ? { label: t.otaUpdates.storeUpdate, run: startStoreUpdate }
          : null;
  const overTheAir = enabled && updates?.isEmbeddedLaunch === false;
  const updatedOn = overTheAir ? formatUpdateDate(updates?.createdAt ?? null) : '';
  const tech: [string, string][] = [
    [t.otaUpdates.channel, updates?.channel || '—'],
    [t.otaUpdates.runtime, updates?.runtimeVersion || '—'],
    [t.otaUpdates.updateId, shortUpdateId(updates?.updateId) || '—'],
  ];
  const tile = (icon: keyof typeof Ionicons.glyphMap) => (
    <RowTile tint={theme.color.brandSoft}>
      <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
    </RowTile>
  );

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      <PlainHeader title={t.otaUpdates.row} collapse={collapse} />

      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.xl,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={t.otaUpdates.row} />
        <StandardCard style={{ backgroundColor: theme.color.brandSoft, borderWidth: 0 }}>
          <Text variant="heading" style={{ fontWeight: '800' }} selectable>
            {`Waves ${installed}`}
          </Text>
          <Text variant="body" tone="muted">
            {[
              build ? `${t.otaUpdates.build} ${build}` : '',
              updatedOn ? `${t.otaUpdates.updatedOn} ${updatedOn}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </StandardCard>

        <StandardCard style={{ paddingVertical: theme.spacing.sm }}>
          {store.kind !== 'none' ? (
            <ListRow
              leading={tile('storefront-outline')}
              title={t.otaUpdates.storeTitle}
              subtitle={storeLine}
              divider
              accessibilityRole="text"
              trailing={
                store.kind === 'current' ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={iconSize.lg}
                    color={theme.color.positive}
                  />
                ) : storeAction ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={storeAction.label}
                    onPress={storeAction.run}
                    style={{
                      paddingHorizontal: theme.spacing.md,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: theme.color.brand,
                    }}
                  >
                    <Text
                      variant="caption"
                      style={{ color: theme.color.onBrand, fontWeight: '600' }}
                    >
                      {storeAction.label}
                    </Text>
                  </Pressable>
                ) : (
                  <UpdateRing phase={storePhase} />
                )
              }
            />
          ) : null}
          <ListRow
            leading={tile('sparkles-outline')}
            title={t.otaUpdates.improvementsTitle}
            subtitle={enabled ? title : t.otaUpdates.unavailable}
            subtitleLines={2}
            subtitleNegative={phase === 'failed'}
            divider={enabled}
            accessibilityRole="text"
          />
          {enabled ? (
            <ListRow
              leading={tile('construct-outline')}
              title={t.otaUpdates.technical}
              onPress={() => setShowTech((v) => !v)}
              accessibilityState={{ expanded: showTech }}
              trailing={
                <Ionicons
                  name={showTech ? 'chevron-up' : 'chevron-down'}
                  size={iconSize.md}
                  color={theme.color.textMuted}
                />
              }
              footer={
                showTech ? (
                  <View style={{ gap: 2 }}>
                    {tech.map(([label, value]) => (
                      <Text key={label} variant="caption" tone="muted" selectable>
                        {`${label}: ${value}`}
                      </Text>
                    ))}
                  </View>
                ) : undefined
              }
            />
          ) : null}
        </StandardCard>

        <StandardCard style={{ gap: theme.spacing.sm }}>
          {canCheck ? (
            phase === 'ready' ? (
              <ActionRow
                filled
                icon="reload"
                label={t.otaUpdates.restart}
                disabled={restarting}
                onPress={restart}
              />
            ) : (
              <ActionRow
                filled
                icon="sync"
                label={t.otaUpdates.check}
                disabled={busy}
                onPress={check}
              />
            )
          ) : null}
          <ActionRow
            icon="time-outline"
            label={t.pendingChanges.row}
            onPress={() => router.push('/settings/pending-changes')}
          />
        </StandardCard>
      </ScrollView>
    </View>
  );
}

/** A full-width row button: icon and label at the start, a chevron at the end. */
function ActionRow({
  icon,
  label,
  onPress,
  filled = false,
  disabled = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  filled?: boolean;
  disabled?: boolean;
}) {
  const theme = useTheme();
  const color = filled ? theme.color.onBrand : theme.color.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        minHeight: 52,
        paddingHorizontal: theme.spacing.lg,
        borderRadius: theme.radius.lg,
        backgroundColor: filled ? theme.color.brand : theme.color.brandSoft,
        opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
      })}
    >
      <Ionicons name={icon} size={iconSize.lg} color={color} />
      <Text variant="subheading" numberOfLines={1} style={{ flex: 1, color }}>
        {label}
      </Text>
      <Ionicons name={directionalIcon('chevron-forward')} size={iconSize.md} color={color} />
    </Pressable>
  );
}
