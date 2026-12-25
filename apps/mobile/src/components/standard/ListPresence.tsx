/**
 * The one way a list row comes and goes: a row added later fades in (200ms), a row that leaves
 * fades out (180ms) and the rows below glide into its place (220ms), all with the app's ease-out,
 * so a settled debt or a removed item does not make the list jump. Give it the row's key. Wrap the
 * list (or screen) in `LayoutAnimationConfig skipEntering` so rows already there on open stand
 * still. Nothing moves under reduced motion. Not for long virtualised lists (FlashList).
 */

import type { ReactNode } from 'react';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { EASE_OUT } from '@/lib/anim';
import { useReducedMotion } from '@/lib/reducedMotion';

export function ListPresence({
  children,
  glide = true,
}: {
  children: ReactNode;
  /**
   * Off inside a FlashList: the list re-lays its rows itself, and a second layout animation on
   * top makes the rows below overshoot and bounce when one is removed.
   */
  glide?: boolean;
}) {
  const reduceMotion = useReducedMotion();
  if (reduceMotion) return <Animated.View>{children}</Animated.View>;
  return (
    <Animated.View
      entering={FadeIn.duration(200).easing(EASE_OUT)}
      exiting={FadeOut.duration(180).easing(EASE_OUT)}
      layout={glide ? LinearTransition.duration(220).easing(EASE_OUT) : undefined}
    >
      {children}
    </Animated.View>
  );
}
