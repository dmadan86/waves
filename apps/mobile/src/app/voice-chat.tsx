/**
 * Talk to Waves: the bar mic's one voice surface. It slides up already
 * listening. The top is the live listening area (the wave and the words as
 * they are heard); a pause sends the turn. Below, the thread: what you said,
 * and what Waves did — a clear expense is saved at once as a card with Undo,
 * anything unclear is kept as a draft or asked about. Follow-ups ("make it
 * 500", "it was yesterday", "split with Ravi", "undo") are spoken or typed and
 * apply to the newest saved card.
 *
 * The recogniser is the hold pill's (`HoldRecorder`), reached through a
 * guarded require: a build without the native module shows the composer only,
 * never a crash at launch. The old `voice` route stays for links, widgets and
 * the screens that open it.
 */

import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams } from 'expo-router';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { randomUUID } from 'expo-crypto';

import { iconSize, Text, useTheme } from '@waves/ui';

import { PlainHeader } from '@/components/standard/PlainHeader';
import { ChatThread } from '@/components/voiceChat/ChatThread';
import { useVoiceChat } from '@/components/voiceChat/useVoiceChat';
import { AudioWaveform } from '@/components/voice/AudioWaveform';
import { FloatingMicrophone, type MicMode } from '@/components/voice/FloatingMicrophone';
import { HeardWords } from '@/components/voice/HeardWords';
import type { HoldRecorderProps } from '@/components/voice/HoldRecorder';
import { VoiceConsentSheet } from '@/components/VoiceConsentSheet';
import { useStrings } from '@/i18n';
import { todayIso } from '@/lib/expenseForm';
import { holdMicState, speechPermissionSource } from '@/lib/holdMic';
import { ensureMicPermission } from '@/lib/micPermission';
import { router } from '@/lib/navigation';
import { pushToTalk } from '@/lib/pushToTalk';
import { useReducedMotion } from '@/lib/reducedMotion';
import { setVoiceBusy } from '@/lib/voiceBusy';
import { isThinking, pauseVerdict, SPEECH_LEVEL } from '@/lib/voiceChatPure';
import { issueLinkNonce } from '@/lib/voiceLinkTrustPure';

type RecorderType = ComponentType<HoldRecorderProps>;

// Required inside a try, for the reason `VoiceMicPanel` gives: an older binary
// throws on importing the speech module, and a route file is loaded at launch.
const RecorderView: RecorderType | null = (() => {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@/components/voice/HoldRecorder') as { HoldRecorder: RecorderType })
      .HoldRecorder;
  } catch {
    return null;
  }
})();

/** How often the pause rule is checked while the mic is open. */
const TICK_MS = 200;
/** The pause before the mic re-arms after an answered turn. */
const REARM_MS = 300;

type Mic = 'off' | 'starting' | 'listening' | 'finishing' | 'unavailable' | 'denied';

export default function VoiceChatScreen() {
  const theme = useTheme();
  const { t } = useStrings();
  const c = t.voiceChat;
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const params = useLocalSearchParams<{ group?: string; scope?: string }>();
  const groupId = typeof params.group === 'string' && params.group ? params.group : null;
  const personal = params.scope === 'personal';
  const chat = useVoiceChat({ groupId, personal });
  const { items, say, undo, amountOf, consent, agentServerOn, agentOn } = chat;

  const [mic, setMic] = useState<Mic>('off');
  const [words, setWords] = useState('');
  const [take, setTake] = useState(0);
  const [typed, setTyped] = useState('');
  const [declined, setDeclined] = useState(false);
  const level = useSharedValue(0);
  const startedAt = useRef(0);
  const lastActivity = useRef<number | null>(null);
  const lastWords = useRef('');
  const scroll = useRef<ScrollView>(null);
  const thinking = isThinking(items);
  const listening = mic === 'listening' || mic === 'finishing';

  const consentOpen = agentServerOn && consent.ready && consent.state === 'needed' && !declined;
  const consentHold = consentOpen || (agentServerOn && !consent.ready);

  useEffect(() => {
    setVoiceBusy(listening || thinking);
  }, [listening, thinking]);
  useEffect(() => () => setVoiceBusy(false), []);

  /** Open the mic for one turn. */
  const start = useCallback(async (): Promise<void> => {
    const { recognition, micGranted } = holdMicState();
    const source = speechPermissionSource();
    if (!RecorderView || !source || !recognition) {
      setMic('unavailable');
      return;
    }
    if (!micGranted) {
      setMic('starting');
      const state = await ensureMicPermission(source).catch(() => ({ granted: false }));
      if (!state.granted) {
        setMic('denied');
        return;
      }
    }
    setWords('');
    lastWords.current = '';
    lastActivity.current = null;
    startedAt.current = Date.now();
    level.set(0);
    setTake((n) => n + 1);
    setMic('listening');
  }, [level]);

  // Slides up already listening: the mic opens on arrival, once consent (when
  // it is asked) has its answer.
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || consentHold) return;
    opened.current = true;
    void start();
  }, [consentHold, start]);

  // A pause is the end of a turn; a long silence closes the mic.
  useEffect(() => {
    if (mic !== 'listening') return undefined;
    const id = setInterval(() => {
      // A finger still on the bar's mic is a hold: its lift sends, not a pause.
      if (pushToTalk.getSnapshot().holding) return;
      const verdict = pauseVerdict({
        startedAt: startedAt.current,
        lastActivityAt: lastActivity.current,
        now: Date.now(),
      });
      if (verdict === 'send') setMic('finishing');
      else if (verdict === 'give-up') setMic('off');
    }, TICK_MS);
    return () => clearInterval(id);
  }, [mic]);

  // The bar's hold-to-talk: lifting sends the turn, sliding away drops it.
  useEffect(() => {
    const onChange = (): void => {
      const ended = pushToTalk.getSnapshot().ended;
      if (!ended) return;
      pushToTalk.take(ended);
      if (ended.mode === 'send') setMic((m) => (m === 'listening' ? 'finishing' : m));
      else setMic((m) => (m === 'listening' || m === 'finishing' ? 'off' : m));
    };
    onChange();
    return pushToTalk.subscribe(onChange);
  }, []);

  // Re-arm after a spoken turn has been answered, so a follow-up is one breath away.
  const rearm = useRef(false);
  useEffect(() => {
    if (!thinking && rearm.current && mic === 'off') {
      const lastReply = items[items.length - 1];
      // Nothing usable was heard: wait for a tap rather than loop on noise.
      if (lastReply?.kind === 'reply' && lastReply.text === c.noAmount) {
        rearm.current = false;
        return undefined;
      }
      // A beat, so the last session's microphone is free again.
      const id = setTimeout(() => {
        rearm.current = false;
        void start();
      }, REARM_MS);
      return () => clearTimeout(id);
    }
    return undefined;
  }, [thinking, mic, items, start, c.noAmount]);

  useEffect(() => {
    const id = setTimeout(() => scroll.current?.scrollToEnd({ animated: !reduceMotion }), 50);
    return () => clearTimeout(id);
  }, [items, reduceMotion]);

  const onWords = (next: string): void => {
    setWords(next);
    if (next.trim() && next !== lastWords.current) {
      lastWords.current = next;
      lastActivity.current = Date.now();
      // Engines with no loudness still show the wave moving with the words.
      level.set(withTiming(0.6, { duration: 120 }));
    }
  };
  const onLevel = (next: number): void => {
    level.set(next);
    if (next > SPEECH_LEVEL) lastActivity.current = Date.now();
  };
  const onDone = (heard: string, alternatives: readonly string[]): void => {
    setMic('off');
    setWords('');
    level.set(0);
    if (heard.trim()) {
      rearm.current = true;
      void say(heard, alternatives);
    }
  };

  const micMode: MicMode =
    mic === 'listening' ? 'stop' : mic === 'finishing' || mic === 'starting' ? 'busy' : 'start';
  const onMicPress = (): void => {
    if (mic === 'listening') setMic('finishing');
    else if (mic === 'off' || mic === 'denied') void start();
  };

  const sendTyped = (): void => {
    const text = typed.trim();
    if (!text) return;
    setTyped('');
    if (listening) setMic('off');
    void say(text, [], true);
  };

  const status =
    mic === 'listening'
      ? c.listening
      : mic === 'starting'
        ? c.starting
        : mic === 'finishing' || thinking
          ? c.reading
          : mic === 'unavailable'
            ? c.micUnavailable
            : mic === 'denied'
              ? c.micDenied
              : c.idle;

  const launchParams = personal
    ? { scope: 'personal' }
    : groupId
      ? { group: groupId }
      : ({} as Record<string, string>);

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: theme.color.bg }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {listening && RecorderView ? (
        <RecorderView
          key={take}
          finish={mic === 'finishing'}
          restartOnPause={false}
          hints={chat.hints}
          cloud={
            agentOn
              ? {
                  groupId: chat.launchGroupId,
                  personal: chat.launchPersonal,
                  today: todayIso(),
                  batch: chat.streamsToCloud,
                }
              : null
          }
          onWords={onWords}
          onLevel={onLevel}
          onDone={onDone}
        />
      ) : null}

      {/* The standard header: back closes the chat. */}
      <PlainHeader title={c.title} />

      {/* The listening area. */}
      <View
        style={{
          alignItems: 'center',
          paddingHorizontal: theme.spacing.xl,
          paddingBottom: theme.spacing.md,
          gap: theme.spacing.sm,
          borderBottomWidth: 1,
          borderBottomColor: theme.color.border,
        }}
      >
        <FloatingMicrophone
          mode={micMode}
          level={listening ? level : null}
          onPress={onMicPress}
          label={mic === 'listening' ? c.micStop : c.micStart}
          reduceMotion={reduceMotion}
        />
        <View
          style={{
            height: 48,
            alignSelf: 'stretch',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {listening ? <AudioWaveform level={level} reduceMotion={reduceMotion} /> : null}
        </View>
        <View
          accessible
          accessibilityLabel={words.trim() ? `${c.heardSoFar}: ${words}` : status}
          accessibilityLiveRegion="polite"
          style={{ minHeight: 44, alignSelf: 'stretch', justifyContent: 'center' }}
        >
          {listening && words.trim() ? (
            <HeardWords words={words} reduceMotion={reduceMotion} />
          ) : (
            <Text variant="caption" tone="muted" align="center">
              {status}
            </Text>
          )}
        </View>
      </View>

      {/* The thread. */}
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: theme.spacing.lg, flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        {items.length === 0 ? (
          <Text
            variant="caption"
            tone="muted"
            align="center"
            style={{ marginTop: theme.spacing.xl }}
          >
            {c.hint}
          </Text>
        ) : (
          <ChatThread
            items={items}
            amountOf={amountOf}
            onUndo={(id) => void undo(id)}
            onOpenSaved={(s) => {
              if (s.kind === 'personal')
                router.push({ pathname: '/personal/entry', params: { id: s.id } });
              else if (s.groupId) router.push(`/group/${s.groupId}/expense/${s.id}` as never);
            }}
            onOpenDraft={(draftId) =>
              router.push({ pathname: '/capture', params: { editId: draftId } })
            }
            onOpenLink={(link) => router.push({ pathname: link.pathname, params: link.params })}
            onFullVoice={(heard) => {
              const hn = randomUUID();
              issueLinkNonce(hn);
              router.push({ pathname: '/voice', params: { ...launchParams, heard, hn } });
            }}
          />
        )}
      </ScrollView>

      {/* The composer. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.lg,
          paddingTop: theme.spacing.sm,
          paddingBottom: Math.max(insets.bottom, theme.spacing.sm) + theme.spacing.sm,
          borderTopWidth: 1,
          borderTopColor: theme.color.border,
          backgroundColor: theme.color.surface,
        }}
      >
        <TextInput
          value={typed}
          onChangeText={setTyped}
          onSubmitEditing={sendTyped}
          onFocus={() => {
            // Typing: the mic stays closed until it is tapped again.
            rearm.current = false;
            if (listening) setMic('off');
          }}
          placeholder={c.composerPlaceholder}
          placeholderTextColor={theme.color.textFaint}
          accessibilityLabel={c.composerPlaceholder}
          returnKeyType="send"
          style={{
            flex: 1,
            minHeight: 44,
            paddingHorizontal: theme.spacing.md,
            borderRadius: theme.radius.pill,
            backgroundColor: theme.color.bg,
            color: theme.color.text,
            fontSize: 15,
            textAlign: 'auto',
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={c.send}
          accessibilityState={{ disabled: !typed.trim() }}
          disabled={!typed.trim()}
          onPress={sendTyped}
          style={({ pressed }) => ({
            width: 44,
            height: 44,
            borderRadius: 22,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: typed.trim() ? theme.color.buttonPrimary : theme.color.surfaceMuted,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Ionicons
            name="arrow-up"
            size={iconSize.md}
            color={typed.trim() ? theme.color.onButtonPrimary : theme.color.textFaint}
          />
        </Pressable>
      </View>

      <VoiceConsentSheet
        visible={consentOpen}
        onAllow={consent.allow}
        onNotNow={() => setDeclined(true)}
      />
    </KeyboardAvoidingView>
  );
}
