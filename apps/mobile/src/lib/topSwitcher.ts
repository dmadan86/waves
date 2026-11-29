/** Row model for the top switcher sheet (components/standard/TopSwitcherSheet). Pure, so it is testable. */

export interface SwitcherItem {
  id: string;
  title: string;
  subtitle?: string;
  /** Things waiting on this person; 0 or missing draws no badge. */
  count?: number;
  /** Has a settings screen; the gear shows only then. */
  hasSettings?: boolean;
}

export interface SwitcherRow extends SwitcherItem {
  active: boolean;
  /** "30", capped at "99+"; null when there is nothing to show. */
  badge: string | null;
}

export function countBadge(count: number | undefined): string | null {
  if (!count || count < 1) return null;
  return count > 99 ? '99+' : String(Math.floor(count));
}

/** Keeps the caller's order (the first item stays first); marks the active one. */
export function switcherRows(items: readonly SwitcherItem[], activeId: string): SwitcherRow[] {
  return items.map((item) => ({
    ...item,
    active: item.id === activeId,
    badge: countBadge(item.count),
  }));
}
