/** A service drawn as its app icon: a rounded tile with the brand's mark, or a plain line icon. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { useTheme } from '@waves/ui';

import { BRAND_MARKS, type BrandKey } from '@/lib/recurringPayments/brandMarks';
import type { ArtKey, ServiceMark } from '@/lib/recurringPayments/marks';

/** Wordmarks are wide and thin, so they fill more of the tile than a symbol does. */
const WIDE: ReadonlySet<BrandKey> = new Set([
  'primevideo',
  'amazonprime',
  'zomato',
  'uber',
  'appletv',
  'hbo',
  'youtubetv',
  'starz',
  'foxtel',
  'walmart',
  'grubhub',
  'garmin',
  'discover',
  'coinbase',
  'ford',
  'skillshare',
  'allegro',
]);

const corner = (size: number): number => size * 0.28;

function Art({ art, size }: { art: ArtKey; size: number }) {
  if (art === 'jiohotstar')
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Defs>
          <LinearGradient id="hs" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#00A8FF" />
            <Stop offset="0.55" stopColor="#7A28F0" />
            <Stop offset="1" stopColor="#FF0A6C" />
          </LinearGradient>
        </Defs>
        <Rect width="48" height="48" fill="url(#hs)" />
        <Path
          d="M40 9 27.6 22.2 39 26l-11.6.8L31 36l-6-6.6L22 41l-1.4-12.2L12 33l6.4-7.4L8 21l11.6.4L18 12l5.2 7z"
          fill="#FFFFFF"
        />
      </Svg>
    );
  if (art === 'googleone')
    return (
      <Svg width={size} height={size} viewBox="0 0 48 48">
        <Rect width="48" height="48" fill="#FFFFFF" />
        <Path d="M15 21 27 12" stroke="#FBBC04" strokeWidth={8} strokeLinecap="round" />
        <Path d="M28 27V36" stroke="#34A853" strokeWidth={8} strokeLinecap="round" />
        <Path d="M28 18V31" stroke="#4285F4" strokeWidth={8} />
        <Path d="M28 12V17" stroke="#EA4335" strokeWidth={8} strokeLinecap="round" />
      </Svg>
    );
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Rect width="48" height="48" fill="#FFFFFF" />
      <Path d="M12 12h11v11H12z" fill="#F25022" />
      <Path d="M25 12h11v11H25z" fill="#7FBA00" />
      <Path d="M12 25h11v11H12z" fill="#00A4EF" />
      <Path d="M25 25h11v11H25z" fill="#FFB900" />
    </Svg>
  );
}

/** A lettermark is a picture of a logo, so it is drawn: it stays inside its tile at any font size. */
function Letters({ text, color, size }: { text: string; color: string; size: number }) {
  const length = [...text].length;
  const font = size * (length > 3 ? 0.25 : length > 2 ? 0.32 : 0.42);
  return (
    <Svg width={size} height={size}>
      <SvgText
        x={size / 2}
        y={size / 2 + font * 0.35}
        fontSize={font}
        fontWeight="800"
        fill={color}
        textAnchor="middle"
      >
        {text}
      </SvgText>
    </Svg>
  );
}

export function ServiceLogo({ mark, size = 56 }: { mark: ServiceMark; size?: number }) {
  const theme = useTheme();
  const background =
    mark.kind === 'brand'
      ? BRAND_MARKS[mark.brand].bg
      : mark.kind === 'text'
        ? mark.bg
        : theme.color.surfaceMuted;
  return (
    <View
      // The name is always written beside or under the tile.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: corner(size),
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: background,
        // White tiles need an edge on a white card, black ones on a black page.
        borderWidth: mark.kind === 'icon' ? 0 : 1,
        borderColor: theme.color.border,
      }}
    >
      {mark.kind === 'brand' ? (
        <Svg
          width={size * (WIDE.has(mark.brand) ? 0.8 : 0.58)}
          height={size * (WIDE.has(mark.brand) ? 0.8 : 0.58)}
          viewBox="0 0 24 24"
        >
          <Path d={BRAND_MARKS[mark.brand].path} fill={BRAND_MARKS[mark.brand].fg} />
        </Svg>
      ) : mark.kind === 'text' ? (
        <Letters text={mark.text} color={mark.fg} size={size} />
      ) : mark.kind === 'art' ? (
        <Art art={mark.art} size={size} />
      ) : (
        <Ionicons
          name={mark.icon as keyof typeof Ionicons.glyphMap}
          size={Math.round(size * 0.46)}
          color={theme.color.text}
        />
      )}
    </View>
  );
}
