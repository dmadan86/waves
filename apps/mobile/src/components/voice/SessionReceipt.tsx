/**
 * "All set." — shown only after the write has landed: an animated check, the
 * count and total, Undo where it can be taken back safely, and "Say another"
 * to carry on in the same session.
 */

import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect } from 'react';
import { View } from 'react-native';
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Button, iconSize, Text, useTheme } from '@waves/ui';

import { WavesCompanion } from '@/components/companion/WavesCompanion';
import { useReducedMotion } from '@/lib/reducedMotion';

export function SessionReceipt({
  title,
  summary,
  onUndo,
  undoLabel,
}: {
  title: string;
  summary: string;
  onUndo?: () => void;
  undoLabel: string;
}) {
  const theme = useTheme();
  const reduce = useReducedMotion();
  const check = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) return;
    check.value = withDelay(120, withSpring(1, { damping: 9, stiffness: 140 }));
  }, [check, reduce]);
  const fade = useSharedValue(reduce ? 1 : 0);
  useEffect(() => {
    if (!reduce) fade.value = withTiming(1, { duration: 300 });
  }, [fade, reduce]);
  const checkStyle = useAnimatedStyle(() => ({
    opacity: check.value,
    transform: [{ scale: 0.4 + 0.6 * check.value }],
  }));
  const textStyle = useAnimatedStyle(() => ({ opacity: fade.value }));
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ alignItems: 'center', gap: theme.spacing.md, paddingTop: theme.spacing.xl }}
    >
      <View>
        <WavesCompanion mood="success" size={96} />
        <Reanimated.View
          style={[
            {
              position: 'absolute',
              right: -6,
              bottom: 6,
              width: 32,
              height: 32,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.color.positive,
            },
            checkStyle,
          ]}
        >
          <Ionicons name="checkmark" size={iconSize.md} color={theme.color.onBrand} />
        </Reanimated.View>
      </View>
      <Reanimated.View style={[{ alignItems: 'center', gap: theme.spacing.xs }, textStyle]}>
        <Text variant="heading" align="center">
          {title}
        </Text>
        <Text tone="muted" align="center">
          {summary}
        </Text>
      </Reanimated.View>
      {onUndo ? <Button label={undoLabel} variant="secondary" size="sm" onPress={onUndo} /> : null}
    </View>
  );
}
