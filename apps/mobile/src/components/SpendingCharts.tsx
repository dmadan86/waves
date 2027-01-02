/**
 * The three pictures on the Spending screen: the sparkline under the total, the
 * donut of where it went, and the month-by-month columns.
 *
 * All three draw figures they are handed — already one currency, already the
 * ledger's own totals — and only decide how they look. The arithmetic of
 * ticks, slices and curves is `lib/spendingChart`, where it is tested.
 */

import { useEffect, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  FadeIn,
  useAnimatedProps,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';

import { Text, useTheme } from '@waves/ui';

import { EASE_IN_OUT } from '@/lib/anim';
import {
  arcPath,
  compactNumber,
  niceTicks,
  smoothPath,
  type DonutSlice,
} from '@/lib/spendingChart';

/** A soft purple area under a smooth line; the last point wears a dot. */
export function Sparkline({ values, height = 64 }: { values: readonly number[]; height?: number }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const dot = 5;
  const largest = Math.max(...values, 1);
  const usable = height - dot * 2 - 4;
  const points =
    width > 0 && values.length > 1
      ? values.map((value, index) => ({
          x: dot + (index / (values.length - 1)) * (width - dot * 2),
          y: dot + 2 + usable - (value / largest) * usable,
        }))
      : [];
  const line = smoothPath(points, height);
  const last = points[points.length - 1];
  return (
    <View
      onLayout={onLayout}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height }}
    >
      {last ? (
        <Svg width={width} height={height}>
          <Defs>
            <LinearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={theme.color.brand} stopOpacity={0.28} />
              <Stop offset="1" stopColor={theme.color.brand} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path
            d={`${line} L ${last.x} ${height} L ${points[0]!.x} ${height} Z`}
            fill="url(#spark)"
          />
          <Path
            d={line}
            stroke={theme.color.brand}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
          />
          <Circle cx={last.x} cy={last.y} r={dot} fill={theme.color.brand} />
        </Svg>
      ) : null}
    </View>
  );
}

/** Slice colours by rank, as the mockup has them; everything else is the grey. */
export const RANK_COLORS = ['#6E9BF0', '#F7C58F', '#F29494', '#9D8CF2', '#7DD3E8'] as const;
export const REST_COLOR = '#D5D8E0';

export interface DonutPart {
  key: string;
  /** A theme tint's ink, or null for the "everything else" slice. */
  color: string | null;
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const SWEEP_MS = 700;

/** A slice drawn as the ring's sweep passes over it, clockwise from the top. */
function SweptArc({
  d,
  r,
  start,
  end,
  sweep,
  color,
  strokeWidth,
}: {
  d: string;
  r: number;
  start: number;
  end: number;
  /** The angle the sweep has reached, in radians. */
  sweep: SharedValue<number>;
  color: string;
  strokeWidth: number;
}) {
  const props = useAnimatedProps(() => {
    const drawn = Math.min(Math.max(sweep.get() - start, 0), end - start) * r;
    return { strokeDasharray: [drawn, Math.PI * 4 * r] };
  });
  return (
    <AnimatedPath
      d={d}
      stroke={color}
      strokeWidth={strokeWidth}
      fill="none"
      animatedProps={props}
    />
  );
}

/** A ring of slices with the total in the middle and a percentage on each big one. */
export function Donut({
  slices,
  centre,
  caption,
  size = 150,
  sweep = false,
}: {
  slices: readonly DonutSlice<DonutPart>[];
  centre: string;
  caption: string;
  size?: number;
  /** Draw the ring round once as it mounts. The caller leaves it off for reduced motion. */
  sweep?: boolean;
}) {
  const reached = useSharedValue(sweep ? 0 : Math.PI * 2);
  useEffect(() => {
    if (sweep) reached.set(withTiming(Math.PI * 2, { duration: SWEEP_MS, easing: EASE_IN_OUT }));
  }, [sweep, reached]);
  const stroke = size * 0.27;
  const r = (size - stroke) / 2;
  const c = size / 2;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size }}
    >
      <Svg width={size} height={size}>
        {slices.map(({ item, start, end }) => {
          const color = item.color ?? REST_COLOR;
          const whole = end - start >= Math.PI * 2 - 0.001;
          if (sweep)
            return (
              <SweptArc
                key={item.key}
                // An arc cannot end where it starts, so a whole ring stops a hair short.
                d={arcPath(c, c, r, start, whole ? start + Math.PI * 2 - 0.001 : end)}
                r={r}
                start={start}
                end={end}
                sweep={reached}
                color={color}
                strokeWidth={stroke}
              />
            );
          return whole ? (
            <Circle
              key={item.key}
              cx={c}
              cy={c}
              r={r}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
            />
          ) : (
            <Path
              key={item.key}
              d={arcPath(c, c, r, start, end)}
              stroke={color}
              strokeWidth={stroke}
              fill="none"
            />
          );
        })}
      </Svg>
      {slices.map(({ item, start, end, percent }) => {
        // Under 8% the arc is narrower than its label, so the 7% and 4% ones overlapped
        // each other; the legend beside the ring still names them.
        if (percent < 8 || item.color === null) return null;
        const mid = (start + end) / 2;
        return (
          <Animated.View
            key={item.key}
            // Each label shows once the sweep has coloured the slice under it.
            entering={
              sweep
                ? FadeIn.duration(180).delay(SWEEP_MS * (0.4 + (0.5 * mid) / (Math.PI * 2)))
                : undefined
            }
            style={{
              position: 'absolute',
              width: 34,
              left: c + r * Math.sin(mid) - 17,
              top: c - r * Math.cos(mid) - 8,
            }}
          >
            <Text
              variant="micro"
              style={{ textAlign: 'center', fontWeight: '700', color: '#2A2F4F' }}
            >
              {`${percent}%`}
            </Text>
          </Animated.View>
        );
      })}
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {/* Kept inside the hole: a long total shrinks instead of covering the slice labels. */}
        <Text
          variant="heading"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          style={{ fontWeight: '800', maxWidth: size - stroke * 2 - 8, textAlign: 'center' }}
        >
          {centre}
        </Text>
        <Text variant="micro" tone="muted">
          {caption}
        </Text>
      </View>
    </View>
  );
}

export interface MonthBar {
  key: string;
  label: string;
  value: number;
  /** The accessible description, "Sep: ₹112,009.92". */
  description: string;
}

/**
 * Columns with a ₹ axis, a figure above each and the month underneath. The
 * selected month is the deep purple one; tapping another selects it.
 */
export function MonthBars({
  data,
  selected,
  onSelect,
  symbol,
  plotHeight = 150,
}: {
  data: readonly MonthBar[];
  selected: string;
  onSelect: (key: string) => void;
  symbol: string;
  plotHeight?: number;
}) {
  const theme = useTheme();
  const largest = data.reduce((max, bar) => Math.max(max, bar.value), 0);
  const ticks = niceTicks(largest);
  const top = ticks[ticks.length - 1] ?? 1;
  const headroom = 20;
  return (
    <View>
      <View style={{ flexDirection: 'row' }}>
        <View style={{ width: 46, height: plotHeight + headroom }}>
          {ticks.map((tick) => (
            <Text
              key={tick}
              variant="micro"
              tone="muted"
              style={{
                position: 'absolute',
                left: 0,
                top: headroom + plotHeight - (tick / top) * plotHeight - 8,
              }}
            >
              {tick === 0 ? '0' : `${symbol}${compactNumber(tick)}`}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1, height: plotHeight + headroom }}>
          {ticks.map((tick) => (
            <View
              key={tick}
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                top: headroom + plotHeight - (tick / top) * plotHeight,
                height: 1,
                backgroundColor: theme.color.border,
                opacity: 0.6,
              }}
            />
          ))}
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
            {data.map((bar) => {
              const active = bar.key === selected;
              const barHeight = Math.max((bar.value / top) * plotHeight, bar.value > 0 ? 4 : 0);
              return (
                <Pressable
                  key={bar.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={bar.description}
                  onPress={() => onSelect(bar.key)}
                  style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}
                >
                  <Text
                    variant="micro"
                    numberOfLines={1}
                    style={{
                      marginBottom: 3,
                      fontWeight: active ? '800' : '500',
                      color: active ? theme.color.brandPressed : theme.color.textMuted,
                    }}
                  >
                    {bar.value > 0 && (data.length <= 6 || active)
                      ? `${symbol}${compactNumber(bar.value)}`
                      : ''}
                  </Text>
                  <View
                    style={{
                      width: '62%',
                      maxWidth: 36,
                      height: barHeight,
                      borderTopLeftRadius: 8,
                      borderTopRightRadius: 8,
                      backgroundColor: active ? theme.color.brandPressed : theme.color.brand,
                      opacity: active ? 1 : 0.35,
                    }}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
      <View style={{ flexDirection: 'row', marginStart: 46, marginTop: theme.spacing.xs }}>
        {data.map((bar) => (
          <Text
            key={bar.key}
            variant="micro"
            tone={bar.key === selected ? undefined : 'muted'}
            align="center"
            style={{ flex: 1, fontWeight: bar.key === selected ? '700' : '400' }}
          >
            {bar.label}
          </Text>
        ))}
      </View>
    </View>
  );
}
