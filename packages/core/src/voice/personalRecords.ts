/**
 * Personal records spoken in a sentence that is not an expense: money that came
 * in ("got 5000 from Kumar", "salary 60000 came in") and a bill due later
 * ("electricity 2400 due on the 10th"). The agent proposes them as `add_income`
 * and `add_bill`; this module holds the pure rules both sides share, plus a small
 * on-device reader so the phone never books such a sentence as a past expense.
 */

import { IncomeSourceId } from '../personal/sources';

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

export type SpokenPersonalRecord =
  | { kind: 'income'; amountMajor: number; note: string; category: string }
  | { kind: 'bill'; amountMajor: number; note: string; dueDate: string };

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

const note = (text: string): string =>
  text
    .replace(/\b\d{1,2}(?:st|nd|rd|th)\b/gi, ' ')
    .replace(NUMBER, ' ')
    .replace(FILLER, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Reads English "income" and "bill due" sentences. Anything else, or anything
 * that also says it was spent, paid or owed, is null and stays with the agent.
 */
export function detectPersonalRecord(
  transcript: string,
  today: string,
): SpokenPersonalRecord | null {
  const text = transcript.trim();
  const amountMajor = amountOf(text);
  if (amountMajor === null || SPEND_VERB.test(text)) return null;

  const day = ORDINAL_DAY.exec(text);
  if (/\bdue\b/i.test(text) && day) {
    const words = note(text);
    return words
      ? { kind: 'bill', amountMajor, note: words, dueDate: dueDateForDay(today, Number(day[1])) }
      : null;
  }
  if (INCOME_VERB.test(text)) {
    const category =
      SOURCE_WORDS.find(([pattern]) => pattern.test(text))?.[1] ?? IncomeSourceId.Other;
    return { kind: 'income', amountMajor, note: note(text) || 'Income', category };
  }
  return null;
}
