/**
 * The one "it worked" beat for a money action: a check pops in (400 ms, damping
 * ratio 0.7) with a success haptic on the same frame, and an optional figure ticks
 * beside it. Rare on purpose: payment recorded, a group fully settled, a first
 * expense, a purchase. Never on something done tens of times a day.
 *
 * `SaveMorph` is the button-side half: the label dissolves into a check (180 ms
 * crossfade, both mounted so nothing jumps) when a save lands.
 *
 * Under reduced motion the check and the figure simply appear; the haptic stays.
 */

import { useEffect, useRef, useState, type ReactNode } from 'react';
import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, hapticSuccess, iconSize, Row, Text, useTheme, type ButtonProps } from '@waves/ui';

import { popEntering, useCrossfade } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

import { ValueTick } from './ValueTick';

export function DoneMoment({
  figure,
  haptic = true,
  size = iconSize.xl,
  style,
}: {
  /** The formatted figure that moved (the new balance). Omit for the check alone. */
  figure?: string;
  /** Off where the row can mount without anything having just happened (opening a settled group). */
  haptic?: boolean;
  size?: number;
  style?: ViewStyle;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (haptic) hapticSuccess();
  }, [haptic]);
  return (
    <Row style={[{ alignItems: 'center', gap: theme.spacing.sm }, style]}>
      <Animated.View entering={reduceMotion ? undefined : popEntering(80)}>
        <Ionicons name="checkmark-circle" size={size} color={theme.color.positive} />
      </Animated.View>
      {figure ? (
        <ValueTick value={figure}>
          <Text variant="heading">{figure}</Text>
        </ValueTick>
      ) : null}
    </Row>
  );
}

/** A save button's label that dissolves into a tick when `done`, with the success haptic. */
export function SaveMorph({
  done,
  children,
  color,
  size = iconSize.lg,
  haptic = true,
}: {
  done: boolean;
  /** Off where a positive toast follows the save: the toast already buzzes, and one save is one haptic. */
  haptic?: boolean;
  /** The label (or icon) shown until the save lands. */
  children: ReactNode;
  /** The tick's colour; defaults to the on-brand ink. */
  color?: string;
  size?: number;
}) {
  const theme = useTheme();
  const { fromStyle, toStyle } = useCrossfade(done);
  useEffect(() => {
    if (done && haptic) hapticSuccess();
  }, [done, haptic]);
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={fromStyle}>{children}</Animated.View>
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          { alignItems: 'center', justifyContent: 'center' },
          toStyle,
        ]}
      >
        <Ionicons name="checkmark" size={size} color={color ?? theme.color.onBrand} />
      </Animated.View>
    </View>
  );
}

/** How long the tick shows before the screen closes on a save. */
export const SAVE_MOMENT_MS = 400;

/** `play(then)` turns the tick on and runs `then` (close the sheet) 400 ms later. */
export function useSaveMoment() {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const play = (then: () => void): void => {
    setDone(true);
    timer.current = setTimeout(then, SAVE_MOMENT_MS);
  };
  return { done, play };
}

/** The standard Save button: its label dissolves into the tick when `done` (see `SaveMorph`). */
export function SaveMomentButton({
  label,
  done,
  haptic,
  variant = 'primary',
  style,
  ...rest
}: ButtonProps & { done: boolean; haptic?: boolean }) {
  const theme = useTheme();
  const ink = variant === 'brand' ? 'onBrand' : 'onButtonPrimary';
  return (
    <Button
      {...rest}
      label=""
      accessibilityLabel={label}
      variant={variant}
      style={{ ...style, gap: 0 }}
      icon={
        <SaveMorph done={done} haptic={haptic} color={theme.color[ink]}>
          <Text variant="subheading" tone={ink} numberOfLines={1}>
            {label}
          </Text>
        </SaveMorph>
      }
    />
  );
}
