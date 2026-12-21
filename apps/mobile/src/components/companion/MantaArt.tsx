/**
 * The Blue Manta (the owner's artwork, see mantaArtwork) moved on the UI thread: each fin
 * turns about its root and shears so the tip travels further, a tail that follows late, a
 * body that bobs and rolls, a blink every few seconds, and ripples that follow the real
 * microphone level. The maths is lib/voice/mantaMotion (tested). Nothing here records
 * audio: it only reads the level the voice screen already has.
 */

import { useEffect, useId } from 'react';
import { AppState } from 'react-native';
import {
  useAnimatedProps,
  useFrameCallback,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import Svg from 'react-native-svg';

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

import { MantaArtwork } from './mantaArtwork';
import { aboutMatrix } from './mantaTransform';
import { BOB_UNITS, FIN, PIVOT, VIEW } from './mantaTheme';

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

  const parts = {
    manta: useAnimatedProps(() => {
      const p = pose.value;
      const up = bodyBob(p.phase, p.level, p.motion) * BOB_UNITS + p.lift * 16;
      const roll = Math.sin(p.phase * 0.7) * (0.35 + 1.1 * p.level) * p.motion;
      return {
        transform: aboutMatrix(PIVOT.body[0], PIVOT.body[1], roll, 0, 1, 0, -up),
      };
    }),
    finL: useAnimatedProps(() => {
      const p = pose.value;
      const mid = wingFlex(0.5, p.phase, p.level, p.motion, 0);
      const tip = wingFlex(1, p.phase, p.level, p.motion, 0);
      return {
        transform: aboutMatrix(
          PIVOT.finL[0],
          PIVOT.finL[1],
          mid * FIN.deg,
          tip * FIN.shear,
          1,
          0,
          0,
        ),
      };
    }),
    finR: useAnimatedProps(() => {
      // The other fin runs a beat behind and mirrors the turn (its tip is on the right).
      const p = pose.value;
      const mid = wingFlex(0.5, p.phase, p.level, p.motion, 0.45);
      const tip = wingFlex(1, p.phase, p.level, p.motion, 0.45);
      return {
        transform: aboutMatrix(
          PIVOT.finR[0],
          PIVOT.finR[1],
          -mid * FIN.deg,
          -tip * FIN.shear,
          1,
          0,
          0,
        ),
      };
    }),
    tail: useAnimatedProps(() => {
      const p = pose.value;
      const sway = tailSway(p.phase, p.level, p.motion, 0.6) * 34;
      return { transform: aboutMatrix(PIVOT.tail[0], PIVOT.tail[1], sway, 0, 1, 0, 0) };
    }),
    eyeL: useAnimatedProps(() => {
      const open = 0.12 + 0.88 * blinkOpen(pose.value.clock);
      return { transform: aboutMatrix(PIVOT.eyeL[0], PIVOT.eyeL[1], 0, 0, open, 0, 0) };
    }),
    eyeR: useAnimatedProps(() => {
      const open = 0.12 + 0.88 * blinkOpen(pose.value.clock);
      return { transform: aboutMatrix(PIVOT.eyeR[0], PIVOT.eyeR[1], 0, 0, open, 0, 0) };
    }),
    // The shadow shrinks a little as the body lifts.
    shadow: useAnimatedProps(() => {
      const p = pose.value;
      const lifted = clamp(bodyBob(p.phase, p.level, p.motion) * 6 + p.lift * 0.5, -0.3, 1);
      const k = 1 - 0.14 * lifted;
      return { rx: 150 * k, ry: 23 * k };
    }),
    ripple: [useRipple(pose, 0), useRipple(pose, 1), useRipple(pose, 2)] as [
      ReturnType<typeof useRipple>,
      ReturnType<typeof useRipple>,
      ReturnType<typeof useRipple>,
    ],
  };

  // The smile is kept; an error flattens it (about its middle), clarify is unchanged.
  const smile =
    mood === 'error'
      ? aboutMatrix(PIVOT.smile[0], PIVOT.smile[1], 0, 0, 0.3, 0, 0)
      : mood === 'success'
        ? aboutMatrix(PIVOT.smile[0], PIVOT.smile[1], 0, 0, 1.25, 0, 0)
        : 'matrix(1 0 0 1 0 0)';

  // A unique prefix per instance, so two mantas never share a gradient id.
  const u = `manta${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const height = (width * VIEW.h) / VIEW.w;
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.w} ${VIEW.h}`}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <MantaArtwork u={u} a={parts} smile={smile} />
    </Svg>
  );
}

/** Artwork ripple centre and base sizes: each ring grows and brightens with the level. */
const RIPPLE_BASE = [
  { rx: 63, ry: 12, op: 0.27 },
  { rx: 101, ry: 20, op: 0.16 },
  { rx: 139, ry: 27, op: 0.08 },
] as const;

function useRipple(pose: SharedValue<Pose>, index: number) {
  return useAnimatedProps(() => {
    const p = pose.value;
    const base = RIPPLE_BASE[index] as (typeof RIPPLE_BASE)[number];
    const { grow, alpha } = ripple(p.phase, p.level, index, 3);
    const k = 0.78 + 0.5 * grow * (0.3 + 0.7 * p.level);
    return { rx: base.rx * k, ry: base.ry * k, opacity: Math.min(1, base.op * (0.5 + alpha * 4)) };
  });
}
