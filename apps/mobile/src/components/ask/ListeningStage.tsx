/**
 * The listening picture shared by Tell Waves and Ask Waves: the manta over its
 * ripples and a row of live voice bars, the status (Starting, Listening with an accent dot, Finishing),
 * a hint while nothing is heard, then the words large. Presentation only: the
 * capture's own stage report drives it.
 */

import { useState } from 'react';
import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import type { SharedValue } from 'react-native-reanimated';
import { fill, useStrings } from '@/i18n';

import { ListeningBars } from './ListeningBars';
import { WavesCompanion } from '@/components/companion/WavesCompanion';

export interface ListeningStageState {
  status: string;
  transcript: string;
  final: boolean;
  level?: SharedValue<number> | null;
}

export function ListeningStage({ stage }: { stage: ListeningStageState | null }) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askWaves;
  // Once listening has begun it stays "Listening": a relay or session restart that reports
  // "starting" again mid-recording is not shown as a new start.
  const [began, setBegan] = useState(false);
  if (stage?.status === 'listening' && !began) setBegan(true);
  const status =
    stage?.status === 'listening' || (began && stage?.status === 'starting')
      ? s.listening
      : stage?.status === 'processing'
        ? s.gettingReady
        : s.starting;
  const words = stage?.transcript ?? '';
  return (
    <View style={{ alignItems: 'center', gap: theme.spacing.lg, paddingTop: theme.spacing.xl }}>
      {/* The manta and its ripples, then a row of live bars. Under reduced motion the bars are flat
          and the status dot and word below are the (still) indicator. */}
      <WavesCompanion
        mood={
          stage?.status === 'listening'
            ? 'listening'
            : stage?.status === 'processing'
              ? 'processing'
              : 'idle'
        }
        level={stage?.level ?? null}
        size={128}
      />
      {/* Real voice bars under the manta: flat when silent, rising with the microphone. */}
      {stage?.level && stage.status === 'listening' ? <ListeningBars level={stage.level} /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        {stage?.status === 'listening' ? (
          <View
            style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.color.brand }}
          />
        ) : null}
        <Text variant="subheading">{status}</Text>
      </View>
      {words ? (
        <Text
          align="center"
          style={{
            fontSize: 26,
            lineHeight: 34,
            fontWeight: '700',
            color: stage?.final ? theme.color.text : theme.color.textMuted,
          }}
        >
          {words}
        </Text>
      ) : (
        <Text tone="muted" align="center">
          {fill(s.hint, { example: s.hintExample })}
        </Text>
      )}
    </View>
  );
}

/**
 * Under the stage: one prominent "Finish speaking". Ask Waves (which has no header
 * close) also passes `onCancel` for a Cancel button and `hint` for "Tap anywhere to
 * finish"; Tell Waves has the header close and tap-free stage, so it passes neither.
 */
export function ListeningActions({
  onCancel,
  onFinish,
  finishLabel,
  cancelLabel,
  hint,
}: {
  onCancel?: () => void;
  onFinish: () => void;
  finishLabel: string;
  cancelLabel?: string;
  hint?: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.lg,
        paddingTop: theme.spacing.sm,
      }}
    >
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.spacing.sm, alignSelf: 'stretch' }}>
        {onCancel && cancelLabel ? (
          <Button label={cancelLabel} variant="secondary" onPress={onCancel} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Button label={finishLabel} fullWidth onPress={onFinish} />
        </View>
      </View>
    </View>
  );
}
