/**
 * One font size for a whole row of labels.
 *
 * A fixed-height row (the bottom bar) cannot wrap a long label, so a label that
 * does not fit has to get smaller. Shrinking each label on its own
 * (`adjustsFontSizeToFit`) is what put one tab's word in a smaller size than
 * its neighbours' and, on Android, a shorter text box that let its icon drift
 * off the line. So the row shrinks together instead: every label takes the
 * scale its widest member needs, and a row that fits keeps full size.
 *
 * Pure, so it can be tested without a renderer.
 */

/** Below this the words stop being readable; past it a label ellipsizes instead. */
export const MIN_LABEL_SCALE = 0.7;

/**
 * The scale (0..1] every label in the row draws at.
 *
 * `natural` is each label's width at full size, as measured (zero or missing
 * while a label has not been measured yet: it does not count). `available` is
 * the room one column gives its label. A scale is rounded down to the
 * hundredth, so a label measured at exactly the room left never rounds back
 * up into an overflow.
 */
export function sharedLabelScale(
  natural: readonly number[],
  available: number,
  min: number = MIN_LABEL_SCALE,
): number {
  if (!(available > 0)) return 1;
  const widest = natural.reduce((w, n) => (n > w ? n : w), 0);
  if (widest <= available) return 1;
  const scale = Math.floor((available / widest) * 100) / 100;
  return Math.max(min, scale);
}
