/**
 * The Waves companion's artwork: a minimal water drop with a face. Pure
 * drawing, no motion logic: the caller passes the mood and an `eye` shared value
 * (1 open, 0 closed). Swap this file to change the character; the motion lives
 * in WavesCompanion.
 */

import Reanimated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated';
import Svg, { Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';

export type CompanionMood = 'idle' | 'listening' | 'processing' | 'clarify' | 'success' | 'error';

const AnimatedEllipse = Reanimated.createAnimatedComponent(Ellipse);

const DROP = 'M60 6 C60 6 18 56 18 90 a42 42 0 0 0 84 0 C102 56 60 6 60 6 Z';

function Mouth({ mood, ink }: { mood: CompanionMood; ink: string }) {
  switch (mood) {
    case 'listening':
      return <Ellipse cx={60} cy={113} rx={6} ry={7} fill={ink} />;
    case 'processing':
      return <Path d="M50 112 L70 112" stroke={ink} strokeWidth={3.5} strokeLinecap="round" />;
    case 'clarify':
      return (
        <Path
          d="M51 113 Q60 110 69 114"
          stroke={ink}
          strokeWidth={3.5}
          fill="none"
          strokeLinecap="round"
        />
      );
    case 'success':
      return (
        <Path
          d="M46 108 Q60 126 74 108"
          stroke={ink}
          strokeWidth={3.5}
          fill="none"
          strokeLinecap="round"
        />
      );
    case 'error':
      return <Path d="M51 113 L69 113" stroke={ink} strokeWidth={3.5} strokeLinecap="round" />;
    default:
      return (
        <Path
          d="M50 109 Q60 117 70 109"
          stroke={ink}
          strokeWidth={3.5}
          fill="none"
          strokeLinecap="round"
        />
      );
  }
}

export function DropArt({
  mood,
  eye,
  size = 120,
  body,
  ink,
  shine,
}: {
  mood: CompanionMood;
  /** 1 open, 0 closed. */
  eye: SharedValue<number>;
  size?: number;
  body: string;
  ink: string;
  shine: string;
}) {
  const left = useAnimatedProps(() => ({ ry: 1 + 7 * eye.value }));
  const right = useAnimatedProps(() => ({ ry: 1 + 7 * eye.value }));
  const attentive = mood === 'clarify';
  return (
    <Svg width={size} height={(size * 132) / 120} viewBox="0 0 120 132">
      <Defs>
        <LinearGradient id="dropShine" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={shine} stopOpacity={0.35} />
          <Stop offset="1" stopColor={shine} stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Path d={DROP} fill={body} />
      <Path d={DROP} fill="url(#dropShine)" />
      <Ellipse
        cx={42}
        cy={64}
        rx={6}
        ry={12}
        fill={shine}
        opacity={0.28}
        rotation={22}
        origin="42,64"
      />
      <AnimatedEllipse cx={46} cy={92} rx={5} fill={ink} animatedProps={left} />
      <AnimatedEllipse cx={74} cy={92} rx={5} fill={ink} animatedProps={right} />
      {attentive ? (
        <Path
          d="M38 78 Q46 72 54 76"
          stroke={ink}
          strokeWidth={3}
          fill="none"
          strokeLinecap="round"
        />
      ) : null}
      <Mouth mood={mood} ink={ink} />
      {mood === 'success' ? (
        <Path
          d="M44 66 L56 78 L78 54"
          stroke={ink}
          strokeWidth={5}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={0.9}
        />
      ) : null}
    </Svg>
  );
}
