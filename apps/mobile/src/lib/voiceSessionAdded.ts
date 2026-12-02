/** The voice screen's "Added" list: this session's adds, newest first. Pure, so it is testable. */

export interface HasId {
  readonly id: string;
}

/** A new add goes on top; an edit of one already listed replaces it in place. */
export function upsertAdded<T extends HasId>(list: readonly T[], next: T): T[] {
  return list.some((item) => item.id === next.id)
    ? list.map((item) => (item.id === next.id ? next : item))
    : [next, ...list];
}

/** Undo took the expense away: it is no longer something this session added. */
export function removeAdded<T extends HasId>(list: readonly T[], id: string | null): T[] {
  return id === null ? [...list] : list.filter((item) => item.id !== id);
}
