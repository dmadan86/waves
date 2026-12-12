/** Small bigint statistics for the forecast. Pure; integer maths only (truncating). */

const sorted = (v: readonly bigint[]): bigint[] =>
  [...v].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

export const sumOf = (v: readonly bigint[]): bigint => v.reduce((s, x) => s + x, 0n);

/** Middle value (mean of the two middles for an even count). 0 for none. */
export function median(v: readonly bigint[]): bigint {
  if (v.length === 0) return 0n;
  const s = sorted(v);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2n;
}

/** 25th percentile with linear interpolation: position (n-1)/4. 0 for none. */
export function percentile25(v: readonly bigint[]): bigint {
  if (v.length === 0) return 0n;
  const s = sorted(v);
  const pos = s.length - 1;
  const lo = pos >> 2;
  const rem = BigInt(pos % 4);
  const a = s[lo]!;
  const b = s[Math.min(lo + 1, s.length - 1)]!;
  return a + ((b - a) * rem) / 4n;
}

/** Mean without the single highest and lowest value (needs 3+; otherwise the median). */
export function trimmedMean(v: readonly bigint[]): bigint {
  if (v.length < 3) return median(v);
  const s = sorted(v).slice(1, -1);
  return sumOf(s) / BigInt(s.length);
}

/** Whole-number floor division that also works for negatives. */
export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n !== b < 0n ? q - 1n : q;
}
export const ceilDiv = (a: bigint, b: bigint): bigint => -floorDiv(-a, b);
