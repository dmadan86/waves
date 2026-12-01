import type { ComponentType } from 'react';
import { View } from 'react-native';

const cache = new Map<number, ComponentType>();

/**
 * A blank `height` row for a list's `ItemSeparatorComponent`. The same component
 * comes back for the same height: an inline `() => <View/>` is a new component
 * type on every render, so React unmounted and remounted every separator each time.
 */
export function listGap(height: number): ComponentType {
  let gap = cache.get(height);
  if (!gap) {
    const Gap = () => <View style={{ height }} />;
    gap = Gap;
    cache.set(height, gap);
  }
  return gap;
}
