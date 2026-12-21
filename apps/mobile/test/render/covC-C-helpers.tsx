/** Fork-C extensions to covC-harness: gesture runs with a manual-activation state. */
import { gestures, NONE as NONE_MARK } from './covC-harness';

type AnyFn = (...a: unknown[]) => unknown;

export const gestureState = () => ({ activate() {}, fail() {}, end() {}, begin() {} });

/** Fire, in order, the named callback of every recorded gesture with each event. */
export async function runGesture(names: string[], events: Record<string, unknown>[]) {
  let n = 0;
  for (const ev of events)
    for (const name of names)
      for (const rec of gestures) {
        const fn = rec[name] as AnyFn | undefined;
        if (!fn) continue;
        try {
          await fn(ev, gestureState());
          n++;
        } catch {
          /* needs a device */
        }
      }
  return n;
}

/** A full gesture life cycle per event: begin/start, touches, update, end, finalize. */
export const cycle = (events: Record<string, unknown>[]) =>
  runGesture(
    [
      'onBegin',
      'onStart',
      'onTouchesDown',
      'onTouchesMove',
      'onUpdate',
      'onChange',
      'onTouchesUp',
      'onEnd',
      'onFinalize',
    ],
    events,
  );

/**
 * A `stateRules` entry that replaces the nth `useState` whose initial value is
 * `value` (counted per call of the returned rule's owner render). `picks` maps
 * occurrence index → replacement. Call `.reset()` before each render.
 */
export function nth(value: unknown, picks: Record<number, unknown>) {
  let seen = 0;
  const rule = (init: unknown) => {
    if (!Object.is(init, value)) return NONE_MARK;
    const i = seen++;
    return i in picks ? picks[i] : NONE_MARK;
  };
  return Object.assign(rule, {
    reset() {
      seen = 0;
    },
  });
}
