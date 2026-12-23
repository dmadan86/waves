/**
 * The idle page, as the owner's mockup: a big manta over its ripples, "Just say it.", a glowing
 * wave, one line of help, and a wide Start speaking pill. A tap starts listening and a second tap
 * stops (a held press still finishes on release). "Type instead" opens the keyboard for when
 * speaking out loud is not possible.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Reanimated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text, useTheme } from '@waves/ui';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { MANTA_ASPECT, mantaWidth } from '@/components/companion/mantaTheme';
import { useStrings } from '@/i18n';
import { useReducedMotion } from '@/lib/reducedMotion';

import { TypeField } from './EntryParts';

/** The mockup's colours; this screen is always dark. */
const PILL = '#9AD4FF';
const PILL_INK = '#0B1A2E';
const WAVE = '#5BB8FF';

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const WAVE_W = 280;
const WAVE_H = 44;

/** One thin wave, tallest in the middle and fading to nothing at both ends, drifting slowly. */
function IdleWave() {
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
      const y = WAVE_H / 2 - env * (WAVE_H * 0.3) * Math.sin(u * 3 * 2 * Math.PI - phase.value);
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

export function EntryIdle({
  typed,
  onType,
  onSubmit,
  onMicIn,
  onMicOut,
  quiet,
}: {
  typed: string;
  onType: (text: string) => void;
  onSubmit: (text: string) => void;
  onMicIn: () => void;
  onMicOut: () => void;
  /** The listening page is drawn over this one: keep a single manta alive. */
  quiet?: boolean;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { t } = useStrings();
  const s = t.voiceEntry;
  const [typing, setTyping] = useState(false);
  // A mid size: about 45% of the screen wide, as in the mockup (120+ would fill the width).
  const manta = 72;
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
        {quiet ? (
          <View style={{ height: mantaWidth(manta, width) * MANTA_ASPECT }} />
        ) : (
          <WavesCompanion mood="idle" size={manta} />
        )}
        <Text variant="display" align="center">
          {s.idleTitle}
        </Text>
        <IdleWave />
        <Text variant="body" tone="muted" align="center">
          {s.idleSub}
        </Text>
      </View>
      <View style={{ gap: theme.spacing.sm }}>
        {typing ? (
          <TypeField
            value={typed}
            onChangeText={onType}
            onSubmit={onSubmit}
            placeholder={s.typePlaceholder}
            autoFocus
          />
        ) : null}
        <Pressable
          testID="entry-mic"
          accessibilityRole="button"
          accessibilityLabel={s.speak}
          onPressIn={onMicIn}
          onPressOut={onMicOut}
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
          <Ionicons name="mic-outline" size={22} color={PILL_INK} />
          <Text variant="subheading" style={{ color: PILL_INK }}>
            {s.speak}
          </Text>
        </Pressable>
        {typing ? null : (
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
