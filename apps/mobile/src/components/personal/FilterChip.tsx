/** A removable pill naming a narrowing a list was opened with (Personal's and a household's ledger). */
import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { Text, useTheme } from '@waves/ui';

export function FilterChip({
  label,
  clearLabel,
  onClear,
}: {
  label: string;
  clearLabel: string;
  onClear: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${clearLabel}`}
      onPress={onClear}
      hitSlop={6}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        height: 30,
        paddingHorizontal: 12,
        borderRadius: 15,
        backgroundColor: theme.color.brandSoft,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontSize: 12, fontWeight: '600', color: theme.color.brand }}>{label}</Text>
      <Ionicons name="close" size={14} color={theme.color.brand} />
    </Pressable>
  );
}
