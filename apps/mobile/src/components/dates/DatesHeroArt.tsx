/** The "Your dates" hero picture: a calendar with a heart, a gift and a plant, drawn from the theme. */

import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTheme } from '@waves/ui';

export function DatesHeroArt({ size = 120 }: { size?: number }) {
  const theme = useTheme();
  const { coral, peach, lilac, mint } = theme.tint;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityElementsHidden>
      <Rect x="40" y="16" width="64" height="72" rx="8" fill={lilac.bg} />
      <Rect x="34" y="12" width="64" height="72" rx="8" fill={theme.color.surface} />
      <Path d="M34 20a8 8 0 0 1 8-8h48a8 8 0 0 1 8 8v10H34z" fill={coral.ink} />
      <Rect x="46" y="6" width="5" height="14" rx="2.5" fill={lilac.ink} />
      <Rect x="81" y="6" width="5" height="14" rx="2.5" fill={lilac.ink} />
      <G fill={lilac.bg}>
        {[0, 1, 2].map((r) =>
          [0, 1, 2, 3].map((c) => (
            <Rect key={`${r}${c}`} x={42 + c * 13} y={38 + r * 12} width="10" height="9" rx="2" />
          )),
        )}
      </G>
      <Rect x="68" y="50" width="12" height="11" rx="3" fill={coral.ink} />
      <Path
        d="M74 58l-4-3.5a1.8 1.8 0 0 1 2.6-2.4l1.4 1.2 1.4-1.2a1.8 1.8 0 0 1 2.6 2.4z"
        fill={theme.color.surface}
      />
      <Rect x="48" y="78" width="40" height="30" rx="4" fill={peach.bg} />
      <Rect x="48" y="78" width="40" height="9" rx="3" fill={peach.ink} />
      <Rect x="65" y="78" width="6" height="30" fill={coral.ink} />
      <Circle cx="68" cy="75" r="5" fill="none" stroke={coral.ink} strokeWidth="3" />
      <Rect x="14" y="92" width="22" height="16" rx="4" fill={lilac.bg} />
      <Path
        d="M25 92c-10-4-12-18-8-26 8 2 12 12 8 26zM25 92c4-12 10-18 18-20 2 8-6 18-18 20z"
        fill={mint.ink}
      />
    </Svg>
  );
}
