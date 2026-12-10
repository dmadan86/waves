/**
 * Personal records spoken in a sentence that is not an expense: money that came
 * in ("got 5000 from Kumar", "salary 60000 came in") and a bill due later
 * ("electricity 2400 due on the 10th"). The agent proposes them as `add_income`
 * and `add_bill`; this module holds the pure rules both sides share, plus a small
 * on-device reader so the phone never books such a sentence as a past expense.
 */

import { KNOWN_MINOR_UNIT_EXPONENTS } from '../money/currency';
import { IncomeSourceId } from '../personal/sources';
import { spokenCurrencyWord } from './intent';

const pad = (n: number): string => String(n).padStart(2, '0');
const lastDay = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

/**
 * The first date on or after `today` that falls on the same day of the month as
 * `date`. A date already ahead is kept; a past one ("the 10th" said on the 15th,
 * or a model that picked the wrong month) rolls to the next month, and a day
 * past a short month's end lands on its last day.
 */
export function nextDueDate(today: string, date: string): string {
  if (date >= today) return date;
  const day = Number(date.slice(8, 10));
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  for (let i = 0; i < 2; i += 1) {
    const candidate = `${year}-${pad(month)}-${pad(Math.min(day, lastDay(year, month)))}`;
    if (candidate >= today) return candidate;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return date;
}

/** "the 10th" said on `today`: this month's 10th if still ahead, else the next one. */
export function dueDateForDay(today: string, day: number): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return nextDueDate(
    today,
    `${year}-${pad(month)}-${pad(Math.min(Math.max(day, 1), lastDay(year, month)))}`,
  );
}

/** The built-in income source ids the agent may name, without the `inc.` prefix. */
export const INCOME_SOURCE_WORDS: readonly string[] = Object.values(IncomeSourceId).map((id) =>
  id.slice(4),
);

/** A spoken source word to a stored income category; unknown words are "other". */
export function incomeCategoryFor(word: string | null | undefined): string {
  const key = (word ?? '')
    .trim()
    .toLowerCase()
    .replace(/^inc\./, '');
  return INCOME_SOURCE_WORDS.includes(key) ? `inc.${key}` : IncomeSourceId.Other;
}

/**
 * `currency` is the one the sentence names ("got 50 USD salary"), null when it
 * names none and the reader's default applies. `date` is the day income came in:
 * the day the sentence names ("yesterday", "on the 5th"), else `today`.
 */
export type SpokenPersonalRecord =
  | {
      kind: 'income';
      amountMajor: number;
      currency: string | null;
      note: string;
      category: string;
      date: string;
    }
  | { kind: 'bill'; amountMajor: number; currency: string | null; note: string; dueDate: string };

const NUMBER = /(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|crores?)?/i;
const SCALE: Record<string, number> = { k: 1e3, lakh: 1e5, lakhs: 1e5, crore: 1e7, crores: 1e7 };

function amountOf(text: string): number | null {
  // The ordinal ("10th") is a day, not money.
  const match = NUMBER.exec(text.replace(/\b\d{1,2}(?:st|nd|rd|th)\b/gi, ' '));
  if (!match) return null;
  const value =
    Number((match[1] ?? '').replace(/,/g, '')) *
    (match[2] ? (SCALE[match[2].toLowerCase()] ?? 1) : 1);
  return Number.isFinite(value) && value > 0 ? value : null;
}

const ORDINAL_DAY = /\b(\d{1,2})(?:st|nd|rd|th)\b/i;
const INCOME_VERB = /\b(?:got|received|earned|credited|salary|income|bonus)\b/i;
// Money going out, or moving between people, is not this reader's to take.
const SPEND_VERB = /\b(?:paid|spent|spend|bought|gave|lent|owe[sd]?|refund(?:ed)?)\b/i;
const SOURCE_WORDS: Array<[RegExp, IncomeSourceId]> = [
  [/\bsalary\b/i, IncomeSourceId.Salary],
  [/\bbonus\b/i, IncomeSourceId.Bonus],
  [/\binterest\b/i, IncomeSourceId.Interest],
  [/\bdividends?\b/i, IncomeSourceId.Dividends],
];

const FILLER =
  /\b(?:got|received|came|come|coming|in|credited|earned|from|rupees?|rs|inr|is|was|of|my|due|on|the|by|a|an|k|lakhs?|crores?)\b/gi;

const CURRENCY_TOKEN = /[₹$€£]|\b[a-z]{2,8}\b/gi;

/**
 * Phrased as a question: a question word or verb first, or a question mark last.
 * "Was 5000 credited yesterday?" asks; it never records. Shared with Ask Waves'
 * router so both read a question the same way.
 */
export const QUESTION_PHRASE =
  /^\s*(?:how|what|what's|whats|who|who's|whos|where|when|which|why|show|list|do|does|did|am|is|are|was|were|can|could|should|would|will|have|has|tell)\b|\?\s*$/iu;

/** Whether `text` is phrased as a question (`QUESTION_PHRASE`). */
export function isQuestionPhrase(text: string): boolean {
  return QUESTION_PHRASE.test(text);
}

/**
 * The currency a sentence names ("settle 200 USD with Ravi", "got 50 dollars"),
 * the text it was named in and where; null when it names none. A bare ISO code
 * counts only in capitals.
 */
export function spokenCurrencyOf(
  text: string,
): { code: string; token: string; index: number } | null {
  for (const match of text.matchAll(CURRENCY_TOKEN)) {
    const token = match[0];
    const word = spokenCurrencyWord(token);
    if (word) return { code: word, token, index: match.index ?? 0 };
    // A bare ISO code only when written in capitals: "try", "all", "top" are words.
    if (/^[A-Z]{3}$/.test(token) && token in KNOWN_MINOR_UNIT_EXPONENTS)
      return { code: token, token, index: match.index ?? 0 };
  }
  return null;
}

const DAY_MS = 86_400_000;
const shift = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);

/** The day income came in: "yesterday", "day before yesterday", or the latest past "5th". */
function incomeDate(text: string, today: string): string {
  if (/\bday\s+before\s+yesterday\b/i.test(text)) return shift(today, 2);
  if (/\byesterday\b/i.test(text)) return shift(today, 1);
  const day = ORDINAL_DAY.exec(text);
  if (!day) return today;
  const wanted = Number(day[1]);
  let year = Number(today.slice(0, 4));
  let month = Number(today.slice(5, 7));
  if (wanted > Number(today.slice(8, 10))) {
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return `${year}-${pad(month)}-${pad(Math.min(Math.max(wanted, 1), lastDay(year, month)))}`;
}

const note = (text: string): string =>
  text
    .replace(/\b(?:day\s+before\s+)?yesterday\b|\btoday\b/gi, ' ')
    .replace(/\b\d{1,2}(?:st|nd|rd|th)\b/gi, ' ')
    .replace(NUMBER, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads English "income" and "bill due" sentences. Anything else, anything
 * phrased as a question, or anything that also says it was spent, paid or owed,
 * is null and stays with the agent.
 */
export function detectPersonalRecord(
  transcript: string,
  today: string,
): SpokenPersonalRecord | null {
  const text = transcript.trim();
  // A question about money ("was 5000 credited yesterday?") is not a record of it.
  if (isQuestionPhrase(text)) return null;
  const amountMajor = amountOf(text);
  if (amountMajor === null || SPEND_VERB.test(text)) return null;

  const spoken = spokenCurrencyOf(text);
  const currency = spoken?.code ?? null;
  // The currency is not part of what the money was for: its own span is cut out,
  // never the first look-alike ("got 50 for audit aud" keeps "audit").
  const words = note(
    spoken
      ? `${text.slice(0, spoken.index)} ${text.slice(spoken.index + spoken.token.length)}`
      : text,
  );
  const day = ORDINAL_DAY.exec(text);
  if (/\bdue\b/i.test(text) && day) {
    return words
      ? {
          kind: 'bill',
          amountMajor,
          currency,
          note: words,
          dueDate: dueDateForDay(today, Number(day[1])),
        }
      : null;
  }
  if (INCOME_VERB.test(text)) {
    const category =
      SOURCE_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? IncomeSourceId.Other;
    return {
      kind: 'income',
      amountMajor,
      currency,
      note: words || 'Income',
      category,
      date: incomeDate(text, today),
    };
  }
  return null;
}
