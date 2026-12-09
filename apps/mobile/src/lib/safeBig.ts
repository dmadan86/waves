/**
 * `BigInt(value)`, or null when the value is not an integer. A stored or queued
 * amount can be malformed (an older build, a truncated payload); a bare
 * `BigInt()` on one throws inside a render-time memo and the screen crashes on
 * every launch. Callers skip the row on null (see `toSnapshot` in data/hooks).
 */
export function safeBig(value: unknown): bigint | null {
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'bigint') {
    return null;
  }
  try {
    return BigInt(value);
  } catch {
    return null;
  }
}
