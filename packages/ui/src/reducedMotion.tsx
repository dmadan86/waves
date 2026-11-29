import { createContext, useContext, useEffect, type ReactNode, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

const ReducedMotionContext = createContext(false);

/** Returns whether the initial OS query should still seed the reduced-motion state. */
export function shouldApplyInitialReducedMotionPreference(
  mounted: boolean,
  receivedEvent: boolean,
): boolean {
  return mounted && !receivedEvent;
}

/**
 * Reduced-motion preference from the OS accessibility setting. The app mounts it
 * once at the root; shared components read it with `useReducedMotion`. It needs a
 * synchronous boolean during render so loops/entrances can be skipped, and starts
 * "reduced" until the OS answers (the safe guess).
 */
export function ReducedMotionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let mounted = true;
    let receivedEvent = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      receivedEvent = true;
      setReduceMotion(enabled);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (shouldApplyInitialReducedMotionPreference(mounted, receivedEvent))
        setReduceMotion(enabled);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return (
    <ReducedMotionContext.Provider value={reduceMotion}>{children}</ReducedMotionContext.Provider>
  );
}

/** Returns true when the user asked the OS to reduce non-essential motion. */
export function useReducedMotion(): boolean {
  return useContext(ReducedMotionContext);
}
