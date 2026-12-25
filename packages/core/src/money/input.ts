/**
 * Turning what somebody types into money, and back.
 *
 * Every money field in the app faces the same three problems: a keystroke can
 * be junk ("1..2", "₹", "abc"), a half-typed number is legitimate ("12." is
 * somebody on their way to "12.50"), and the currency decides how many decimal
 * places exist at all — JPY has none, so a dot in a yen field is not a
 * separator, it is a mistake.
 *
 * This lived privately inside the amount field until a bill could be paid by
 * several people, at which point the same parsing had to happen in a row of
 * per-payer fields too. Two copies of "how many decimal places does this
 * currency have" is how a ₹10.5 becomes 105 paise on one screen and 1050 on
 * another, so there is one copy, here, and it is integer-only: the value handed
 * back is minor units and never passes through a float.
 */

import { normaliseForParsing } from '../text/digits';
import { minorFromDigits, minorUnitExponent, minorUnitScale, type CurrencyCode } from './currency';

/**
 * Clean one keystroke's worth of text: digits, and at most one decimal point in
 * a currency that has decimal places at all. Trailing digits past the
 * currency's precision are dropped rather than rounded — rounding what is still
 * being typed moves the caret out from under somebody's thumb.
 *
 * Returns text, not a number, because the field has to be able to show "12."
 * while it waits for the rest.
 */
export function sanitiseMinorInput(raw: string, currency: CurrencyCode): string {
  const exponent = minorUnitExponent(currency);
  const value = normaliseForParsing(raw).replace(/[^0-9.,]/g, '');
  const comma = value.lastIndexOf(',');
  const dot = value.lastIndexOf('.');
  let normalized = value;
  if (comma >= 0 && dot >= 0) {
    const decimal = comma > dot ? ',' : '.';
    normalized = value.replace(/[.,]/g, (separator, index) =>
      separator === decimal && index === (decimal === ',' ? comma : dot) ? '.' : '',
    );
  } else if (comma >= 0) {
    const tail = value.length - comma - 1;
    normalized = (exponent > 0 ? tail >= 1 && tail <= exponent : tail >= 1 && tail !== 3)
      ? value.slice(0, comma).replace(/,/g, '') + '.' + value.slice(comma + 1)
      : tail === 0 && exponent > 0
        ? value.slice(0, comma).replace(/,/g, '') + '.'
        : value.replace(/,/g, '');
  }
  let cleaned = normalized.replace(/[^0-9.]/g, '');

  if (exponent === 0) {
    // No decimal places: a fraction is cut off, never shifted into the whole
    // part ("1500.5" is 1500, not 15005). Several dots, or one followed by
    // exactly three digits, are thousands separators ("1.500.000", "1.500").
    const dots = cleaned.split('.');
    const thousands = dots.length > 2 || (dots.length === 2 && dots[1]!.length === 3);
    return (thousands ? dots.join('') : dots[0]!).replace(/^0+(?=\d)/, '');
  }

  const firstDot = cleaned.indexOf('.');
  if (firstDot !== -1) {
    cleaned = cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, '');
  }
  // Drop a leading zero once real digits follow, but keep the "0" of "0.50".
  cleaned = cleaned.replace(/^0+(?=\d)/, '');

  const [, fraction = ''] = cleaned.split('.');
  if (fraction.length > exponent) {
    cleaned = cleaned.slice(0, cleaned.length - (fraction.length - exponent));
  }
  return cleaned;
}

/**
 * Typed text as minor units. An empty field, or a lone dot, is zero rather than
 * an error: it is somebody who has not finished, and a form mid-edit is not a
 * validation failure. Assumes the text has been through `sanitiseMinorInput`;
 * anything non-numeric that survives is ignored rather than becoming NaN.
 */
export function parseMinorInput(text: string, currency: CurrencyCode): bigint {
  const cleaned = sanitiseMinorInput(text, currency);
  if (cleaned === '' || cleaned === '.') return 0n;
  const exponent = minorUnitExponent(currency);
  const [whole = '0', fraction = ''] = cleaned.split('.');
  return minorFromDigits(whole, fraction, exponent);
}

/** {@link parseMinorInput} for a form that reads anything it cannot parse, a bad currency included, as zero. */
export function minorInputOrZero(text: string, currency: string): bigint {
  try {
    return parseMinorInput(text, currency);
  } catch {
    return 0n;
  }
}

/**
 * Typed text for a field that refuses a bad figure instead of cleaning it: localised digits and
 * separators become ASCII, and a lone comma that can only be a decimal point becomes one, by the
 * rule {@link sanitiseMinorInput} uses ("12,50" is 12.50, "1,250" stays grouped in a two-decimal
 * currency). A phone set to German has no other decimal key.
 */
export function typedAmountText(text: string, currency: CurrencyCode): string {
  const plain = normaliseForParsing(text).trim();
  const comma = /^\d+,(\d+)$/.exec(plain);
  return comma && comma[1]!.length <= minorUnitExponent(currency) ? plain.replace(',', '.') : plain;
}

/**
 * Minor units as the text a field should show. Zero comes back empty so the
 * placeholder shows through instead of a literal "0" somebody has to delete
 * before typing. Negative input is rendered by magnitude — no money field in
 * this app can express a negative, and printing a minus that cannot be typed
 * back would make the field un-round-trippable.
 */
export function formatMinorInput(minor: bigint, currency: CurrencyCode): string {
  if (minor === 0n) return '';
  const exponent = minorUnitExponent(currency);
  const scale = minorUnitScale(currency);
  const abs = minor < 0n ? -minor : minor;
  const whole = (abs / scale).toString();
  if (exponent === 0) return whole;
  return `${whole}.${(abs % scale).toString().padStart(exponent, '0')}`;
}

/**
 * The largest amount any one money field accepts, in minor units (1,000,000,000
 * rupees; the voice agent has always refused more than this). A figure past it
 * is a slip of the thumb, and a 14-digit bill wrecks every balance it touches.
 */
export const MAX_AMOUNT_MINOR = 100_000_000_000n;

export function isAmountWithinLimit(minor: bigint): boolean {
  return minor >= 0n && minor <= MAX_AMOUNT_MINOR;
}

/**
 * A field that reports each keystroke to a parent gets its own values handed
 * back a render or more later. Typing fast, the echo of "9" arrives after "99"
 * was already sent, and treating it as news from elsewhere rewrote the field
 * to "9.00" mid-word. `pending` is what the field has sent and not yet seen
 * come back (oldest first); an echo that is in it is the field's own, and
 * everything up to it is settled. Anything else came from somewhere else.
 */
export function reconcileAmountEcho(
  pending: readonly bigint[],
  value: bigint,
): { echo: boolean; pending: bigint[] } {
  const at = pending.indexOf(value);
  return at === -1 ? { echo: false, pending: [] } : { echo: true, pending: pending.slice(at + 1) };
}
