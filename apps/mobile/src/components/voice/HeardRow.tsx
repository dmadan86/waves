/** "What you said" with the words and a pencil that takes them back to be corrected. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

export function HeardRow({
  label,
  text,
  onEdit,
  editLabel,
}: {
  label: string;
  text: string;
  onEdit?: () => void;
  editLabel: string;
}) {
  const theme = useTheme();
  if (!text.trim()) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        paddingBottom: theme.spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: theme.color.border,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text variant="caption" tone="muted">
          {label}
        </Text>
        <Text style={{ fontWeight: '600' }}>{text}</Text>
      </View>
      {onEdit ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${editLabel}: ${text}`}
          hitSlop={10}
          onPress={onEdit}
        >
          <Ionicons name="create-outline" size={iconSize.md} color={theme.color.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}
