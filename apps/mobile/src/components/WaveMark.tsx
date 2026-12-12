/**
 * The Waves mark with one shimmer through it.
 *
 * The W and its dot rest in `INK`, a near-white blue-white (pure white would
 * hide a white band). The shimmer is a narrow, soft, diagonal band of white
 * (an alpha falloff) that sweeps across once, masked to the W's shape so it
 * never touches the field, and the dot gets a small glint as the band passes
 * it. Nothing else moves. The native Android 12+ splash shows this same mark
 * static in the same ink (`plugins/withAnimatedSplashMark.js`), so there is no
 * draw-then-redraw at the handoff.
 *
 * `progress` is the sweep's linear time, 0 to 1, eased here by `sweepAt`. At 1
 * the band is clear of the mark, which is how the static `SplashField` uses it.
 * The band's prop and the dot's style both run on the UI thread.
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

import { BAND_FROM, BAND_TILT, BAND_W, bandX, glintAt, sweepAt } from '@/lib/waveMarkSweep';
import GEOM from '../../assets/brand/wave-mark.json';

/** The mark's resting colour, in the JS half and the native vector alike (a test pins them together). */
export const INK = '#E6F1FC';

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

/** The same transform, in arithmetic: the dot View has to sit where the SVG would paint it. */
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

const DOT = place([GEOM.dot.cx, GEOM.dot.cy]);
const DOT_R = GEOM.dot.r * GEOM.derived.scale;

/** The dot's x in the band's own (tilted) frame, so the glint fires as the band's centre crosses it. */
const DOT_BAND_X = (() => {
  const t = (BAND_TILT * Math.PI) / 180;
  return 36 + (GEOM.dot.cx - 36) * Math.cos(t) + (GEOM.dot.cy - 36) * Math.sin(t);
})();

export function WaveMark({
  size,
  progress,
}: {
  /** Drawn width. The mark is square, so this is both dimensions. */
  size: number;
  /** 0 to 1, one linear pass of the sweep. At 1 the mark is at rest. */
  progress: SharedValue<number>;
}) {
  const k = size / GEOM.canvas;

  const bandProps = useAnimatedProps(() => ({ x: bandX(sweepAt(progress.value)) }));

  // A tiny glint: the dot swells a touch and a white core fades up as the band crosses it.
  const dotStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + 0.25 * glintAt(sweepAt(progress.value), DOT_BAND_X) }],
  }));
  const dotGlow = useAnimatedStyle(() => ({
    opacity: glintAt(sweepAt(progress.value), DOT_BAND_X),
  }));

  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${GEOM.canvas} ${GEOM.canvas}`}>
        <Defs>
          <LinearGradient id="band" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
            <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={1} />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
          </LinearGradient>
          {/* The W, in the geometry's own units: nothing outside it takes light. */}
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
            stroke={INK}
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
      >
        <Animated.View
          style={[{ flex: 1, borderRadius: DOT_R * k, backgroundColor: '#FFFFFF' }, dotGlow]}
        />
      </Animated.View>
    </View>
  );
}
