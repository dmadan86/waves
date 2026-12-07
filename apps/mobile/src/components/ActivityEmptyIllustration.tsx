/**
 * The picture above an empty Activity feed: a soft cloud, a receipt with three
 * blank lines on it, and a bell in a round badge at its corner, with a small
 * "ring" mark above. It says "updates about bills land here" before the
 * sentence under it is read.
 *
 * Vector, drawn from theme colours only (no raster, no fixed hex), so it follows
 * light and dark mode the way `BackupIllustration` does. Purely decorative:
 * hidden from screen readers, since the title and body below carry the meaning.
 */

import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect } from 'react-native-svg';

import { useTheme } from '@waves/ui';

const VIEW_W = 240;
const VIEW_H = 180;

export function ActivityEmptyIllustration({ height = 180 }: { height?: number }) {
  const theme = useTheme();
  const brand = theme.color.brand;
  const cloud = theme.color.brandSoft;
  const paper = theme.color.surface;
  const line = theme.color.border;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: '100%', height, alignItems: 'center' }}
    >
      <Svg width={(height * VIEW_W) / VIEW_H} height={height} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}>
        {/* The soft cloud behind everything. */}
        <G fill={cloud}>
          <Rect x={18} y={58} width={204} height={102} rx={51} />
        </G>

        {/* The receipt, tilted a touch, with a torn (scalloped) foot. */}
        <G transform="translate(120, 92) rotate(-4)">
          <Path
            d={
              'M-44,-70 Q-44,-76 -38,-76 L38,-76 Q44,-76 44,-70 L44,58 ' +
              'Q38,66 33,58 Q27,66 22,58 Q16,66 11,58 Q5,66 0,58 Q-5,66 -11,58 ' +
              'Q-16,66 -22,58 Q-27,66 -33,58 Q-38,66 -44,58 Z'
            }
            fill={paper}
            stroke={brand}
            strokeOpacity={0.55}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          {[-44, -20, 4].map((y) => (
            <G key={y}>
              <Circle cx={-26} cy={y} r={5} fill={brand} opacity={0.55} />
              <Rect x={-14} y={y - 4} width={44} height={8} rx={4} fill={line} />
            </G>
          ))}
        </G>

        {/* The bell, in a round badge over the receipt's lower-right corner. */}
        <G transform="translate(168, 128)">
          <Circle r={30} fill={paper} />
          <Circle r={24} fill={cloud} />
          <Path
            d="M-10,6 L-10,-3 Q-10,-13 0,-13 Q10,-13 10,-3 L10,6 L13,9 L-13,9 Z"
            fill="none"
            stroke={brand}
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Path
            d="M-4,12 Q0,17 4,12"
            fill="none"
            stroke={brand}
            strokeWidth={3}
            strokeLinecap="round"
          />
          <Line
            x1={0}
            y1={-13}
            x2={0}
            y2={-16}
            stroke={brand}
            strokeWidth={3}
            strokeLinecap="round"
          />
        </G>

        {/* The "ring" marks above the receipt's top-right corner. */}
        <G stroke={brand} strokeWidth={3.5} strokeLinecap="round">
          <Line x1={172} y1={6} x2={174} y2={18} />
          <Line x1={190} y1={14} x2={182} y2={23} />
          <Line x1={198} y1={32} x2={187} y2={32} />
        </G>
      </Svg>
    </View>
  );
}
