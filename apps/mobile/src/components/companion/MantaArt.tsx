/**
 * The Blue Manta, drawn 2.5D with react-native-svg and moved on the UI thread:
 * wing tips that flex (left and right a beat apart), a body that bobs, a tail
 * that follows late, a blink every few seconds, and translucent ripples under
 * it that follow the real microphone level. The maths is lib/voice/mantaMotion
 * (tested); the colours and shapes are mantaTheme. Nothing here records audio:
 * it only reads the level the voice screen already has.
 */

import { useEffect } from 'react';
import { AppState } from 'react-native';
import Reanimated, {
  useAnimatedProps,
  useAnimatedStyle,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from 'react-native-svg';

import {
  advancePhase,
  blinkOpen,
  bodyBob,
  clamp,
  frameSeconds,
  moodDrive,
  ripple,
  smoothLevel,
  tailSway,
  wingFlex,
  type MantaMood,
} from '@/lib/voice/mantaMotion';
import { useReducedMotion } from '@/lib/reducedMotion';

import { DOME_PATH, tailPath, wingPath } from './mantaPaths';
import { BOB_PX, BOX, FACE, MANTA, RIPPLES, TAIL_PX, WINGS } from './mantaTheme';

const AnimatedPath = Reanimated.createAnimatedComponent(Path);
const AnimatedEllipse = Reanimated.createAnimatedComponent(Ellipse);

/** A calm, slightly asymmetric pose for reduced motion. */
const STATIC_PHASE = 1.2;
const STATIC_MOTION = 0.5;

interface Pose {
  phase: number;
  clock: number;
  level: number;
  motion: number;
  lift: number;
}

/** Writes a shared value from an effect (the compiler lint treats a captured value as read-only). */
function assign<T>(target: SharedValue<T>, value: T): void {
  target.value = value;
}

const REST: Pose = { phase: STATIC_PHASE, clock: 0, level: 0, motion: STATIC_MOTION, lift: 0 };

/** Wing flex in pixels at the five stations from root to tip; the far wing runs a beat behind. */
function flexOf(p: Pose, offset: number, px: number): number[] {
  'worklet';
  const out: number[] = [];
  for (let k = 0; k < 5; k++) {
    out.push(wingFlex(k / 4, p.phase, p.level, p.motion, offset) * px);
  }
  return out;
}

export function MantaArt({
  mood,
  level,
  width = 160,
}: {
  mood: MantaMood;
  /** The microphone's eased 0..1 level (listening); ignored otherwise. */
  level?: SharedValue<number> | null;
  width?: number;
}) {
  const reduce = useReducedMotion();
  const pose = useSharedValue<Pose>(REST);
  const drive = useSharedValue(moodDrive(mood));
  const mic = useSharedValue(0);
  const silent = useSharedValue(0);
  const src = level ?? silent;

  // One frame loop; it does not run for reduced motion, and pauses in the background.
  const frame = useFrameCallback((info) => {
    'worklet';
    const dt = frameSeconds(info.timeSincePreviousFrame);
    const d = drive.value;
    const p = pose.value;
    const target = d.mic ? src.value : d.level;
    mic.value = smoothLevel(mic.value, clamp(target), dt);
    const lvl = mic.value;
    // Motion eases toward the mood's, so a state change glides.
    const motion = p.motion + (d.motion - p.motion) * (1 - Math.exp(-4 * dt));
    const lift = p.lift + (d.lift - p.lift) * (1 - Math.exp(-3 * dt));
    pose.value = {
      phase: advancePhase(p.phase, dt, lvl, motion),
      clock: p.clock + dt,
      level: lvl,
      motion,
      lift,
    };
  }, false);

  useEffect(() => {
    assign(drive, moodDrive(mood));
    if (reduce) assign(pose, REST);
  }, [mood, reduce, drive, pose]);

  useEffect(() => {
    if (reduce) {
      frame.setActive(false);
      return;
    }
    frame.setActive(AppState.currentState === 'active');
    const sub = AppState.addEventListener('change', (state) => frame.setActive(state === 'active'));
    return () => {
      sub.remove();
      frame.setActive(false);
    };
  }, [frame, reduce]);

  const near = useAnimatedProps(() => ({
    d: wingPath(WINGS.near, flexOf(pose.value, 0, WINGS.near.px)),
  }));
  const far = useAnimatedProps(() => ({
    d: wingPath(WINGS.far, flexOf(pose.value, 0.45, WINGS.far.px)),
  }));
  const tail = useAnimatedProps(() => {
    const p = pose.value;
    return {
      d: tailPath(
        tailSway(p.phase, p.level, p.motion) * TAIL_PX,
        tailSway(p.phase, p.level, p.motion, 0.9) * TAIL_PX,
      ),
    };
  });
  const eyeL = useAnimatedProps(() => ({
    ry: FACE.eyeLRy * (0.12 + 0.88 * blinkOpen(pose.value.clock)),
  }));
  const eyeR = useAnimatedProps(() => ({
    ry: FACE.eyeRRy * (0.12 + 0.88 * blinkOpen(pose.value.clock)),
  }));
  const floatStyle = useAnimatedStyle(() => {
    const p = pose.value;
    const up = bodyBob(p.phase, p.level, p.motion) * BOB_PX + p.lift * 7;
    return { transform: [{ translateY: -up }] };
  });

  const height = (width * BOX.h) / BOX.w;
  const y = FACE.smileY;
  const c = FACE.cx;
  const smile =
    mood === 'success'
      ? `M ${c - 16} ${y - 2} Q ${c} ${y + 14} ${c + 16} ${y - 2}`
      : mood === 'error'
        ? `M ${c - 10} ${y + 1} Q ${c} ${y + 3} ${c + 10} ${y + 1}`
        : mood === 'clarify'
          ? `M ${c - 11} ${y} Q ${c} ${y + 6} ${c + 11} ${y}`
          : `M ${c - 14} ${y} Q ${c} ${y + 11} ${c + 14} ${y}`;

  return (
    <Reanimated.View style={floatStyle}>
      <Svg width={width} height={height} viewBox={`0 0 ${BOX.w} ${BOX.h}`}>
        <Defs>
          <LinearGradient id="mNear" gradientUnits="userSpaceOnUse" x1="96" y1="58" x2="6" y2="104">
            <Stop offset="0" stopColor={MANTA.blueLight} />
            <Stop offset="0.6" stopColor={MANTA.blue} />
            <Stop offset="1" stopColor={MANTA.finBlue} />
          </LinearGradient>
          <LinearGradient
            id="mFar"
            gradientUnits="userSpaceOnUse"
            x1="134"
            y1="60"
            x2="208"
            y2="50"
          >
            <Stop offset="0" stopColor={MANTA.blue} />
            <Stop offset="1" stopColor={MANTA.blueDark} />
          </LinearGradient>
          <RadialGradient id="mDome" gradientUnits="userSpaceOnUse" cx="100" cy="74" r="76">
            <Stop offset="0" stopColor={MANTA.dome} />
            <Stop offset="0.3" stopColor={MANTA.blueLight} />
            <Stop offset="0.72" stopColor={MANTA.blue} />
            <Stop offset="1" stopColor={MANTA.blueDark} />
          </RadialGradient>
        </Defs>
        {[0, 1, 2].map((i) => (
          <Ripple key={i} index={i} pose={pose} />
        ))}
        <AnimatedPath animatedProps={far} fill="url(#mFar)" />
        <AnimatedPath animatedProps={tail} fill={MANTA.tail} />
        <AnimatedPath
          animatedProps={near}
          fill="url(#mNear)"
          stroke={MANTA.blueDeep}
          strokeOpacity={0.18}
          strokeWidth={1}
        />
        {/* Soft shade where the body meets the wings and under the belly, then the dome. */}
        <Ellipse cx={FACE.cx} cy={118} rx={50} ry={9} fill={MANTA.blueDeep} fillOpacity={0.2} />
        {/* The ice-blue underside, a sliver showing under the head. */}
        <Ellipse cx={FACE.cx} cy={122} rx={34} ry={5} fill={MANTA.ice} />
        <Path d={DOME_PATH} fill="url(#mDome)" />
        {/* Two small rounded cephalic lobes under the face: the near one a little larger. */}
        {[-1, 1].map((side) => (
          <G key={side}>
            <Ellipse
              cx={FACE.cx + side * 30}
              cy={124}
              rx={side < 0 ? 7 : 5.6}
              ry={side < 0 ? 9 : 7.6}
              fill={MANTA.finBlue}
            />
            <Ellipse
              cx={FACE.cx + side * 30}
              cy={130}
              rx={side < 0 ? 4.8 : 3.8}
              ry={3.4}
              fill={MANTA.finTip}
            />
          </G>
        ))}
        <AnimatedEllipse
          cx={FACE.eyeL[0]}
          cy={FACE.eyeL[1]}
          rx={FACE.eyeLRx}
          fill={MANTA.eye}
          animatedProps={eyeL}
        />
        <AnimatedEllipse
          cx={FACE.eyeR[0]}
          cy={FACE.eyeR[1]}
          rx={FACE.eyeRRx}
          fill={MANTA.eye}
          animatedProps={eyeR}
        />
        <Circle cx={FACE.eyeL[0] - 2.6} cy={FACE.eyeL[1] - 4} r={2.8} fill={MANTA.eyeShine} />
        <Circle cx={FACE.eyeR[0] - 2.6} cy={FACE.eyeR[1] - 4} r={2.8} fill={MANTA.eyeShine} />
        <Circle cx={FACE.eyeL[0] + 3} cy={FACE.eyeL[1] + 4} r={1.2} fill={MANTA.eyeGlint} />
        <Circle cx={FACE.eyeR[0] + 3} cy={FACE.eyeR[1] + 4} r={1.2} fill={MANTA.eyeGlint} />
        <Path d={smile} fill="none" stroke={MANTA.eye} strokeWidth={2.4} strokeLinecap="round" />
      </Svg>
    </Reanimated.View>
  );
}

/** One translucent ripple under the manta; its reach and strength follow the level. */
function Ripple({ index, pose }: { index: number; pose: SharedValue<Pose> }) {
  const props = useAnimatedProps(() => {
    const p = pose.value;
    const { grow, alpha } = ripple(p.phase, p.level, index, RIPPLES.count);
    const f = (0.18 + grow * 0.82) * (0.28 + 0.72 * p.level);
    return { rx: RIPPLES.rx * f, ry: RIPPLES.ry * f, strokeOpacity: alpha };
  });
  return (
    <AnimatedEllipse
      cx={RIPPLES.cx}
      cy={RIPPLES.cy}
      rx={RIPPLES.rx * 0.2}
      ry={RIPPLES.ry * 0.2}
      fill="none"
      stroke={MANTA.ripple}
      strokeWidth={2}
      strokeOpacity={0}
      animatedProps={props}
    />
  );
}
