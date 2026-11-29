/** A ring of coloured arcs with a centre slot: the Plan donut and the budget ring. */

import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { useTheme } from '@waves/ui';

export interface RingSegment {
  /** Any positive weight; arcs share the circle in proportion. */
  readonly value: number;
  readonly color: string;
}

export function Ring({
  segments,
  total,
  size = 112,
  stroke = 16,
  label,
  children,
}: {
  segments: readonly RingSegment[];
  /** The weight of a full circle; defaults to the segments' sum. */
  total?: number;
  size?: number;
  stroke?: number;
  /** The spoken summary: the arcs are not readable by a screen reader. */
  label: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const whole = total ?? segments.reduce((s, x) => s + x.value, 0);
  let offset = 0;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg
        width={size}
        height={size}
        style={{ position: 'absolute' }}
        importantForAccessibility="no"
      >
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={theme.color.border}
          strokeWidth={stroke}
          fill="none"
        />
        {whole > 0
          ? segments.map((s, i) => {
              const len = Math.min(c, (s.value / whole) * c);
              const el = (
                <Circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  stroke={s.color}
                  strokeWidth={stroke}
                  fill="none"
                  strokeDasharray={`${len} ${c - len}`}
                  strokeDashoffset={-offset}
                  rotation={-90}
                  origin={`${size / 2}, ${size / 2}`}
                />
              );
              offset += len;
              return el;
            })
          : null}
      </Svg>
      <View style={{ maxWidth: size - stroke * 2 - 4, alignItems: 'center' }}>{children}</View>
    </View>
  );
}
