/** The Home card every money topic shares: overlapping marks, a title, one muted line, a chevron. */

import type { ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import {
  AnimatedPressable,
  directionalIcon,
  iconSize,
  Text,
  usePressScale,
  useTheme,
} from '@waves/ui';

import { StandardCard } from '@/components/standard';

/** The size each mark is drawn at. */
export const HOME_MARK = 48;
/** How far each mark slides under the one after it. */
const OVERLAP = 16;

export function HomeLinkCard({
  testID,
  marks,
  title,
  line,
  onPress,
}: {
  testID: string;
  /** Up to three, first one at the start. */
  marks: readonly { readonly key: string; readonly node: ReactNode }[];
  title: string;
  line: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const { scaleStyle, handlers } = usePressScale();
  return (
    <AnimatedPressable
      {...handlers}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${line}`}
      onPress={onPress}
      style={scaleStyle}
    >
      <StandardCard>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
          }}
        >
          <View style={{ flexDirection: 'row' }}>
            {marks.map((mark, index) => (
              <View
                key={mark.key}
                style={{
                  marginStart: index === 0 ? 0 : -OVERLAP,
                  padding: 2,
                  borderRadius: HOME_MARK * 0.28 + 2,
                  // The card's own colour round each mark, so overlapping ones stay apart.
                  backgroundColor: theme.color.surface,
                }}
              >
                {mark.node}
              </View>
            ))}
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text variant="body" style={{ fontWeight: '600' }}>
              {title}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {line}
            </Text>
          </View>
          <Ionicons
            name={directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={theme.color.textMuted}
          />
        </View>
      </StandardCard>
    </AnimatedPressable>
  );
}
