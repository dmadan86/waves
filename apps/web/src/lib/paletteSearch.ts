export interface PaletteItem {
  id: string;
  group: 'actions' | 'goto' | 'groups' | 'people' | 'expenses';
  label: string;
  hint?: string;
  href: string;
}

/** Score 0 = no match. Prefix beats word-start beats substring; all words must hit. */
export function score(text: string, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = text.toLowerCase();
  let total = 0;
  for (const word of q.split(/\s+/)) {
    const at = t.indexOf(word);
    if (at < 0) return 0;
    total += at === 0 ? 3 : t[at - 1] === ' ' ? 2 : 1;
  }
  return total;
}

/** With a query, sections read groups, people, actions, destinations, expenses. */
const RANK: Record<PaletteItem['group'], number> = {
  groups: 0,
  people: 1,
  actions: 2,
  goto: 3,
  expenses: 4,
};
const EXPENSE_CAP = 5;

/**
 * Only the label is searched: an expense's hint is the name of its group, and
 * matching on it made "Joint" return every expense in a group with that word.
 * Sections stay contiguous (the palette prints a heading per run), groups lead,
 * and expenses are capped so they cannot bury everything else.
 */
export function filterItems(items: readonly PaletteItem[], query: string, limit = 24) {
  const ranked = items
    .map((item) => ({ item, s: score(item.label, query) }))
    .filter((x) => x.s > 0);
  if (!query.trim()) return ranked.slice(0, limit).map((x) => x.item);
  const out = ranked.sort((a, b) => RANK[a.item.group] - RANK[b.item.group] || b.s - a.s);
  let expenses = 0;
  return out
    .filter((x) => x.item.group !== 'expenses' || ++expenses <= EXPENSE_CAP)
    .slice(0, limit)
    .map((x) => x.item);
}
