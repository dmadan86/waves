/** Tell Waves' header: the title and, at the end, a restart icon (once there is a review) and a round close. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconButton, iconSize, Text, useTheme } from '@waves/ui';

function RoundButton({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  // The app's one round icon button: no custom pressed style, so no stray square after typing.
  return (
    <IconButton label={label} onPress={onPress} repeatable>
      <Ionicons name={icon} size={iconSize.md} color={theme.color.text} />
    </IconButton>
  );
}

export function TellHeader({
  title,
  onClose,
  closeLabel,
  onRestart,
  restartLabel,
}: {
  title: string;
  onClose: () => void;
  closeLabel: string;
  onRestart?: () => void;
  restartLabel: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingTop: insets.top + theme.spacing.sm,
        paddingBottom: theme.spacing.sm,
        paddingHorizontal: theme.spacing.lg,
      }}
    >
      <Text variant="heading" accessibilityRole="header" style={{ flex: 1 }}>
        {title}
      </Text>
      {onRestart ? <RoundButton icon="refresh" label={restartLabel} onPress={onRestart} /> : null}
      <RoundButton icon="close" label={closeLabel} onPress={onClose} />
    </View>
  );
}
