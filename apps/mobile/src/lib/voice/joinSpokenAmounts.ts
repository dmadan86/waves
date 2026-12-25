/**
 * "three hundred forty four" is often heard as "300 and 44". When the sentence holds exactly two
 * bare amounts, the first a round hundred/thousand/lakh/crore and the second smaller than that
 * unit, it is one spoken number (344). Words may sit before the first amount or after the last
 * ("300 and 44 for lunch", "lunch 300 and 44"): one description for both. Words between the
 * amounts ("300 for lunch and 44 for tea", "lunch 300 and tea 44") mean two expenses. The
 * two-expense reading stays available as a choice.
 */

const UNITS = [10_000_000, 100_000, 1_000, 100];
/** Words that may sit between (or around) the amounts without describing an expense. */
const FILLER = new Set(['and', '&', 'rupees', 'rupee', 'rs', 'inr', 'dollars', 'dollar', 'bucks']);

const JOINERS = new Set(['and', '&']);
/** A description may follow the amounts: "300 and 44 for lunch". */
const PREPOSITIONS = new Set(['for', 'on', 'at', 'to', 'in', 'from', 'with', 'of']);

export interface JoinedAmounts {
  /** The sentence with the two amounts read as one number. */
  text: string;
  /** What was heard, as two separate amounts. */
  first: number;
  second: number;
}

export function joinSpokenAmounts(text: string): JoinedAmounts | null {
  const symbol = /[₹$€£]/.exec(text)?.[0] ?? '';
  const tokens = text
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[₹$€£]/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/[.,;!?]+$/, ''))
    .filter(Boolean);
  const at = tokens.flatMap((token, index) => (/^\d+$/.test(token) ? [index] : []));
  const [i, j] = at;
  if (at.length !== 2 || i === undefined || j === undefined) return null;
  // Only "and" between the amounts: any other word (tea, dollars) describes the first one alone.
  if (!tokens.slice(i + 1, j).every((token) => JOINERS.has(token))) return null;
  // A count or sub-unit right after ("2 samosas", "44 cents") means the second is its own amount.
  const next = tokens[j + 1];
  if (next !== undefined && !FILLER.has(next) && !PREPOSITIONS.has(next)) return null;
  const first = Number(tokens[i]);
  const second = Number(tokens[j]);
  const unit = UNITS.find((u) => first >= u && first % u === 0);
  // 300 and 44 yes; 300 and 500 no (500 is not below the hundreds place); 350 and 44 no.
  if (!unit || second <= 0 || second >= unit) return null;
  const joined = [...tokens.slice(0, i), `${symbol}${first + second}`, ...tokens.slice(j + 1)].join(
    ' ',
  );
  return { text: joined, first, second };
}
