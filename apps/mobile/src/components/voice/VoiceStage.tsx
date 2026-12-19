/**
 * The capture surface, in parts that all sit in one scroll over the photo,
 * under the screen's standard header (Ask's: back, "Tell Waves", one action).
 * {@link VoiceTop} is the stage (headline, the floating mic, the status
 * line and the waveform): moving from listening to processing changes words and
 * the mic's glyph, never the layout. It is dropped once a card is answering.
 * {@link VoiceSheetBody} is the live transcript while listening and whatever the
 * step shows under it; after the sentence the screen draws it as a chat bubble.
 */

import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { Text, useTheme } from '@waves/ui';

import { useStrings, type UiStrings } from '@/i18n';
import type { VoiceStatusKey } from '@/lib/voiceFlowPure';

import { WAVES_HEIGHT, WavesListening } from './WavesListening';
import { FloatingMicrophone, type MicMode } from './FloatingMicrophone';
import { LiveTranscript } from './LiveTranscript';
import { VoiceStatus } from './VoiceStatus';

export function statusText(t: UiStrings, key: VoiceStatusKey): string {
  const s = t.voiceScreen;
  switch (key) {
    case 'ready':
      return s.statusReady;
    case 'starting':
      return s.statusStarting;
    case 'listening':
      return s.statusListening;
    case 'processing':
      return s.statusProcessing;
    case 'noSpeech':
      return s.statusNoSpeech;
    case 'noAmount':
      return s.statusNoAmount;
    case 'permission':
      return s.statusPermission;
    case 'error':
      return s.statusError;
    case 'expenseReady':
      return s.statusExpenseReady;
    case 'check':
      return s.statusCheck;
    case 'saving':
      return s.statusSaving;
    case 'saved':
      return s.statusSaved;
  }
}

export function micLabel(t: UiStrings, mode: MicMode): string {
  return mode === 'stop'
    ? t.voiceScreen.micStop
    : mode === 'busy'
      ? t.voiceScreen.micBusy
      : mode === 'retry'
        ? t.voiceScreen.micRetry
        : t.voiceScreen.micStart;
}

export interface VoiceTopProps {
  status: VoiceStatusKey;
  statusMessage?: string;
  micMode: MicMode;
  onMicPress: () => void;
  reduceMotion: boolean;
  level?: SharedValue<number> | null;
  /** A short phone: the halo trims a little. */
  compact?: boolean;
  /** A conversation is under way: no headline, the thread has the room. */
  bare?: boolean;
  /** The mic and wave live in the pinned composer, not here. */
  pinned?: boolean;
}

export function VoiceTop({
  status,
  statusMessage,
  micMode,
  onMicPress,
  reduceMotion,
  level,
  compact = false,
  bare = false,
  pinned = false,
}: VoiceTopProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const open = micMode === 'stop';
  return (
    <View style={{ alignItems: 'center' }}>
      {bare ? null : (
        <>
          <Text
            align="center"
            style={{ fontSize: 22, lineHeight: 28, fontWeight: '800', marginTop: theme.spacing.md }}
          >
            {t.voiceScreen.headline}
          </Text>
          <Text variant="body" tone="muted" align="center">
            {t.voiceScreen.subline}
          </Text>
        </>
      )}
      {/* The halo's box is roomy; a short phone trims it rather than scrolling. */}
      {pinned ? null : (
        <View
          style={{ alignSelf: 'stretch', alignItems: 'center', marginVertical: compact ? -14 : -4 }}
        >
          <FloatingMicrophone
            mode={micMode}
            level={level}
            onPress={onMicPress}
            label={micLabel(t, micMode)}
            reduceMotion={reduceMotion}
          />
        </View>
      )}
      <VoiceStatus status={status} text={statusMessage ?? statusText(t, status)} />
      {/* The wave only while the mic is open, under the mic; the words and cards follow it. */}
      {!pinned && open && level ? (
        <View
          style={{
            alignSelf: 'stretch',
            height: WAVES_HEIGHT,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <WavesListening level={level} />
        </View>
      ) : null}
    </View>
  );
}

export interface VoiceSheetBodyProps {
  transcript: string;
  final: boolean;
  /** Hold room for the words about to arrive (the mic is open). */
  reserve?: boolean;
  onEditTranscript?: () => void;
  /** The soft brand card with a waveform glyph, for the transcript after an add. */
  tinted?: boolean;
  /** The question card: surface fill with a border. */
  outlined?: boolean;
  /** Under the transcript: suggestions, the error card. */
  children?: ReactNode;
}

export function VoiceSheetBody({
  transcript,
  final,
  reserve,
  onEditTranscript,
  tinted,
  outlined,
  children,
}: VoiceSheetBodyProps) {
  const theme = useTheme();
  return (
    <View style={{ alignSelf: 'stretch', gap: theme.spacing.md }}>
      <LiveTranscript
        text={transcript}
        final={final}
        reserve={reserve}
        onEdit={onEditTranscript}
        tinted={tinted}
        outlined={outlined}
      />
      {children}
    </View>
  );
}
