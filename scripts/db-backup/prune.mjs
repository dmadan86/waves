// Picks which backup objects to delete. Input: object keys, one per line, on
// stdin (or the exported `select`). Output: keys to delete, one per line.
// Keys look like db/<tier>/YYYY-MM-DD/<file>. Per tier we keep the newest N
// dates (all files of a kept date stay) and delete every file of older dates.
// Anything that does not match the pattern is left alone.
// Byte order: ISO dates and object keys, the same order on every machine.
const byCodeUnit = (a, b) => (a < b ? -1 : Number(a > b));

export const KEEP = { daily: 14, weekly: 8, monthly: 12 };

export function select(keys, keep = KEEP) {
  const byTier = {};
  for (const key of keys) {
    const m = /^db\/(daily|weekly|monthly)\/(\d{4}-\d{2}-\d{2})\/[^/]+$/.exec(key.trim());
    if (!m) continue;
    ((byTier[m[1]] ??= {})[m[2]] ??= []).push(key.trim());
  }
  const doomed = [];
  for (const [tier, dates] of Object.entries(byTier)) {
    const old = Object.keys(dates).sort(byCodeUnit).reverse().slice(keep[tier]);
    for (const d of old) doomed.push(...dates[d]);
  }
  return doomed.sort(byCodeUnit);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  for (const k of select(input.split('\n'))) console.log(k);
}
