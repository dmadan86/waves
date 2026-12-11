/**
 * The widget intro's little film, as data: five beats on one 0..1 clock that
 * loops every {@link LOOP_MS}. Pure so a test can check the beats run in order
 * and that reduced motion gets still frames instead of the loop.
 *
 * 1. a mini home screen with the Speak widget on it;
 * 2. a finger taps the widget;
 * 3. the listening aura around the mic;
 * 4. the spoken line ("Lunch 250");
 * 5. the expense row lands with its amount.
 */

export const LOOP_MS = 4800;

export type IntroBeat = 'home' | 'tap' | 'listen' | 'said' | 'row';

/** Where each beat starts and ends on the loop's 0..1 clock. */
export const BEATS: Readonly<Record<IntroBeat, readonly [number, number]>> = {
  home: [0, 0.12],
  tap: [0.12, 0.24],
  listen: [0.24, 0.6],
  said: [0.36, 0.5],
  row: [0.6, 0.72],
};

/** The tail of the loop where everything fades back to the bare home screen. */
export const RESET: readonly [number, number] = [0.9, 1];

export const BEAT_ORDER: readonly IntroBeat[] = ['home', 'tap', 'listen', 'said', 'row'];

export type IntroMotion =
  | { readonly kind: 'loop'; readonly durationMs: number }
  /** Reduced motion: the beats as still frames, side by side, nothing moving. */
  | { readonly kind: 'still'; readonly frames: readonly IntroBeat[] };

/** The still frames under reduced motion: the widget, the listening mic, the saved row. */
export const STILL_FRAMES: readonly IntroBeat[] = ['tap', 'said', 'row'];

/** Where on the clock each still frame is drawn: inside its beat, fully on screen. */
export const STILL_AT: Readonly<Record<IntroBeat, number>> = {
  home: 0.06,
  tap: 0.17,
  listen: 0.3,
  said: 0.55,
  row: 0.8,
};

export function introMotion(reduceMotion: boolean): IntroMotion {
  return reduceMotion
    ? { kind: 'still', frames: STILL_FRAMES }
    : { kind: 'loop', durationMs: LOOP_MS };
}
