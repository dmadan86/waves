import { type PersonBalanceRow } from '@/data/api';

/**
 * One person and every currency they are unsettled with you in.
 *
 * The mirror returns a row per (person, currency) — currencies never sum
 * (ADR-003), so a person owed in rupees and owing in dollars is two rows. This
 * folds them back into the one human the list shows, keeping each currency's net
 * as its own entry for the row's right edge to stack.
 */
export interface PersonGroup {
  person_key: string;
  display_name: string;
  profile_id: string | null;
  /** A ghost only if every one of their rows is — a real account is proof. */
  is_ghost: boolean;
  entries: PersonBalanceRow[];
  /** The largest single-currency balance, for the amount sort. */
  topAbs: bigint;
  /** Newest activity across their rows, for the recent sort. */
  lastActivityAt: string | null;
  /** One of the three demo friends (`@/demo`) — never a real person, and
   *  never mixed with one: a demo person's rows are always all-demo. */
  is_demo: boolean;
}

export function absBig(v: bigint): bigint {
  return v < 0n ? -v : v;
}

/** Later of two ISO timestamps, ignoring null. */
function laterDate(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return b > a ? b : a;
}

/** Fold the per-currency rows into one entry per person. */
export function groupByPerson(rows: PersonBalanceRow[]): PersonGroup[] {
  const map = new Map<string, PersonGroup>();
  for (const row of rows) {
    let g = map.get(row.person_key);
    if (!g) {
      g = {
        person_key: row.person_key,
        display_name: row.display_name,
        profile_id: row.profile_id,
        is_ghost: true,
        entries: [],
        topAbs: 0n,
        lastActivityAt: null,
        is_demo: false,
      };
      map.set(row.person_key, g);
    }
    g.entries.push(row);
    g.is_ghost = g.is_ghost && row.is_ghost;
    if (row.profile_id) g.profile_id = row.profile_id;
    const abs = absBig(BigInt(row.net));
    if (abs > g.topAbs) g.topAbs = abs;
    g.lastActivityAt = laterDate(g.lastActivityAt, row.last_activity_at);
    g.is_demo = g.is_demo || row.is_demo === true;
  }
  return [...map.values()];
}

export type DirectionFilter = 'all' | 'owed' | 'owe' | 'settled';

/** Keep people with at least one currency running the chosen way (positive net: they owe you). */
export function filterByDirection<T extends { entries: readonly { net: string }[] }>(
  people: readonly T[],
  filter: DirectionFilter,
): T[] {
  if (filter === 'all' || filter === 'settled') return [...people];
  return people.filter((p) =>
    p.entries.some((e) => (filter === 'owed' ? BigInt(e.net) > 0n : BigInt(e.net) < 0n)),
  );
}

/** Directions that actually have someone, so a chip never leads to an empty list. */
export function availableDirections<T extends { entries: readonly { net: string }[] }>(
  people: readonly T[],
): { owed: boolean; owe: boolean } {
  return {
    owed: filterByDirection(people, 'owed').length > 0,
    owe: filterByDirection(people, 'owe').length > 0,
  };
}
