/**
 * The floating bottom bar tucks away while the page is read downwards and comes
 * back the moment the finger pulls the other way, the way a feed's bar does.
 *
 * One signal for the whole app: the bar is drawn once at the root
 * (`AppTabBar`), so the screens do not each own a copy of it. The shared
 * scrolling shells (`ScenicScreen`, `useCollapsingScroll`) report their offset
 * here, so every screen built on them gets the behaviour without its own wiring.
 *
 * Each scroller keeps its own last offset (`useTabBarScrollTracker`), and only
 * the screen in front is listened to. Tabs never unmount, so the screens behind
 * stay mounted and can still report an offset now and then (a list settling its
 * layout); with one shared "last offset", a jump between two lists read as a
 * scroll and the bar ended up hidden at the top and shown mid-page.
 *
 * The tracker runs on the JS thread with plain numbers: a shared value written
 * from JS lands on the UI thread later, so reading it back in the same event
 * would see the old number. A Reanimated scroll handler reaches it through
 * `runOnJS`. Only the answer (`tabBarTucked`) is a shared value, written when it
 * changes, for the bar's animation to follow.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { makeMutable } from 'react-native-reanimated';

/** Where the bar is asked to be: 0 shown, 1 tucked below the screen's edge. */
export const tabBarTucked = makeMutable(0);

/** NaN until a list reports: its first offset only sets the baseline. */
let tucked = false;

function setTucked(next: boolean): void {
  if (tucked === next) return;
  tucked = next;
  tabBarTucked.value = next ? 1 : 0;
}

/** Near the top of a page the bar always shows: there is nothing to make room for yet. */
const TOP_ZONE = 48;
/** How far the finger must keep going one way before the bar moves, so a wobble does nothing. */
const THRESHOLD = 24;

/**
 * A scroller's own tracker: feed it the content offset on every scroll event.
 * Ignored while its screen is not the one in front.
 */
export function useTabBarScrollTracker(): (y: number) => void {
  const state = useRef({ lastY: Number.NaN, travel: 0, focused: false });
  // Declared first so it runs before the focus cleanup: a scroller that goes
  // away while in front (its shell swapped by local state) must not leave the bar hidden.
  useEffect(
    () => () => {
      if (state.current.focused) showTabBar();
    },
    [],
  );
  useFocusEffect(
    useCallback(() => {
      const s = state.current;
      s.focused = true;
      // Coming back to a screen: its next offset is a fresh baseline, not a move.
      s.lastY = Number.NaN;
      s.travel = 0;
      return () => {
        s.focused = false;
      };
    }, []),
  );
  return useCallback((y: number) => {
    const s = state.current;
    if (!s.focused) return;
    const dy = y - s.lastY;
    s.lastY = y;
    if (dy === 0) return;
    if (y <= TOP_ZONE) {
      s.travel = 0;
      setTucked(false);
      return;
    }
    // The first report only sets the baseline. A big step after that still
    // counts: a busy screen hands its scroll over in large coalesced steps.
    if (Number.isNaN(dy)) return;
    // Travel counts one direction at a time; turning round starts it again.
    if (dy > 0 !== s.travel > 0) s.travel = 0;
    s.travel += dy;
    if (s.travel > THRESHOLD) setTucked(true);
    else if (s.travel < -THRESHOLD) setTucked(false);
  }, []);
}

/** Bring the bar back (a new screen opened: it must never start hidden). */
export function showTabBar(): void {
  setTucked(false);
}
