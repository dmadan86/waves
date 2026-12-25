/**
 * "Was it 30,044, 3,004 or 344?" — when the heard amount may be a mis-heard
 * number, the amounts it could have been, most likely first, at most three.
 * Null when the amount is clear and nothing needs asking. Pure: the caller
 * parses the recogniser's other readings and reads the person's usual spend.
 *
 * Asked when any of these holds:
 *  - the sentence has a long run of typed digits with a doubled digit
 *    (30044: a noisy room repeats and drops digits);
 *  - the recogniser's other readings carry different amounts;
 *  - the amount is over 10x what this person usually spends on it.
 */

export const MAX_AMOUNT_OPTIONS = 3;

/** The typical figure's multiple above which the amount is doubted. */
const OUTLIER_FACTOR = 10n;

export interface AmountCandidatesInput {
  /** The words heard. */
  heard: string;
  /** The amount read from them, in minor units. */
  amountMinor: bigint;
  /** Minor units per major unit of the amount's currency (100 for rupees). */
  scale: bigint;
  /** The amounts the recogniser's other readings gave, in its order. */
  alternativeAmounts?: readonly bigint[];
  /** The person's median for this kind of spend, in minor units, when known. */
  typicalMinor?: bigint | null;
}

/** 30044 -> 3004 (last run shortened), 344 (zeros dropped), 3044 (first run shortened). */
export function digitVariants(digits: string): string[] {
  const out: string[] = [];
  const runs = [...digits.matchAll(/(\d)\1+/g)];
  const shorten = (m: RegExpMatchArray): string =>
    digits.slice(0, m.index) + m[1] + digits.slice((m.index ?? 0) + m[0].length);
  const last = runs[runs.length - 1];
  if (last) out.push(shorten(last));
  const zeros = runs.find((m) => m[1] === '0');
  if (zeros)
    out.push(digits.slice(0, zeros.index) + digits.slice((zeros.index ?? 0) + zeros[0].length));
  for (const m of runs) out.push(shorten(m));
  return out.filter((v) => v !== '' && v !== digits);
}

export function amountCandidates(input: AmountCandidatesInput): bigint[] | null {
  const { heard, amountMinor, scale, alternativeAmounts = [], typicalMinor = null } = input;
  if (amountMinor <= 0n) return null;
  const found: bigint[] = [amountMinor];
  const add = (value: bigint): void => {
    if (value > 0n && !found.includes(value)) found.push(value);
  };

  // (b) The recogniser's other readings that disagree.
  for (const alt of alternativeAmounts) add(alt);

  // (a) A typed run of digits that could have lost or gained a repeated digit.
  for (const run of heard.match(/\d{5,}/g) ?? []) {
    if (!/(\d)\1/.test(run) || BigInt(run) * scale !== amountMinor) continue;
    for (const variant of digitVariants(run)) add(BigInt(variant) * scale);
  }

  // (c) Far above what this person spends on it: offer the tenth and the hundredth.
  if (typicalMinor && typicalMinor > 0n && amountMinor > typicalMinor * OUTLIER_FACTOR) {
    add(amountMinor / 10n);
    if (amountMinor > typicalMinor * OUTLIER_FACTOR * 10n) add(amountMinor / 100n);
  }

  return found.length > 1 ? found.slice(0, MAX_AMOUNT_OPTIONS) : null;
}

/** The median of the amounts, or null with fewer than three to go on. */
export function medianMinor(amounts: readonly bigint[]): bigint | null {
  if (amounts.length < 3) return null;
  const sorted = [...amounts].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return sorted[Math.floor(sorted.length / 2)] ?? null;
}
