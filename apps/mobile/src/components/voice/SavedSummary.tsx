/**
 * The one card a save ends in: a green check with a small burst (played once, still
 * under Reduce Motion), an "Added" pill, the amount large with its pencil, and one
 * line under it ("Cleaning · Personal") beside the category tile. Whatever the
 * caller puts below follows.
 */

import { useEffect, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Animated, Pressable, View } from 'react-native';

import { iconSize, Text, useTheme } from '@waves/ui';

import { useReducedMotion } from '@/lib/reducedMotion';

const CHECK = 56;

/** Three short rays off the check's top right; they pop once and stay. */
function Burst({ color, animated }: { color: string; animated: boolean }) {
  const [progress] = useState(() => new Animated.Value(animated ? 0 : 1));
  useEffect(() => {
    if (animated)
      Animated.spring(progress, { toValue: 1, friction: 6, useNativeDriver: true }).start();
  }, [animated, progress]);
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        top: CHECK / 2,
        left: '50%',
        opacity: progress,
        transform: [{ scale: progress }],
      }}
    >
      {[20, 45, 70].map((angle) => (
        <View
          key={angle}
          style={{
            position: 'absolute',
            width: 3,
            height: 9,
            borderRadius: 2,
            backgroundColor: color,
            transform: [{ rotate: `${angle}deg` }, { translateY: -(CHECK / 2 + 6) }],
          }}
        />
      ))}
    </Animated.View>
  );
}

export function SavedSummary({
  lead,
  amount,
  detail,
  categoryBadge,
  editLabel,
  onEdit,
  children,
}: {
  /** The pill under the check ("Added"). */
  lead?: string;
  amount: string;
  detail: string;
  /** The category tile before the detail line. */
  categoryBadge?: ReactNode;
  /** Screen-reader label for the pencil; omitted with `onEdit` when there is no pencil. */
  editLabel?: string;
  onEdit?: () => void;
  children?: ReactNode;
}) {
  const theme = useTheme();
  const animated = !useReducedMotion();
  const [pop] = useState(() => new Animated.Value(animated ? 0.6 : 1));
  useEffect(() => {
    if (animated) Animated.spring(pop, { toValue: 1, friction: 5, useNativeDriver: true }).start();
  }, [animated, pop]);
  // The palette has no green fill, so the money-green text colour is washed for the pill.
  const green = theme.color.incomeText;
  return (
    <View
      style={{
        alignItems: 'center',
        gap: theme.spacing.xs,
        padding: theme.spacing.lg,
        borderRadius: theme.radius.xxl,
        backgroundColor: theme.color.brandSoft,
        borderWidth: 1,
        borderColor: theme.color.border,
      }}
    >
      <View style={{ alignSelf: 'stretch', alignItems: 'center' }}>
        <Animated.View
          style={{
            width: CHECK,
            height: CHECK,
            borderRadius: CHECK / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: green,
            transform: [{ scale: pop }],
          }}
        >
          <Ionicons name="checkmark" size={iconSize.xl} color={theme.color.bg} />
        </Animated.View>
        <Burst color={green} animated={animated} />
      </View>
      {lead ? (
        <View
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.xs,
            borderRadius: theme.radius.pill,
            backgroundColor: `${green}26`,
          }}
        >
          <Text style={{ color: green, fontWeight: '800' }}>{lead}</Text>
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={{ fontSize: 36, lineHeight: 44, fontWeight: '800', flexShrink: 1 }}
        >
          {amount}
        </Text>
        {onEdit ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={editLabel}
            onPress={onEdit}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <Ionicons name="create-outline" size={iconSize.base} color={theme.color.brand} />
          </Pressable>
        ) : null}
      </View>
      {detail ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          {categoryBadge}
          <Text tone="muted" numberOfLines={2} style={{ flexShrink: 1 }}>
            {detail}
          </Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** A plain text button, 44 dp tall, for Undo and Add another; an optional icon leads it. */
export function TextAction({
  label,
  onPress,
  accessibilityLabel,
  disabled,
  muted,
  icon,
}: {
  label: string;
  onPress: () => void;
  accessibilityLabel?: string;
  disabled?: boolean;
  muted?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const theme = useTheme();
  const color = muted ? theme.color.textMuted : theme.color.brand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: 'row',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.md,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.5 : pressed ? 0.6 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={iconSize.base} color={color} /> : null}
      <Text style={{ color, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}
