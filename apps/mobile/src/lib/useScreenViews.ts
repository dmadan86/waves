/**
 * `screen_viewed`: which screen is on show, as a route template
 * (`group/[id]/settings`), and the template shown before it. Mounted once in
 * the root layout. Never a real id, name or amount: `useSegments()` holds the
 * `[id]` placeholder, not its value, and `screenTemplate` refuses anything else.
 */

import { useEffect, useMemo } from 'react';
import { useSegments } from 'expo-router';

import { track } from '@/lib/events';
import { screenTemplate, screenViewTracker } from '@/lib/eventsCore';

export function useScreenViews(): void {
  const screen = screenTemplate(useSegments());
  const show = useMemo(
    () =>
      screenViewTracker(
        (props) => track('screen_viewed', props),
        (fn, ms) => {
          const timer = setTimeout(fn, ms);
          return () => clearTimeout(timer);
        },
      ),
    [],
  );
  useEffect(() => show(screen), [screen, show]);
}
