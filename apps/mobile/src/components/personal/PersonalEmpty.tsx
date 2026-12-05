/**
 * The one empty state of Personal (Budgets, Loans, Recurring, Investments, Rentals, Vehicles,
 * Transactions, Reports): the same picture, a title without a full stop, one muted line, then the
 * one add button full width. The screen hides its header + while this shows, so there is a single
 * add control. Theme colours only.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, View } from 'react-native';

import { Button, Text, useTheme } from '@waves/ui';

import { EMPTY_ART_RATIO, GROUP_EMPTY_ART } from '@/components/EmptyStateCta';

const ART_WIDTH = 120;

export function PersonalEmpty({
  title,
  body,
  action,
  onAction,
  secondary,
  fill = false,
  icon,
}: {
  title: string;
  body?: string;
  /** The add button's label (verb + noun). Omit for a read-only space. */
  action?: string;
  onAction?: () => void;
  /** A quieter second way in: a text link under the button. */
  secondary?: { label: string; onPress: () => void };
  /** Centre in the free height of the screen instead of sitting under the header. */
  fill?: boolean;
  /** A line icon in place of the picture (the Home period views). */
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingTop: theme.spacing.xl,
        paddingHorizontal: theme.spacing.lg,
        ...(fill ? { flex: 1, justifyContent: 'center', paddingBottom: theme.spacing.xl } : null),
      }}
    >
      {icon ? (
        // Same soft tile as the Big Bills empty state, so empty screens look alike.
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            width: 64,
            height: 64,
            borderRadius: 20,
            marginBottom: theme.spacing.xs,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.color.brandSoft,
          }}
        >
          <Ionicons name={icon} size={30} color={theme.color.brand} />
        </View>
      ) : (
        <Image
          source={GROUP_EMPTY_ART}
          resizeMode="contain"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{ width: ART_WIDTH, height: ART_WIDTH / EMPTY_ART_RATIO }}
        />
      )}
      <Text
        accessibilityRole="header"
        variant="heading"
        style={{ fontWeight: '800', textAlign: 'center' }}
      >
        {title.replace(/[.。]$/, '')}
      </Text>
      {body ? (
        <Text variant="body" tone="muted" style={{ textAlign: 'center', maxWidth: 320 }}>
          {body}
        </Text>
      ) : null}
      {action && onAction ? (
        <View style={{ width: '100%', maxWidth: 320, marginTop: theme.spacing.sm }}>
          <Button label={action} fullWidth onPress={onAction} />
        </View>
      ) : null}
      {secondary ? (
        <Button label={secondary.label} variant="ghost" onPress={secondary.onPress} />
      ) : null}
    </View>
  );
}
