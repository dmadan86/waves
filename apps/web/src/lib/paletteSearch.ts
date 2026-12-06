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

export function filterItems(items: readonly PaletteItem[], query: string, limit = 24) {
  return items
    .map((item) => ({ item, s: score(`${item.label} ${item.hint ?? ''}`, query) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.item);
}
