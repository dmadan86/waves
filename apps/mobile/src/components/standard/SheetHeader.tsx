/**
 * The one sheet header: a soft brand icon tile, a bold title and one muted line under it.
 * Every editor / picker sheet that opens with an icon uses this, not its own row.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { iconSize, Text, useTheme } from '@waves/ui';

export function SheetHeader({
  icon,
  title,
  subtitle,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.md }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: theme.radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.brandSoft,
        }}
      >
        <Ionicons name={icon} size={iconSize.lg} color={theme.color.brand} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="title" accessibilityRole="header" style={{ fontWeight: '700' }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
