/**
 * What an Ask question looks like once it may leave the phone: every amount,
 * known name, email and phone number replaced by a placeholder. Masked on the
 * phone, before the log call, so the server never sees the raw text.
 *
 * Order matters. Emails and phone numbers go first (a phone number is digits,
 * and an email can hold a name), then names and notes (longest first, so "Ravi
 * Kumar" is one `[person]`, not `[person] Kumar`), then amounts: digits, then
 * spelled-out English ones ("five hundred", "half a lakh").
 *
 * Pure: no React Native.
 */

export interface MaskContext {
  people: readonly string[];
  groups: readonly string[];
  merchants: readonly string[];
  /** Notes written on expenses, ledger entries and loans. */
  notes: readonly string[];
}

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/** +91 98765 43210, (022) 2345-6789, 9876543210: 8+ digits with separators. */
const PHONE = /(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,5}\)[\s-]?)?\d(?:[\d\s-]{6,}\d)/gu;
const SCALE = '(?:k|K|thousand|lakhs?|lacs?|crores?|cr|mn|million|billion|bn)';
/**
 * ₹1,000.00, Rs. 500, INR 2.5 lakh, 1k, $20, 12.5, 2025: any number, with the
 * currency before it and a scale word after it taken along.
 */
const AMOUNT = new RegExp(
  `(?:(?:[₹$€£¥]|\\b(?:rs\\.?|inr|usd|aed|eur|gbp|sar)\\s?)\\s*)?\\d(?:[\\d,]*\\d)?(?:\\.\\d+)?(?:\\s?${SCALE}\\b)?(?:\\s?(?:rupees|rs|inr|dollars|dirhams)\\b)?`,
  'giu',
);

const NUMBER_WORD =
  '(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|a|half|hundred|thousand|lakhs?|lacs?|crores?|million|billion)';
/** A scale word: what makes a run of number words an amount, not "which one". */
const WORD_SCALE = /\b(?:hundred|thousand|lakhs?|lacs?|crores?|million|billion)\b/iu;
const MONEY_WORD = '(?:rupees?|rs\\.?|inr|dollars?|bucks|dirhams?)';
/**
 * "five hundred", "two thousand and fifty", "half a lakh", "fifty rupees", "rs
 * one thousand": a run of English number words with a scale word in it, or one
 * with a money word beside it. A run with neither ("which one", "top five") is
 * left alone.
 */
const WORD_AMOUNT = new RegExp(
  `(\\b${MONEY_WORD}\\s+)?\\b${NUMBER_WORD}(?:[\\s-]+(?:and[\\s-]+)?${NUMBER_WORD})*\\b(\\s+${MONEY_WORD}(?![\\p{L}\\p{N}]))?`,
  'giu',
);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every whole-word, any-case occurrence of the names, longest first. */
function maskNames(text: string, names: readonly { name: string; tag: string }[]): string {
  const sorted = names
    .map((n) => ({ ...n, name: n.name.trim() }))
    .filter((n) => n.name.length > 1)
    .sort((a, b) => b.name.length - a.name.length);
  let out = text;
  for (const { name, tag } of sorted) {
    // Whole words in any script: not glued to a letter, mark or digit on either side.
    const re = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])${escape(name)}(?![\\p{L}\\p{M}\\p{N}])`,
      'giu',
    );
    out = out.replace(re, tag);
  }
  return out;
}

export function maskAskText(text: string, ctx: MaskContext): string {
  // A date (2026-10-19) has eight digits too; it is left for the amount pass.
  let out = text
    .replace(EMAIL, '[email]')
    .replace(PHONE, (m) =>
      m.replace(/\D/g, '').length >= 8 && !/^\d{4}-\d{2}-\d{2}$/.test(m.trim()) ? '[phone]' : m,
    );
  out = maskNames(out, [
    ...ctx.people.map((name) => ({ name, tag: '[person]' })),
    ...ctx.groups.map((name) => ({ name, tag: '[group]' })),
    ...ctx.merchants.map((name) => ({ name, tag: '[merchant]' })),
    ...ctx.notes.map((name) => ({ name, tag: '[note]' })),
  ]);
  // Digits first, so "2.5 lakh" is one amount, not "2.5 [amount]".
  return out
    .replace(AMOUNT, '[amount]')
    .replace(WORD_AMOUNT, (m: string, before?: string, after?: string) =>
      before || after || WORD_SCALE.test(m) ? '[amount]' : m,
    );
}
