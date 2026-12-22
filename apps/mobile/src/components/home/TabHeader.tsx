/** The round icon button at the end of a bottom-bar tab's header. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, useTheme } from '@waves/ui';

/** A 40dp round button with a hairline: bell, ⋮, search. `dot` marks news. */
export function TabIconButton({
  icon,
  label,
  onPress,
  dot = false,
  buttonRef,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  dot?: boolean;
  buttonRef?: React.RefObject<View | null>;
}) {
  const theme = useTheme();
  return (
    <Pressable
      ref={buttonRef}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.surface,
        borderWidth: 1,
        borderColor: theme.color.border,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={iconSize.lg} color={theme.color.text} />
      {dot ? (
        <View
          style={{
            position: 'absolute',
            top: 8,
            end: 9,
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: theme.color.negative,
          }}
        />
      ) : null}
    </Pressable>
  );
}
