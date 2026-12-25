/** Tell Waves, ready: the companion, "Just tell me.", one example and the two ways in. */

import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { useStrings } from '@/i18n';

export function TellReady({ onSpeak, onType }: { onSpeak: () => void; onType: () => void }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askWaves;
  return (
    <View
      style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.xl * 1.5 }}
    >
      <WavesCompanion mood="idle" size={132} />
      <Text variant="heading" align="center" style={{ fontSize: 28, lineHeight: 34 }}>
        {s.justTellMe}
      </Text>
      <Text tone="muted" align="center">
        “{s.readyExample}”
      </Text>
      <View style={{ alignSelf: 'stretch', gap: theme.spacing.sm, marginTop: theme.spacing.lg }}>
        <Button label={s.startSpeaking} fullWidth onPress={onSpeak} />
        <Button label={s.orTypeExpense} variant="ghost" fullWidth onPress={onType} />
      </View>
    </View>
  );
}
