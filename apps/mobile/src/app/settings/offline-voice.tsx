/**
 * Offline voice: the language pack for the app's language, downloaded once and
 * then listened with on this phone.
 *
 * Nothing is downloaded until the button is pressed. The size is on the row, and
 * without Wi-Fi there is a question first. A pack for another language is listed
 * only while it is on the phone, so it can be deleted.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import * as Network from 'expo-network';
import { ScrollView, View } from 'react-native';

import { iconSize, Text, useTabBarClearance, useTheme } from '@waves/ui';

import { ListRow, PillButton, PlainHeader, RowTile, StandardCard } from '@/components/standard';
import { LargeTitle, useCollapsingTitle } from '@/components/standard/CollapsingTitle';
import { fill, LANGUAGE_NAMES, useStrings } from '@/i18n';
import { formatBytes } from '@/lib/bytes';
import { useDialog } from '@/lib/dialog';
import { useToast } from '@/lib/toast';
import {
  cancelPackDownload,
  deletePack,
  downloadPack,
  packDownloadSize,
  usePacks,
} from '@/lib/voicePacks';
import { packsToShow, type VoicePack } from '@/lib/voicePacksPure';

async function onWifi(): Promise<boolean> {
  try {
    return (await Network.getNetworkStateAsync()).type === Network.NetworkStateType.WIFI;
  } catch {
    return false;
  }
}

export default function OfflineVoiceScreen() {
  const theme = useTheme();
  const clearance = useTabBarClearance();
  const [collapseRef, collapse] = useCollapsingTitle();
  const { t, language, locale } = useStrings();
  const { confirm } = useDialog();
  const toast = useToast();
  const { installed, downloading } = usePacks();
  const s = t.voicePacks;
  const packs = packsToShow(language, installed);

  const download = async (pack: VoicePack): Promise<void> => {
    if (!(await onWifi())) {
      const size = formatBytes(packDownloadSize(pack), locale);
      const ok = await confirm({
        title: s.mobileDataTitle,
        body: fill(s.mobileDataBody, { size }),
        confirmLabel: s.download,
      });
      if (!ok) return;
    }
    const failure = await downloadPack(pack);
    if (failure) toast.show(failure === 'space' ? s.noSpace : s.failed, 'negative');
  };

  const remove = async (pack: VoicePack): Promise<void> => {
    const ok = await confirm({
      title: fill(s.deleteTitle, { language: LANGUAGE_NAMES[pack.language].own }),
      body: s.deleteBody,
      confirmLabel: t.common.delete,
      tone: 'danger',
    });
    if (ok) await deletePack(pack.language);
  };

  const row = (pack: VoicePack, index: number): React.JSX.Element => {
    const name = LANGUAGE_NAMES[pack.language].own;
    const here = installed.has(pack.language);
    const running = downloading?.language === pack.language ? downloading : null;
    const status = running
      ? fill(s.downloading, {
          percent: new Intl.NumberFormat(locale, { style: 'percent' }).format(running.progress),
        })
      : here
        ? fill(s.ready, { size: formatBytes(pack.file.bytes, locale) })
        : fill(s.notHere, { size: formatBytes(packDownloadSize(pack), locale) });
    const [label, act] = running
      ? [t.common.cancel, cancelPackDownload]
      : here
        ? [t.common.delete, () => void remove(pack)]
        : [s.download, () => void download(pack)];
    return (
      <ListRow
        key={pack.language}
        leading={
          <RowTile tint={theme.color.brandSoft}>
            <Ionicons
              name={here ? 'checkmark' : 'mic-outline'}
              size={iconSize.lg}
              color={theme.color.brand}
            />
          </RowTile>
        }
        title={name}
        subtitle={status}
        subtitleLines={2}
        divider={index < packs.length - 1}
        trailing={
          // One download at a time: another row's button waits for it.
          downloading && !running ? undefined : (
            <PillButton
              label={label}
              chevron={false}
              accessibilityLabel={`${label}, ${name}`}
              onPress={act}
            />
          )
        }
      />
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.color.bg }}>
      <PlainHeader title={s.title} collapse={collapse} />
      <ScrollView
        ref={collapseRef}
        scrollEventThrottle={16}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: clearance,
          gap: theme.spacing.lg,
        }}
        showsVerticalScrollIndicator={false}
      >
        <LargeTitle collapse={collapse} title={s.title} />
        <Text tone="muted">{s.body}</Text>
        {packs.length > 0 ? (
          <StandardCard style={{ paddingVertical: theme.spacing.sm }}>
            {packs.map((pack, index) => row(pack, index))}
          </StandardCard>
        ) : null}
        <Text variant="caption" tone="muted">
          {s.footnote}
        </Text>
      </ScrollView>
    </View>
  );
}
