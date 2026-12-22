/**
 * Listening: the manta between two rows of live bars, the status, a hint until words arrive, then
 * the words large with the parsed entries listed under them as they are understood.
 */

import { View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import Reanimated from 'react-native-reanimated';
import { settleEntering } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';
import type { MantaCheer } from '@/components/companion/Manta3D';
import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { ListeningBars } from '@/components/ask/ListeningBars';
import type { CaptureStage } from '@/components/VoiceCapture';
import { fill, plural, useStrings } from '@/i18n';

import { EntryBadge, RoundMic } from './EntryParts';

export interface LiveRow {
  key: string;
  label: string;
  amount: string;
  category: string | null;
  note: string;
  income: boolean;
}

export function EntryListening({
  stage,
  rows,
  hold,
  onStop,
  cheer,
}: {
  stage: CaptureStage | null;
  rows: readonly LiveRow[];
  /** The finger is still down on the mic: "Release to review". */
  hold: boolean;
  onStop: () => void;
  /** Bumped as entries appear: the manta hops for each one. */
  cheer?: MantaCheer | null;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const { t, locale } = useStrings();
  const s = t.voiceEntry;
  const status = stage?.status;
  const listening = status === 'listening';
  const finishing = status === 'processing';
  const words = stage?.transcript ?? '';
  return (
    <View style={{ flex: 1, paddingHorizontal: theme.spacing.lg }}>
      <View style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.xl }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {stage?.level && listening ? <ListeningBars level={stage.level} count={9} /> : null}
          </View>
          <WavesCompanion
            mood={listening ? 'listening' : finishing ? 'processing' : 'idle'}
            level={stage?.level ?? null}
            size={112}
            cheer={cheer}
          />
          <View style={{ flex: 1, alignItems: 'flex-start' }}>
            {stage?.level && listening ? <ListeningBars level={stage.level} count={9} /> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          {listening ? (
            <View
              style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.color.brand }}
            />
          ) : null}
          <Text variant="subheading">
            {listening ? s.listening : finishing ? s.finishing : s.starting}
          </Text>
        </View>
        {words ? (
          <Text
            align="center"
            style={{
              fontSize: 24,
              lineHeight: 32,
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
      <View style={{ paddingTop: theme.spacing.md }}>
        {rows.map((row) => (
          <Reanimated.View
            key={row.key}
            entering={reduce ? undefined : settleEntering()}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: theme.spacing.sm,
              borderTopWidth: 1,
              borderTopColor: theme.color.border,
              gap: theme.spacing.md,
            }}
          >
            <EntryBadge category={row.category} note={row.note} income={row.income} size={30} />
            <Text numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
              {row.label}
            </Text>
            <Text
              style={{
                fontWeight: '700',
                color: row.income ? theme.color.positive : theme.color.text,
              }}
            >
              {(row.income ? '+' : '') + row.amount}
            </Text>
          </Reanimated.View>
        ))}
      </View>
      <View style={{ flex: 1 }} />
      <View
        style={{ alignItems: 'center', gap: theme.spacing.xs, paddingBottom: theme.spacing.sm }}
      >
        {rows.length > 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: theme.color.text }}
            />
            <Text variant="micro" tone="muted">
              {plural(locale, rows.length, s.entriesSoFar)}
            </Text>
          </View>
        ) : null}
        <RoundMic
          testID="entry-stop"
          icon="stop"
          label={hold ? s.releaseToReview : s.tapToFinish}
          onPress={onStop}
        />
        <Text variant="caption">{hold ? s.releaseToReview : s.tapToFinish}</Text>
        <Text variant="micro" tone="muted">
          {s.checkBeforeSaving}
        </Text>
      </View>
    </View>
  );
}
