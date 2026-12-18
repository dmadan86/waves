/**
 * The floating bottom bar tucks away while the page is read downwards and comes
 * back the moment the finger pulls the other way, the way a feed's bar does.
 *
 * One signal for the whole app: the bar is drawn once at the root
 * (`AppTabBar`), so the screens do not each own a copy of it. The shared
 * scrolling shells (`ScenicScreen`, `useCollapsingScroll`) report their offset
 * here, so every screen built on them gets the behaviour without its own wiring.
 *
 * `trackTabBarScroll` is a worklet so a Reanimated scroll handler can call it on
 * the UI thread; a JS listener can call it just as well.
 */
import { makeMutable } from 'react-native-reanimated';

/** Where the bar is asked to be: 0 shown, 1 tucked below the screen's edge. */
export const tabBarTucked = makeMutable(0);

const lastY = makeMutable(0);
const travel = makeMutable(0);

/** Near the top of a page the bar always shows: there is nothing to make room for yet. */
const TOP_ZONE = 48;
/** How far the finger must keep going one way before the bar moves, so a wobble does nothing. */
const THRESHOLD = 24;
/**
 * A jump bigger than this between two events is not a scroll: it is a new list
 * reporting for the first time, or a programmatic jump. It moves no bar.
 */
const JUMP = 240;

export function trackTabBarScroll(y: number): void {
  'worklet';
  const dy = y - lastY.value;
  lastY.value = y;
  if (y <= TOP_ZONE) {
    travel.value = 0;
    tabBarTucked.value = 0;
    return;
  }
  if (Math.abs(dy) > JUMP) {
    travel.value = 0;
    return;
  }
  // Travel counts one direction at a time; turning round starts it again.
  if (dy > 0 !== travel.value > 0) travel.value = 0;
  travel.value += dy;
  if (travel.value > THRESHOLD) tabBarTucked.value = 1;
  else if (travel.value < -THRESHOLD) tabBarTucked.value = 0;
}

/** Bring the bar back (a new screen opened: it must never start hidden). */
export function showTabBar(): void {
  travel.value = 0;
  tabBarTucked.value = 0;
}
