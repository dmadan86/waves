import { describe, expect, it, vi } from 'vitest';

// Drive the hook outside React: refs are plain boxes, focus runs at once, effects are collected.
const cleanups: (() => void)[] = [];
vi.mock('react', () => ({
  useRef: (v: unknown) => ({ current: v }),
  useCallback: (f: unknown) => f,
  useEffect: (f: () => (() => void) | void) => {
    const c = f();
    if (c) cleanups.push(c);
  },
}));
vi.mock('expo-router', () => ({
  useFocusEffect: (f: () => (() => void) | void) => {
    const c = f();
    if (c) cleanups.push(c);
  },
}));
vi.mock('react-native-reanimated', () => ({ makeMutable: (value: number) => ({ value }) }));

import { tabBarTucked, useTabBarScrollTracker } from '../src/lib/tabBarScroll';

describe('tab bar scroll tracker', () => {
  it('a zero-delta event does not restart a downward run, and unmount releases the tuck', () => {
    const track = useTabBarScrollTracker();
    track(100); // baseline
    track(120);
    track(120); // repeated offset: must not reset the 20px of travel
    track(130);
    expect(tabBarTucked.value).toBe(1);
    cleanups.forEach((c) => c());
    expect(tabBarTucked.value).toBe(0);
  });
});
