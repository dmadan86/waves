/** A section header that folds: title, count, total and a chevron, one button with expanded state. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, View } from 'react-native';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

export function FoldHeader({
  title,
  total,
  totalColor,
  open,
  onToggle,
  icon,
  tint,
  card = false,
}: {
  /** Leading glyph tile (Money out / Money in / Paid), tinted by `tint`, glyph in `totalColor`. */
  icon?: keyof typeof Ionicons.glyphMap;
  tint?: string;
  /** Folded sections read as their own bordered row. */
  card?: boolean;
  title: string;
  total?: string;
  totalColor?: string;
  open: boolean;
  onToggle: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={total ? `${title}, ${total}` : title}
      accessibilityState={{ expanded: open }}
      onPress={onToggle}
      hitSlop={6}
      style={{
        minHeight: card ? 48 : 32,
        justifyContent: 'center',
        ...(card
          ? {
              paddingHorizontal: theme.spacing.sm,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.color.border,
              backgroundColor: theme.color.surface,
            }
          : null),
      }}
    >
      <Row style={{ alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm }}>
        <Row style={{ alignItems: 'center', gap: theme.spacing.sm, flexShrink: 1 }}>
          {icon ? (
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: theme.radius.sm,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: tint,
              }}
            >
              <Ionicons name={icon} size={iconSize.sm} color={totalColor ?? theme.color.brand} />
            </View>
          ) : null}
          <Text
            variant="heading"
            style={{ flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '700' }}
          >
            {title}
          </Text>
        </Row>
        <Row style={{ alignItems: 'center', gap: 4 }}>
          {total ? (
            <Text
              variant="caption"
              style={{ fontWeight: '700', color: totalColor ?? theme.color.text }}
            >
              {total}
            </Text>
          ) : null}
          <Ionicons
            name={open ? 'chevron-down' : directionalIcon('chevron-forward')}
            size={iconSize.sm}
            color={theme.color.textMuted}
          />
        </Row>
      </Row>
    </Pressable>
  );
}
