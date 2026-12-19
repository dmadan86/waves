/**
 * Ask Waves' listening state: the emblem with bars either side, a status
 * (Starting, Listening, Finishing), a hint, then the words large as they come.
 * Tap anywhere or Done to finish; Cancel drops it. The mic is the voice
 * screen's own capture (same engine: Pro streams with interim words, else the
 * phone's recogniser), driven by the bar's push-to-talk store, so lifting a
 * held mic finishes the sentence and sliding away cancels it.
 */

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { VoiceMicPanel } from '@/components/VoiceMicPanel';
import type { CaptureStage } from '@/components/VoiceCapture';
import { useVoiceCaptureConfig } from '@/hooks/voice/useVoiceCaptureConfig';
import { useStrings, fill } from '@/i18n';
import { pushToTalk } from '@/lib/pushToTalk';

import { ListeningBars } from './ListeningBars';

export function AskListening({
  groupId,
  onSentence,
  onCancel,
}: {
  groupId: string | null;
  /** The finished words, and the recogniser's other readings of them. */
  onSentence: (text: string, alternatives: readonly string[]) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const { t } = useStrings();
  const s = t.askWaves;
  const config = useVoiceCaptureConfig();
  const [stage, setStage] = useState<CaptureStage | null>(null);
  const hold = useSyncExternalStore(pushToTalk.subscribe, pushToTalk.getSnapshot);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // Slid away: nothing was meant by it.
  const cancelSeq = hold.ended?.mode === 'cancel' ? hold.ended.seq : 0;
  useEffect(() => {
    if (cancelSeq === 0) return;
    live.current = false;
    pushToTalk.take({ seq: cancelSeq, mode: 'cancel' });
    onCancel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelSeq]);

  const status =
    stage?.status === 'listening'
      ? s.listening
      : stage?.status === 'processing'
        ? s.finishing
        : s.starting;
  const words = stage?.transcript ?? '';
  return (
    <View style={{ flex: 1 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={s.tapToFinish}
        onPress={() => stage?.onMicPress()}
        style={{
          flex: 1,
          alignItems: 'center',
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.xl * 2,
          gap: theme.spacing.lg,
        }}
      >
        {stage?.level ? <ListeningBars level={stage.level} /> : null}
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
        {/* Errors and permission states come from the capture itself. */}
        <VoiceMicPanel
          noSuggestions
          autoStart
          groupId={groupId}
          {...config}
          onStage={setStage}
          endSignal={hold.ended}
          onEndConsumed={() => pushToTalk.take()}
          onDone={(text, info) => {
            if (!live.current) return;
            live.current = false;
            const said = text.trim();
            if (said) onSentence(said, info.alternatives ?? []);
            else onCancel();
          }}
        />
      </Pressable>
      <View
        style={{ alignItems: 'center', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.lg }}
      >
        <Text variant="caption" tone="muted">
          {s.tapToFinish}
        </Text>
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm, alignSelf: 'stretch' }}>
          <Button
            label={s.cancel}
            variant="secondary"
            onPress={() => {
              live.current = false;
              onCancel();
            }}
          />
          <View style={{ flex: 1 }}>
            <Button label={s.done} fullWidth onPress={() => stage?.onMicPress()} />
          </View>
        </View>
      </View>
    </View>
  );
}
