/**
 * The Waves mark, arriving rather than simply being there.
 *
 * Three beats, in order:
 *
 *   1. The stroke inks itself in, left to right, as though drawn by hand, in a
 *      pale tint (`DRAW_INK`) of the white it will end as.
 *   2. The dot falls onto the end the stroke has just reached, white.
 *   3. A beat later a soft diagonal band of light sweeps left to right
 *      through the ink, and the ink settles pure white behind it.
 *
 * WHY THE DRAW AND THE DOT ARE VIEWS. Animating `strokeDashoffset`/`cy`
 * through `useAnimatedProps` once did not move on a real release build: the
 * phone showed the finished mark for the whole splash, while View-style
 * animation on the same clock worked. So the stroke is revealed by an
 * `overflow: 'hidden'` window whose width grows across the ink's span, and the
 * dot is a round View that falls. The clip is a vertical edge rather than a
 * true trim, which reads as drawing because the stroke advances monotonically
 * in x.
 *
 * THE SHIMMER is the one SVG prop animated here (a gradient `Rect`'s `x`, on
 * the UI thread), masked to the stroke so it never reaches the field. It is
 * fail-safe: the final white ink is a second, static SVG whose opacity is a
 * View style, so if the band's prop did not animate on some device the mark
 * would still end white, just without the glint. The band is not masked to the
 * dot: the dot is white from landing, so the light would be invisible on it.
 *
 * On Android 12+ the native splash draws the stroke (in `DRAW_INK`) and the
 * dot itself, from the same geometry (`plugins/withAnimatedSplashMark.js`),
 * and `AnimatedSplash` starts this at `MARK_DRAWN`, so the mark is never erased
 * and drawn again. Anywhere else the native splash shows an undrawn mark and
 * this draws it all.
 *
 * The numbers all come from `assets/brand/wave-mark.json`, written by
 * `infra/art/render-splash-mark.py`. Edit the geometry there and re-run it.
 */
import { View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Mask, Path, Rect, Stop } from 'react-native-svg';
import Animated, {
  useAnimatedProps,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';

import {
  BAND_FROM,
  BAND_TILT,
  BAND_W,
  DOT_END,
  DOT_START,
  DRAW_END,
  bandX,
  sweepAt,
  whiteness,
} from '@/lib/waveMarkSweep';
import GEOM from '../../assets/brand/wave-mark.json';

/** The mark's final colour, matching the `INK` the renderer bakes into the PNG.
    White, because the field under it is the brand blue — see `SPLASH_BG` in
    `AnimatedSplash.tsx`, which this has to be legible on and must move with. */
const INK = '#FFFFFF';
/** The ink while the mark draws: a pale tint of `INK`. The native vector draws
    its stroke in this too (plugins/withAnimatedSplashMark.js), so the handoff
    cannot flash. */
export const DRAW_INK = '#B9D6F3';

/** Where the mark is whole (stroke drawn, dot landed) and only the shimmer is
    to come: the frame Android 12's native splash ends on, which `AnimatedSplash`
    starts from there (see plugins/withAnimatedSplashMark.js). */
export const MARK_DRAWN = DOT_END;

/** The dot's path, shared with the native splash: [fraction, dx, dy] in canvas units from rest. */
const POP_KEYS: readonly (readonly number[])[] = GEOM.dotPop.keyframes;
const POP_EASE: readonly string[] = GEOM.dotPop.ease;

const AnimatedRect = Animated.createAnimatedComponent(Rect);

const POINTS: readonly (readonly number[])[] = GEOM.points;

/** The resting path, in the geometry's own coordinates. */
const D =
  `M${POINTS[0][0]} ${POINTS[0][1]} ` +
  `Q${POINTS[1][0]} ${POINTS[1][1]} ${POINTS[2][0]} ${POINTS[2][1]} ` +
  `Q${POINTS[3][0]} ${POINTS[3][1]} ${POINTS[4][0]} ${POINTS[4][1]} ` +
  `Q${POINTS[5][0]} ${POINTS[5][1]} ${POINTS[6][0]} ${POINTS[6][1]}`;

/**
 * The placement the renderer uses, in the order it applies it: scale and centre
 * the ink, lean it, then put the bounds back where the lean walked them off
 * centre. SVG measures rotation clockwise; Figma's field, and the renderer, are
 * counter-clockwise.
 */
const TRANSFORM =
  `translate(${GEOM.derived.recentre[0]} ${GEOM.derived.recentre[1]}) ` +
  `rotate(${-GEOM.tiltDeg} ${GEOM.canvas / 2} ${GEOM.canvas / 2}) ` +
  `translate(${GEOM.derived.translate[0]} ${GEOM.derived.translate[1]}) ` +
  `scale(${GEOM.derived.scale})`;

/**
 * The same transform, in arithmetic.
 *
 * The Views have to sit where the SVG will actually paint the ink, and the only
 * way to know that is to apply the transform by hand. It is the one piece of
 * duplication here, and it is why the string above and the function below have
 * to be changed together.
 */
function place(point: readonly number[]): readonly number[] {
  const d = GEOM.derived;
  const c = GEOM.canvas;
  const t = (-GEOM.tiltDeg * Math.PI) / 180;
  const sx = point[0] * d.scale + d.translate[0];
  const sy = point[1] * d.scale + d.translate[1];
  const dx = sx - c / 2;
  const dy = sy - c / 2;
  return [
    c / 2 + dx * Math.cos(t) - dy * Math.sin(t) + d.recentre[0],
    c / 2 + dx * Math.sin(t) + dy * Math.cos(t) + d.recentre[1],
  ];
}

const PLACED: readonly (readonly number[])[] = GEOM.derived.polyline.map(place);
const HALF_STROKE = (GEOM.strokeWidth * GEOM.derived.scale) / 2;

/** The ink's own span in x, so the reveal starts where the stroke starts and
    finishes where it finishes, rather than crossing empty canvas at either end. */
const INK_X0 = Math.min(...PLACED.map((p) => p[0])) - HALF_STROKE;
const INK_X1 = Math.max(...PLACED.map((p) => p[0])) + HALF_STROKE;

const DOT = place([GEOM.dot.cx, GEOM.dot.cy]);
const DOT_R = GEOM.dot.r * GEOM.derived.scale;

export function WaveMark({
  size,
  progress,
}: {
  /** Drawn width. The mark is square, so this is both dimensions. */
  size: number;
  /** 0 to 1, one pass of the whole sequence. Held at 0 nothing is drawn yet. */
  progress: SharedValue<number>;
}) {
  // Canvas units to pixels. Every number above is in the geometry's own canvas;
  // everything laid out below is in pixels.
  const k = size / GEOM.canvas;

  // Beat one: the clip window widens across the ink's span.
  //
  // Eased at both ends rather than only at the finish. The cubic ease-out this
  // inherited from the dash-offset version put 65% of the travel into the first
  // 117ms, which is not a pen drawing a line, it is a line appearing; nobody
  // caught it because nobody had seen this animation run. A hand starts, covers
  // the distance, and settles.
  const clipStyle = useAnimatedStyle(() => {
    const f = Math.min(1, Math.max(0, progress.value / DRAW_END));
    const eased = f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2;
    return { width: (INK_X0 + (INK_X1 - INK_X0) * eased) * k };
  });

  // Beat two: the dot flicks up off the end of the stroke, arcs and lands with a
  // little spring — the same keyframes the native splash plays (GEOM.dotPop).
  const dotStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const first = POP_KEYS[0]!;
    if (t < DOT_START) {
      return {
        opacity: 0,
        transform: [{ translateX: first[1]! * k }, { translateY: first[2]! * k }],
      };
    }
    const u = Math.min(1, (t - DOT_START) / (DOT_END - DOT_START));
    let i = 1;
    while (i < POP_KEYS.length - 1 && u > POP_KEYS[i]![0]!) i++;
    const a = POP_KEYS[i - 1]!;
    const b = POP_KEYS[i]!;
    const local = b[0]! > a[0]! ? (u - a[0]!) / (b[0]! - a[0]!) : 1;
    const e = POP_EASE[i - 1] === 'in' ? local * local : 1 - (1 - local) * (1 - local);
    return {
      opacity: 1,
      transform: [
        { translateX: (a[1]! + (b[1]! - a[1]!) * e) * k },
        { translateY: (a[2]! + (b[2]! - a[2]!) * e) * k },
      ],
    };
  });

  // Beat three: the band sweeps through the ink (UI thread), and the white ink
  // settles in behind it.
  const bandProps = useAnimatedProps(() => ({ x: bandX(sweepAt(progress.value)) }));
  const whiteStyle = useAnimatedStyle(() => ({
    opacity: whiteness(sweepAt(progress.value)),
  }));

  return (
    <View style={{ width: size, height: size }}>
      {/* The clip window. The SVG inside keeps its full width and is pinned to
          the left, so narrowing the window uncovers the mark rather than
          squashing it. */}
      <Animated.View style={[{ height: size, overflow: 'hidden' }, clipStyle]}>
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${GEOM.canvas} ${GEOM.canvas}`}
          style={{ position: 'absolute', left: 0, top: 0 }}
        >
          <Defs>
            <LinearGradient id="band" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
              <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={1} />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
            </LinearGradient>
            {/* The ink, in the geometry's own units (the mask is used inside
                the transformed group below). Nothing outside it takes light. */}
            <Mask id="ink" maskUnits="userSpaceOnUse" x={-40} y={-40} width={160} height={160}>
              <Path
                d={D}
                stroke="#FFFFFF"
                strokeWidth={GEOM.strokeWidth}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Mask>
          </Defs>
          <G transform={TRANSFORM}>
            <Path
              d={D}
              stroke={DRAW_INK}
              strokeWidth={GEOM.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <G mask="url(#ink)">
              <G transform={`rotate(${BAND_TILT} 36 36)`}>
                <AnimatedRect
                  animatedProps={bandProps}
                  x={BAND_FROM}
                  y={-60}
                  width={BAND_W}
                  height={200}
                  fill="url(#band)"
                />
              </G>
            </G>
          </G>
        </Svg>
        <Animated.View
          pointerEvents="none"
          style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, whiteStyle]}
        >
          <Svg width={size} height={size} viewBox={`0 0 ${GEOM.canvas} ${GEOM.canvas}`}>
            <Path
              d={D}
              transform={TRANSFORM}
              stroke={INK}
              strokeWidth={GEOM.strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* The dot is a View rather than part of the SVG, because it has to fall
          after the clip has already passed the place it lands. */}
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: (DOT[0] - DOT_R) * k,
            top: (DOT[1] - DOT_R) * k,
            width: DOT_R * 2 * k,
            height: DOT_R * 2 * k,
            borderRadius: DOT_R * k,
            backgroundColor: INK,
          },
          dotStyle,
        ]}
      />
    </View>
  );
}
