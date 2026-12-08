/**
 * Plain UTF-16 code-unit order: what `Array.prototype.sort()` does with no
 * comparator, spelled out. Use it for ids, ISO dates, currency codes and keys
 * where the order must be identical on every device and in every locale
 * (signatures, canonical forms, deterministic tie-breaks). Text a person reads
 * wants `localeCompare` instead.
 */
export function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
