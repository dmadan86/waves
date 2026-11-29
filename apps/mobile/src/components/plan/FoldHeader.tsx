/** A section header that folds: title, count, total and a chevron, one button with expanded state. */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable } from 'react-native';

import { directionalIcon, iconSize, Row, Text, useTheme } from '@waves/ui';

export function FoldHeader({
  title,
  total,
  totalColor,
  open,
  onToggle,
}: {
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
      style={{ minHeight: 32, justifyContent: 'center' }}
    >
      <Row style={{ alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm }}>
        <Text
          variant="heading"
          style={{ flexShrink: 1, fontSize: 17, lineHeight: 22, fontWeight: '700' }}
        >
          {title}
        </Text>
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
