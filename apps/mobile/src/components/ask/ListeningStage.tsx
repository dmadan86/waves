/**
 * The listening picture shared by Tell Waves and Ask Waves: the manta over its
 * ripples (no side bars), the status (Starting, Listening with an accent dot, Finishing),
 * a hint while nothing is heard, then the words large. Presentation only: the
 * capture's own stage report drives it.
 */

import { View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import type { SharedValue } from 'react-native-reanimated';
import { fill, useStrings } from '@/i18n';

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
  const status =
    stage?.status === 'listening'
      ? s.listening
      : stage?.status === 'processing'
        ? s.gettingReady
        : s.starting;
  const words = stage?.transcript ?? '';
  return (
    <View style={{ alignItems: 'center', gap: theme.spacing.lg, paddingTop: theme.spacing.xl }}>
      {/* The manta and its ripples are the feedback: no side bars. Under reduced motion the
          status dot and word below are the (still) indicator. */}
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
