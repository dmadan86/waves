/**
 * The floating bottom bar tucks away while the page is read downwards and comes
 * back the moment the finger pulls the other way, the way a feed's bar does.
 *
 * One signal for the whole app: the bar is drawn once at the root
 * (`AppTabBar`), so the screens do not each own a copy of it. The shared
 * scrolling shells (`ScenicScreen`, `useCollapsingScroll`) report their offset
 * here, so every screen built on them gets the behaviour without its own wiring.
 *
 * `trackTabBarScroll` runs on the JS thread and keeps its running totals in plain
 * variables: a shared value written from JS lands on the UI thread later, so
 * reading it back in the same event would see the old number. A Reanimated
 * scroll handler reaches it through `runOnJS`. Only the answer (`tabBarTucked`)
 * is a shared value, written when it changes, for the bar's animation to follow.
 */
import { makeMutable } from 'react-native-reanimated';

/** Where the bar is asked to be: 0 shown, 1 tucked below the screen's edge. */
export const tabBarTucked = makeMutable(0);

/** NaN until a list reports: its first offset only sets the baseline. */
let lastY = Number.NaN;
let travel = 0;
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

export function trackTabBarScroll(y: number): void {
  const dy = y - lastY;
  lastY = y;
  if (y <= TOP_ZONE) {
    travel = 0;
    setTucked(false);
    return;
  }
  // A busy screen hands over its scroll in big coalesced steps, so a large step
  // is still a real scroll and counts; only a list's first report (no baseline,
  // or a screen just opened) is skipped.
  if (Number.isNaN(dy)) return;
  // Travel counts one direction at a time; turning round starts it again.
  if (dy > 0 !== travel > 0) travel = 0;
  travel += dy;
  if (travel > THRESHOLD) setTucked(true);
  else if (travel < -THRESHOLD) setTucked(false);
}

/** Bring the bar back (a new screen opened: it must never start hidden). */
export function showTabBar(): void {
  travel = 0;
  lastY = Number.NaN;
  setTucked(false);
}
