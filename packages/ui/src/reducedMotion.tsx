import { createContext, useContext, useEffect, type ReactNode, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

const ReducedMotionContext = createContext(false);
let reduceMotionNow = false;
let receivedEvent = false;
const listeners = new Set<(value: boolean) => void>();

function setReduceMotion(value: boolean): void {
  reduceMotionNow = value;
  for (const listener of listeners) listener(value);
}

// Read as soon as the shared UI module loads so first-frame animation hooks
// have the OS preference before the app mounts. Motion stays on until it does.
try {
  void AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      if (!receivedEvent) setReduceMotion(enabled);
    })
    .catch(() => {});
  AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
    receivedEvent = true;
    setReduceMotion(enabled);
  });
} catch {
  // No accessibility module here (a bare test environment): motion stays on.
}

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
 * synchronous boolean during render so loops/entrances can be skipped. Motion
 * stays enabled until the OS answers; subsequent OS change events take effect
 * immediately.
 */
export function ReducedMotionProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [reduceMotion, setValue] = useState(reduceMotionNow);

  useEffect(() => {
    listeners.add(setValue);
    setValue(reduceMotionNow);
    return () => {
      listeners.delete(setValue);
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
