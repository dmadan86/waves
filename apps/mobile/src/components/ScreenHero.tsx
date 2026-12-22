/** The status bar for a screen whose coloured header runs up under it. */

import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';

import { useTheme } from '@waves/ui';

/**
 * Light status-bar icons for as long as a hero screen is the one you are on.
 *
 * The panel runs up under the status bar, and the root layout sets the clock
 * and the battery to *dark* ink whenever the light theme is on — dark glyphs on
 * a deep indigo wash, which is exactly the contrast failure the hero is
 * otherwise designed around.
 *
 * Scoped to focus rather than to mount, which is the whole reason this is a
 * hook and not a `<StatusBar style="light" />` in the tree. A tab screen does
 * not unmount when you leave it: Review would go on holding the status bar
 * light after you had walked to Friends, and white glyphs on a white screen is
 * a worse bug than the one being fixed. On focus it takes the bar; on blur it
 * hands it back to whatever the theme says at rest.
 */
export function useHeroStatusBar(style: 'light' | 'dark' = 'light'): void {
  const theme = useTheme();
  const resting = theme.scheme === 'dark' ? 'light' : 'dark';
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(style);
      return () => setStatusBarStyle(resting);
    }, [style, resting]),
  );
}
