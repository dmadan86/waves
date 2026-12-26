/* Reading typed numbers and writing money, shared by every calculator. No page code in here. */
import { currencyDigits, formatMinor, parseMinor } from './split-math.ts';

/** A whole number from 1 to `max`, or null. */
export function parseCount(text: string, max: number): number | null {
  const s = text.trim();
  if (!/^\d{1,6}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= max ? n : null;
}

/** Commas are accepted only where thousands (or lakhs) go, so "1,50" is refused, not read as 150. */
const PLAIN = /^\d*(\.\d*)?$/;
const GROUPED = /^\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/;

export function parseAmount(text: string, digits: number): number | null {
  const s = text.trim();
  return PLAIN.test(s) || GROUPED.test(s) ? parseMinor(s, digits) : null;
}

/** "1800.5" -> "1,800.5" for a field that is not being edited. Anything invalid is left as typed. */
export function groupAmount(text: string, digits: number): string {
  if (parseAmount(text, digits) === null) return text;
  const [whole, frac] = text.trim().replace(/,/g, '').split('.');
  const grouped = (whole || '0').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return frac === undefined || frac === '' ? grouped : `${grouped}.${frac}`;
}

/** 10833 USD -> "$108.33", CAD -> "CA$108.33", KWD -> "KWD 6.623": never an ambiguous "$". */
export function money(minor: number, currency: string): string {
  const digits = currencyDigits(currency);
  const text = formatMinor(minor, digits);
  try {
    return (
      new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency,
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
        // A decimal string keeps every digit; the type here only knows numbers.
        .format(text as unknown as number)
        .replace(/\u00a0/g, ' ')
    );
  } catch {
    return `${currency} ${text}`;
  }
}

/**
 * A known code, a full name, or enough of a name to mean one currency. Any other three letters are
 * taken as a code last, so "yen" is JPY and not a currency called YEN.
 */
export function findCurrency(
  text: string,
  list: readonly (readonly [code: string, name: string])[],
): string | null {
  const s = text.trim().toLowerCase();
  if (!s) return null;
  const known = list.find(([code, name]) => code.toLowerCase() === s || name.toLowerCase() === s);
  if (known) return known[0];
  const some = list.filter(([, name]) => name.toLowerCase().includes(s));
  if (some.length === 1) return some[0][0];
  return /^[a-z]{3}$/.test(s) ? s.toUpperCase() : null;
}

/** What is wrong with a typed amount, in words; undefined when nothing is. */
export function amountError(text: string, digits: number, optional: boolean): string | undefined {
  if (!text.trim()) return optional ? undefined : 'Enter an amount, or 0.';
  if (parseAmount(text, digits) !== null) return undefined;
  const [whole, frac = '', ...more] = text.trim().split('.');
  const loose = !more.length && /^[\d,]*$/.test(whole) && /^\d+$/.test(frac);
  if (loose && digits === 0) return 'This currency has no decimals. Enter a whole number.';
  if (loose && frac.length > digits)
    return `Use a number with up to ${digits} decimals, like 1,800.50.`;
  // Right shape, but past what can be counted exactly.
  if (/^[\d,]{14,}$/.test(whole) && (loose || !frac) && !more.length)
    return 'That amount is too large.';
  if (loose) return `Use a number with up to ${digits} decimals, like 1,800.50.`;
  return 'Enter a number, like 1,800. No letters or minus sign.';
}
