/**
 * Hold the bar's mic on any screen: a compact card (red dot, timer, the words as
 * they come, "Slide to cancel") instead of the full voice screen. Lifting sends;
 * sliding away cancels and files nothing.
 *
 * On send the heard sentence goes to the voice screen's editable review card
 * (#1871): a hold never writes an expense, payer, split or destination before
 * the person has seen it.
 */

import { setVoiceBusy } from '@/lib/voiceBusy';
import { todayIso } from '@/lib/expenseForm';
import { useEffect, useState, type ComponentType } from 'react';
import { randomUUID } from 'expo-crypto';
import { Platform, View } from 'react-native';

import { Text, useTheme } from '@waves/ui';

import { HeardWords } from '@/components/voice/HeardWords';
import { useGroup, useVoiceAgentStatus } from '@/data/hooks';
import { displayName, isViewer } from '@/data/types';
import { useStrings } from '@/i18n';
import { useViewerId } from '@/lib/auth';
import { useBottomClearance } from '@/lib/clearance';
import { formatHoldTime } from '@/lib/holdVoicePure';
import { router } from '@/lib/navigation';
import { useReducedMotion } from '@/lib/reducedMotion';
import { useVoiceStreamsToCloud } from '@/lib/useVoiceRouting';
import { useVoiceConsent } from '@/lib/voiceConsentStore';
import { worthFiling } from '@/lib/voiceDraftPure';
import { issueLinkNonce } from '@/lib/voiceLinkTrustPure';
import { voiceNameHints, withAliases } from '@/lib/voiceNames';
import { useVoiceNameMemory } from '@/lib/voiceNameStore';
import { resolveVoiceSpace } from '@/lib/voiceSpace';
import { useOpenSpaces, useVoiceDefaultSpace } from '@/lib/voiceSpaceStore';

import { formatVoiceDiag, VOICE_DIAG_ENABLED, type VoiceDiag } from '@/lib/voiceDiagPure';

import type { HoldRecorderProps } from './HoldRecorder';

type RecorderType = ComponentType<HoldRecorderProps>;

// Required inside a try, for the reason `VoiceMicPanel` gives.
const RecorderView: RecorderType | null = (() => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('./HoldRecorder') as { HoldRecorder: RecorderType }).HoldRecorder;
  } catch {
    return null;
  }
})();

export interface HoldVoiceHostProps {
  /** `down`: finger on the mic. `send`: lifted. `off`: nothing running. */
  mode: 'off' | 'down' | 'send';
  groupId: string | null;
  personal: boolean;
  /** The recorder has handed over its words (or failed): the hold is over. */
  onFinished: () => void;
}

export function HoldVoiceHost({ mode, groupId, personal, onFinished }: HoldVoiceHostProps) {
  const theme = useTheme();
  const { t } = useStrings();
  const reduceMotion = useReducedMotion();
  const bottom = useBottomClearance();
  const viewerId = useViewerId();
  const nameMemory = useVoiceNameMemory(viewerId);
  const { ids: spaceIds } = useOpenSpaces();
  const { enabled: agentServerOn } = useVoiceAgentStatus();
  const consent = useVoiceConsent(viewerId);
  const streamsToCloud = useVoiceStreamsToCloud();

  // The same launch rules as the voice screen: the screen's group, else the default space.
  const launchPersonal = personal && !groupId;
  const { defaultId: voiceDefaultId } = useVoiceDefaultSpace();
  const launchGroupId = resolveVoiceSpace({
    launchId: groupId,
    defaultId: launchPersonal ? null : voiceDefaultId,
    memberIds: spaceIds,
  });
  const launchGroup = useGroup(launchGroupId ?? '');
  const launchMembers = launchGroupId
    ? withAliases(
        (launchGroup.members.data ?? []).map((member) => ({
          id: member.id,
          name: member.profile?.display_name ?? displayName(member, viewerId),
          isMe: isViewer(member, viewerId),
        })),
        nameMemory,
        launchGroupId,
      )
    : undefined;
  const agentOn = agentServerOn && consent.state === 'granted';

  // The words and the clock while the finger is down.
  const [words, setWords] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const [diag, setDiag] = useState<VoiceDiag | null>(null);
  const recording = mode !== 'off';
  // Pop-ups wait while somebody is talking.
  useEffect(() => {
    setVoiceBusy(recording);
  }, [recording]);
  useEffect(() => () => setVoiceBusy(false), []);

  useEffect(() => {
    if (!recording) return undefined;
    const start = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - start), 250);
    return () => {
      clearInterval(id);
      setWords('');
      setLevel(0);
      setElapsed(0);
    };
  }, [recording]);

  const launchParams = personal ? { scope: 'personal' } : groupId ? { group: groupId } : {};

  // Every hold lands on the voice screen's review card, never straight in a ledger.
  const review = (heard: string): void => {
    const transcript = heard.trim();
    if (!worthFiling(transcript)) return;
    const hn = randomUUID();
    issueLinkNonce(hn);
    router.push({ pathname: '/voice', params: { ...launchParams, heard: transcript, hn } });
  };

  const hints = launchMembers ? voiceNameHints(launchMembers) : undefined;

  return (
    <>
      {recording && RecorderView ? (
        <RecorderView
          finish={mode === 'send'}
          hints={hints}
          // Cloud speech-to-text for everyone the server allows; only the agent is Pro.
          cloud={
            agentOn
              ? {
                  groupId: launchGroupId,
                  personal: launchPersonal,
                  today: todayIso(),
                  batch: streamsToCloud,
                }
              : null
          }
          onWords={setWords}
          onLevel={setLevel}
          onDiag={setDiag}
          onDone={(heard) => {
            onFinished();
            review(heard);
          }}
        />
      ) : null}
      {recording ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.25)',
          }}
        />
      ) : null}
      {recording ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            // The card sits in the middle of the screen, where a long sentence has
            // room to wrap.
            top: 0,
            justifyContent: 'center',
            bottom,
            paddingHorizontal: theme.spacing.xl,
          }}
        >
          {VOICE_DIAG_ENABLED && diag ? (
            <Text variant="micro" tone="muted" numberOfLines={1} style={{ textAlign: 'center' }}>
              {formatVoiceDiag(diag)}
            </Text>
          ) : null}
          <View
            accessibilityLiveRegion="polite"
            style={{
              gap: theme.spacing.md,
              paddingHorizontal: theme.spacing.lg,
              paddingVertical: theme.spacing.md,
              borderRadius: theme.radius.xl,
              backgroundColor: theme.color.surface,
              shadowColor: '#000',
              shadowOpacity: 0.18,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 8,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: theme.color.negative,
                  opacity: reduceMotion ? 1 : elapsed % 1000 < 500 ? 1 : 0.4,
                  // Swells with the voice: proof the mic is hearing, before any word.
                  transform: [{ scale: 1 + level * 1.2 }],
                }}
              />
              <Text variant="micro" style={{ fontWeight: '700', flex: 1 }}>
                {formatHoldTime(elapsed)}
              </Text>
              <Text variant="micro" tone="muted" numberOfLines={1}>
                {`‹ ${t.voice.slideToCancel}`}
              </Text>
            </View>
            {words.trim() ? (
              <HeardWords words={words} reduceMotion={reduceMotion} />
            ) : (
              <Text tone="muted" style={{ fontSize: 16, lineHeight: 22, textAlign: 'center' }}>
                …
              </Text>
            )}
          </View>
        </View>
      ) : null}
    </>
  );
}
