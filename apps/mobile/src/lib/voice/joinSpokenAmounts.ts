/**
 * "three hundred forty four" is often heard as "300 and 44". When the sentence is only two bare
 * amounts, the first a round hundred/thousand/lakh/crore and the second smaller than that unit,
 * it is one spoken number (344). A description anywhere ("300 for lunch and 44 for tea") keeps
 * them apart. The two-expense reading stays available as a choice.
 */

const UNITS = [10_000_000, 100_000, 1_000, 100];
/** Words that may sit around bare amounts without describing an expense. */
const FILLER = new Set(['and', '&', 'rupees', 'rupee', 'rs', 'inr', 'dollars', 'dollar', 'bucks']);

export interface JoinedAmounts {
  /** The sentence with the two amounts read as one number. */
  text: string;
  /** What was heard, as two separate amounts. */
  first: number;
  second: number;
}

export function joinSpokenAmounts(text: string): JoinedAmounts | null {
  const tokens = text
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[₹$€£]/g, ' ')
    .split(/\s+/)
    .map((token) => token.replace(/[.,;!?]+$/, ''))
    .filter(Boolean);
  const numbers: number[] = [];
  for (const token of tokens) {
    if (/^\d+$/.test(token)) numbers.push(Number(token));
    else if (!FILLER.has(token)) return null;
  }
  if (numbers.length !== 2) return null;
  const [first, second] = numbers as [number, number];
  const unit = UNITS.find((u) => first % u === 0 && first >= u);
  // The first must be a round multiple of its own unit's size: 300, 2000, 100000, not 350.
  if (!unit || second <= 0 || second >= unit) return null;
  // 2000 and 500 reads 2500, so the second may fill any lower place, but not repeat one: 300 and 44
  // yes; 300 and 500 no (500 is not below the 100s place).
  return { text: String(first + second), first, second };
}
