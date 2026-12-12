/** The balance band: a soft area between the cautious and the expected balance, day by day. */

import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { useTheme } from '@waves/ui';

import { bandGeometry } from '@/lib/forecast/chartPath';
import type { ChartPoint } from '@/lib/forecast/viewModel';

export function ForecastChart({
  points,
  lowestDate,
  height = 120,
  summary,
}: {
  points: readonly ChartPoint[];
  lowestDate: string;
  height?: number;
  /** Read out by a screen reader instead of the picture. */
  summary: string;
}) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const g = bandGeometry(points, width, height, lowestDate);
  return (
    <View
      testID="forecast-chart"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityRole="image"
      accessibilityLabel={summary}
      style={{ height }}
    >
      {g ? (
        <Svg width={width} height={height}>
          {g.zeroY !== null ? (
            <Line
              x1={0}
              x2={width}
              y1={g.zeroY}
              y2={g.zeroY}
              stroke={theme.color.border}
              strokeDasharray="3 3"
            />
          ) : null}
          <Path d={g.band} fill={theme.color.brand} fillOpacity={0.14} />
          <Path
            d={g.lowLine}
            stroke={theme.color.brand}
            strokeOpacity={0.35}
            strokeWidth={1}
            fill="none"
          />
          <Path
            d={g.expectedLine}
            stroke={theme.color.brand}
            strokeWidth={2}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {g.lowest ? (
            <Circle
              cx={g.lowest.x}
              cy={g.lowest.y}
              r={4}
              fill={theme.color.warning ?? theme.color.brand}
            />
          ) : null}
        </Svg>
      ) : null}
    </View>
  );
}
