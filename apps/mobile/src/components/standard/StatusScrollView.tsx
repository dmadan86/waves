/**
 * The scroll view for a screen whose header scrolls away with the page and whose `Screen` has no
 * top edge (`edges={[]}`, so a photo header can run under the status bar). Once the header has
 * gone, the body would otherwise draw under the clock and icons; this backs the status bar with
 * the page colour from then on, and keeps the icons readable against it.
 *
 * Render it directly inside the screen-sized view: the scrim is positioned against that parent.
 * `uiStandardGuard` fails a screen that scrolls its header away without this (or `useStatusScrim`).
 */

import { forwardRef, useEffect, useRef, useState, type ReactElement } from 'react';
import {
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewProps,
} from 'react-native';
import { setStatusBarStyle } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@waves/ui';

/** Tracks the scroll offset: `onScroll` for any scroll list, `scrim` to render beside it. */
export function useStatusScrim(): {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrim: ReactElement | null;
} {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [scrolled, setScrolled] = useState(false);
  // Dark icons on the page colour once scrolled; back to what the header chose (light over a
  // scenic photo, dark on a plain page) when it returns. Only on a change, so the header's own
  // choice stands at first paint.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const dark = theme.scheme !== 'dark';
    setStatusBarStyle(dark && (scrolled || !theme.scenic) ? 'dark' : 'light');
  }, [scrolled, theme.scenic, theme.scheme]);
  return {
    onScroll: (event) => setScrolled(event.nativeEvent.contentOffset.y > insets.top),
    scrim: scrolled ? (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: insets.top,
          backgroundColor: theme.color.bg,
        }}
      />
    ) : null,
  };
}

export const StatusScrollView = forwardRef<ScrollView, ScrollViewProps>(function StatusScrollView(
  { onScroll, scrollEventThrottle = 32, ...rest },
  ref,
) {
  const status = useStatusScrim();
  const track = (event: NativeSyntheticEvent<NativeScrollEvent>): void => {
    status.onScroll(event);
    onScroll?.(event);
  };
  return (
    <>
      <ScrollView
        ref={ref}
        onScroll={track}
        scrollEventThrottle={scrollEventThrottle}
        // With the keyboard up, the default swallows the first tap, in this view and in any sheet
        // rendered under it: Save needed two taps.
        keyboardShouldPersistTaps="handled"
        {...rest}
      />
      {status.scrim}
    </>
  );
});
