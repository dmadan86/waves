/**
 * The mic page, as the owner's mockup: a manta over its ripples, "Just say it.", a glowing wave,
 * one line of help, and a wide Start speaking pill. Listening happens on this same page (no page
 * change): the wave follows the voice, the words and the entries found so far replace the help
 * line, and the pill becomes the finish button. A tap starts and a second tap stops; a held press
 * finishes on release. "Type instead" opens the keyboard when speaking out loud is not possible.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text, useTheme } from '@waves/ui';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { MantaCheer } from '@/components/companion/Manta3D';
import { WavesCompanion } from '@/components/companion/WavesCompanion';
import type { CaptureStage } from '@/components/VoiceCapture';
import { fill, plural, useStrings } from '@/i18n';
import { settleEntering } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

import { EntryBadge, TypeField } from './EntryParts';
import type { LiveRow } from './EntryListening';

/** The mockup's colours; this screen is always dark. */
const PILL = '#9AD4FF';
const PILL_INK = '#0B1A2E';
const WAVE = '#5BB8FF';

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const WAVE_W = 280;
const WAVE_H = 44;

/**
 * One thin wave, tallest in the middle and fading to nothing at both ends, drifting slowly; with a
 * voice level it swells with the voice (a murmur barely lifts it, a loud word fills it).
 */
function IdleWave({ level }: { level?: SharedValue<number> | null }) {
  const reduce = useReducedMotion();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (reduce) return;
    phase.value = withRepeat(
      withTiming(2 * Math.PI, { duration: 2600, easing: Easing.linear }),
      -1,
      false,
    );
    return () => cancelAnimation(phase);
  }, [phase, reduce]);
  const props = useAnimatedProps(() => {
    let d = '';
    for (let i = 0; i <= 48; i++) {
      const u = i / 48;
      const env = Math.pow(Math.sin(Math.PI * u), 2);
      const amp = level ? Math.min(0.48, 0.12 + level.value * 0.6) : 0.3;
      const y = WAVE_H / 2 - env * (WAVE_H * amp) * Math.sin(u * 3 * 2 * Math.PI - phase.value);
      d += `${i === 0 ? 'M' : 'L'}${(u * WAVE_W).toFixed(1)} ${y.toFixed(1)} `;
    }
    return { d };
  });
  return (
    <Svg width={WAVE_W} height={WAVE_H} accessibilityElementsHidden importantForAccessibility="no">
      <Defs>
        <LinearGradient id="idleWave" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={WAVE} stopOpacity={0} />
          <Stop offset="0.5" stopColor={WAVE} stopOpacity={1} />
          <Stop offset="1" stopColor={WAVE} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <AnimatedPath
        animatedProps={props}
        stroke="url(#idleWave)"
        strokeOpacity={0.3}
        strokeWidth={6}
        fill="none"
      />
      <AnimatedPath animatedProps={props} stroke="url(#idleWave)" strokeWidth={2.5} fill="none" />
    </Svg>
  );
}

/** While listening: what the capture reports, the entries found so far, and how to finish. */
export interface EntryLive {
  stage: CaptureStage | null;
  rows: readonly LiveRow[];
  cheer: MantaCheer;
  /** The finger is still down on the pill: "Release to review". */
  hold: boolean;
  onStop: () => void;
}

export function EntryIdle({
  typed,
  onType,
  onSubmit,
  onMicIn,
  onMicOut,
  live,
}: {
  typed: string;
  onType: (text: string) => void;
  onSubmit: (text: string) => void;
  onMicIn: () => void;
  onMicOut: () => void;
  /** Set while listening: the same page shows the live words instead of the help line. */
  live?: EntryLive | null;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const { t, locale } = useStrings();
  const s = t.voiceEntry;
  const [typing, setTyping] = useState(false);
  // The press that started listening also ends it when held; a later tap is the finish.
  const began = useRef(false);
  // A mid size: about 45% of the screen wide, as in the mockup (120+ would fill the width).
  const manta = 72;
  const status = live?.stage?.status;
  const listening = status === 'listening';
  const finishing = status === 'processing';
  const words = live?.stage?.transcript ?? '';
  const finishLabel = live?.hold ? s.releaseToReview : s.tapToFinish;
  return (
    <View
      style={{
        flex: 1,
        paddingHorizontal: theme.spacing.lg,
        paddingBottom: insets.bottom + theme.spacing.md,
      }}
    >
      <View
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.lg }}
      >
        <WavesCompanion
          mood={live ? (finishing ? 'processing' : 'listening') : 'idle'}
          level={live?.stage?.level ?? null}
          size={manta}
          cheer={live?.cheer}
        />
        <Text variant="display" align="center">
          {live ? (listening ? s.listening : finishing ? s.finishing : s.starting) : s.idleTitle}
        </Text>
        <IdleWave level={live && listening ? live.stage?.level : null} />
        {live && words ? (
          <Text
            align="center"
            style={{
              fontSize: 22,
              lineHeight: 30,
              fontWeight: '700',
              color: live.stage?.final ? theme.color.text : theme.color.textMuted,
            }}
          >
            {words}
          </Text>
        ) : (
          <Text variant="body" tone="muted" align="center">
            {live ? fill(s.hint, { example: s.hintExample }) : s.idleSub}
          </Text>
        )}
        {live && live.rows.length > 0 ? (
          <View style={{ alignSelf: 'stretch' }}>
            {live.rows.map((row) => (
              <Reanimated.View
                key={row.key}
                entering={reduce ? undefined : settleEntering()}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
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
            <Text variant="micro" tone="muted" align="center">
              {plural(locale, live.rows.length, s.entriesSoFar)}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ gap: theme.spacing.sm }}>
        {typing && !live ? (
          <TypeField
            value={typed}
            onChangeText={onType}
            onSubmit={onSubmit}
            placeholder={s.typePlaceholder}
            autoFocus
          />
        ) : null}
        <Pressable
          testID={live ? 'entry-stop' : 'entry-mic'}
          accessibilityRole="button"
          accessibilityLabel={live ? finishLabel : s.speak}
          onPressIn={() => {
            if (live) return;
            began.current = true;
            onMicIn();
          }}
          onPressOut={() => {
            if (began.current) onMicOut();
          }}
          onPress={() => {
            if (began.current) {
              began.current = false;
              return;
            }
            live?.onStop();
          }}
          style={({ pressed }) => ({
            minHeight: 56,
            borderRadius: 28,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.sm,
            backgroundColor: PILL,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <Ionicons name={live ? 'stop' : 'mic-outline'} size={22} color={PILL_INK} />
          <Text variant="subheading" style={{ color: PILL_INK }}>
            {live ? finishLabel : s.speak}
          </Text>
        </Pressable>
        {live ? (
          <Text variant="micro" tone="muted" align="center">
            {s.checkBeforeSaving}
          </Text>
        ) : typing ? null : (
          <Pressable
            testID="entry-type-instead"
            accessibilityRole="button"
            hitSlop={12}
            onPress={() => setTyping(true)}
            style={{ alignSelf: 'center', paddingVertical: theme.spacing.xs }}
          >
            <Text variant="caption" tone="muted">
              {s.typeInstead}
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
