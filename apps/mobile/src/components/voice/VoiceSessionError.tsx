/** A recoverable failure, said plainly. The words and drafts stay; the person can retry or type. */

import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { useStrings } from '@/i18n';
import type { SessionError } from '@/lib/voice/voiceSession';

export function errorLine(
  s: ReturnType<typeof useStrings>['t']['askWaves'],
  kind: SessionError,
): string {
  switch (kind) {
    case 'permission':
      return s.errPermission;
    case 'unavailable':
      return s.errUnavailable;
    case 'noSpeech':
    case 'noAmount':
      return s.errNoSpeech;
    case 'network':
      return s.errNetwork;
    case 'service':
      return s.errService;
    case 'partialSave':
      return s.errPartial;
    case 'saveFailed':
      return s.errSave;
  }
}

export function VoiceSessionError({
  kind,
  onRetry,
  onType,
  onSettings,
}: {
  kind: SessionError;
  onRetry: () => void;
  onType: () => void;
  /** Permission denied for good: the system settings are the only way back. */
  onSettings?: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askWaves;
  return (
    <View
      accessibilityRole="alert"
      style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.lg }}
    >
      <WavesCompanion mood="error" size={72} />
      <Text align="center">{errorLine(s, kind)}</Text>
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
        <Button label={s.typeInstead} variant="secondary" onPress={onType} />
        {kind === 'permission' && onSettings ? (
          <Button label={s.openSettings} onPress={onSettings} />
        ) : (
          <Button label={s.tryAgain} onPress={onRetry} />
        )}
      </View>
    </View>
  );
}
