/**
 * The one checkbox: a 22dp rounded square, brand-filled with a white tick when on, a hairline
 * outline when off. Only draws the box; the row or caller owns the press (so it sits inside a
 * pressable row without nesting one), unless `onPress` is given.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';
import { hapticToggle, iconSize, useTheme } from '@waves/ui';

export function Checkbox({
  checked,
  onPress,
  accessibilityLabel,
}: {
  checked: boolean;
  /** Makes the box itself the tap target (a standalone box with a 44dp hit area). */
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const box = (
    <View
      style={{
        width: 22,
        height: 22,
        borderRadius: theme.radius.sm - 2,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1.5,
        borderColor: checked ? theme.color.brand : theme.color.textFaint,
        backgroundColor: checked ? theme.color.brand : 'transparent',
      }}
    >
      {checked ? (
        <Ionicons name="checkmark" size={iconSize.sm} color={theme.color.onBrand} />
      ) : null}
    </View>
  );
  if (!onPress) return box;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={accessibilityLabel}
      hitSlop={12}
      onPress={() => {
        hapticToggle();
        onPress();
      }}
    >
      {box}
    </Pressable>
  );
}
