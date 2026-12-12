import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { iconSize, Row, Text, useTheme } from '@waves/ui';

/** A soft-tinted summary tile (Total / Unpaid / Paid) with a round icon and a subtle corner wave. */
export function BillsStatCard({
  label,
  amount,
  count,
  icon,
  color,
  bg,
}: {
  label: string;
  amount: string;
  count: string;
  icon: 'document-text' | 'time' | 'checkmark';
  color: string;
  bg: string;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}, ${amount}, ${count}`}
      style={{
        flex: 1,
        minWidth: 0,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        backgroundColor: bg,
        gap: theme.spacing.xs,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          position: 'absolute',
          end: -24,
          bottom: -30,
          width: 80,
          height: 56,
          borderRadius: 40,
          backgroundColor: color,
          opacity: 0.12,
        }}
      />
      <Row style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: theme.radius.lg,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.surface,
          }}
        >
          <Ionicons name={icon} size={iconSize.sm} color={color} />
        </View>
        <Text
          variant="micro"
          numberOfLines={1}
          style={{ flexShrink: 1, color: theme.color.textMuted }}
        >
          {label}
        </Text>
      </Row>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={{ fontWeight: '800', color: theme.color.text }}
      >
        {amount}
      </Text>
      <Text variant="micro" numberOfLines={1} style={{ color: theme.color.textMuted }}>
        {count}
      </Text>
    </View>
  );
}
