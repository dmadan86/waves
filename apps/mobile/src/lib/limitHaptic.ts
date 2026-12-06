import { useEffect, useRef } from 'react';

import { hapticWarning } from '@waves/ui';

let lastLimitHaptic = 0;

/**
 * One warning haptic when `over` turns true after being false (a budget crossing its limit).
 * Not on mount, and a bar and a ring crossing together share one buzz.
 */
export function useCrossedLimit(over: boolean): void {
  const before = useRef(over);
  useEffect(() => {
    const now = Date.now();
    if (over && !before.current && now - lastLimitHaptic > 800) {
      lastLimitHaptic = now;
      hapticWarning();
    }
    before.current = over;
  }, [over]);
}
