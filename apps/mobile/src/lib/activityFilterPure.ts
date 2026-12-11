/**
 * The Activity feed's kind filters (All / Added / Edited / Deleted / Split),
 * its collapsible day sections and its two-tone row headlines, as pure
 * functions so the sorting of events into chips is testable without React.
 *
 * The chips are a coarse cut over the many activity verbs: only the four
 * things people scan a shared ledger for get a chip of their own. Everything
 * else (settlements, comments, joins, group settings) still shows, but only
 * under All, so no event is ever hidden by having no chip to live in.
 */

import { dayHeading, groupByDay, parseMoney } from '@/data/activity';
import { formatDay } from '@/lib/dates/format';

/** A chip in the filter row. `all` is every event, the rest a kind each. */
export type ActivityFilter = 'all' | 'added' | 'edited' | 'deleted' | 'split';

/** The kinds a chip can narrow to — every filter but `all`. */
export type ActivityKind = Exclude<ActivityFilter, 'all'>;

/** The chips in the order the row draws them. */
export const ACTIVITY_FILTERS: readonly ActivityFilter[] = [
  'all',
  'added',
  'edited',
  'deleted',
  'split',
];

/**
 * Which chip (other than All) an event belongs to, or null when it only counts
 * under All.
 *
 *  - added: a bill was added (`added`).
 *  - edited: a bill was edited, including the offline-sync conflict row that
 *    records an edit being replaced (`edited`, `superseded`).
 *  - deleted: a bill was deleted (`deleted`). A deleted comment is about the
 *    conversation, not the ledger, so it stays under All.
 *  - split: shares were re-worked — a departed member's re-split, its undo,
 *    and a bill split without someone who had left (`resplit`,
 *    `resplit_undone`, `left_out`).
 *
 * A restore, a member joining or leaving and every other verb count only
 * under All; the mockup's chips are about bills, and a restore is neither an
 * add nor an edit.
 */
export function activityKind(verb: string): ActivityKind | null {
  switch (verb) {
    case 'added':
      return 'added';
    case 'edited':
    case 'superseded':
      return 'edited';
    case 'deleted':
      return 'deleted';
    case 'resplit':
    case 'resplit_undone':
    case 'left_out':
      return 'split';
    default:
      return null;
  }
}

/** Whether an event shows under a chip. */
export function matchesFilter(verb: string, filter: ActivityFilter): boolean {
  return filter === 'all' || activityKind(verb) === filter;
}

/** How many events each chip would show — one pass, so the chip row costs nothing per chip. */
export function countByFilter(
  entries: readonly { verb: string }[],
): Readonly<Record<ActivityFilter, number>> {
  const counts: Record<ActivityFilter, number> = {
    all: 0,
    added: 0,
    edited: 0,
    deleted: 0,
    split: 0,
  };
  for (const entry of entries) {
    counts.all += 1;
    const kind = activityKind(entry.verb);
    if (kind) counts[kind] += 1;
  }
  return counts;
}

/**
 * A change to who is in the group, worded "Added member" / "Removed member":
 * someone joining or being added reads as added, someone leaving or being
 * removed as removed. Null for every other verb. These count only under All.
 */
export function memberChange(verb: string): 'added' | 'removed' | null {
  switch (verb) {
    case 'joined':
    case 'member_added':
      return 'added';
    case 'member_removed':
    case 'member_left':
      return 'removed';
    default:
      return null;
  }
}

/**
 * The two-tone headline cut into its pieces, in the language's own word order:
 * `template` is the locale's "{verb} {noun}" (or "{noun} {verb}" where the
 * verb comes last), so the coloured verb lands wherever the language puts it.
 * Literal text between the placeholders comes back as plain pieces.
 */
export function headlineParts(
  template: string,
  verb: string,
  noun: string,
): { text: string; verb: boolean }[] {
  const parts: { text: string; verb: boolean }[] = [];
  for (const piece of template.split(/(\{verb\}|\{noun\})/)) {
    if (!piece) continue;
    if (piece === '{verb}') parts.push({ text: verb, verb: true });
    else if (piece === '{noun}') parts.push({ text: noun, verb: false });
    else parts.push({ text: piece, verb: false });
  }
  return parts;
}

/**
 * The amount each edit changed FROM, keyed by the edit row's id.
 *
 * An `edited` row's payload carries only the new figures, so "₹1,200 →
 * ₹1,400" needs the one before it: the amount of the previous added / edited /
 * restored row of the same expense in the feed. Only edits whose amount
 * actually moved (and stayed in the same currency) get an entry; a rename-only
 * edit just shows the amount. Takes the feed newest first, as the mirror
 * returns it, and walks it oldest first.
 */
export function previousAmounts(
  entries: readonly {
    id: string;
    verb: string;
    object_type: string;
    object_id: string | null;
    payload: Record<string, unknown>;
  }[],
): ReadonlyMap<string, string> {
  const last = new Map<string, { amount: string; currency: unknown }>();
  const out = new Map<string, string>();
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const row = entries[i]!;
    if (row.object_type !== 'expense' || !row.object_id) continue;
    if (row.verb !== 'added' && row.verb !== 'edited' && row.verb !== 'restored') continue;
    const amount = typeof row.payload.amount === 'string' ? row.payload.amount.trim() : '';
    if (!amount) continue;
    const before = last.get(row.object_id);
    if (
      row.verb === 'edited' &&
      before &&
      before.amount !== amount &&
      (before.currency === row.payload.currency ||
        before.currency === undefined ||
        row.payload.currency === undefined)
    ) {
      out.set(row.id, before.amount);
    }
    last.set(row.object_id, { amount, currency: row.payload.currency });
  }
  return out;
}

/**
 * A day section's title: "Today · Dec 7, 2026" and "Yesterday · Dec 6, 2026"
 * carry the date beside the word so the reader never has to work out which
 * day "yesterday" was; older days are the plain date ("Dec 5, 2026").
 * Calendar days in the phone's own timezone, like `dayHeading`.
 */
export function dayTitle(locale: string, iso: string, now: number = Date.now()): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  const when = new Date(parsed);
  const midnight = (date: Date): number =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((midnight(new Date(now)) - midnight(when)) / 86_400_000);
  const full = formatDay(when, locale);
  return days === 0 || days === 1 ? `${dayHeading(locale, iso, now)} · ${full}` : full;
}

/** How many of the newest days open expanded; older ones start folded. */
export const DAYS_OPEN_BY_DEFAULT = 2;

/**
 * Whether a day section is open: the reader's own tap wins, otherwise the
 * newest `DAYS_OPEN_BY_DEFAULT` days are open so the feed lands on what just
 * happened without a long history to scroll past.
 */
export function isDayExpanded(index: number, override: boolean | undefined): boolean {
  return override ?? index < DAYS_OPEN_BY_DEFAULT;
}

/**
 * The day sections a chip shows: the feed narrowed to the chip, then cut into
 * days. A day's header counts `entries.length` of the same section its rows
 * come from, so the count always equals the rows under the current chip.
 */
export function feedDays<T extends { verb: string; created_at: string }>(
  entries: readonly T[],
  filter: ActivityFilter,
): { key: string; entries: T[] }[] {
  return groupByDay(
    filter === 'all' ? entries : entries.filter((entry) => matchesFilter(entry.verb, filter)),
  );
}

/** What a bill looked like before it was deleted. */
export type PriorFigures = { amount: string; currency?: string; description?: string };

/**
 * The last known figures of each deleted bill, keyed by the delete row's id.
 *
 * A `deleted` row's payload is empty (the server writes `{}`), and once the
 * expense is gone from the phone there is no version to read it back from. So
 * the amount and name come from the newest added / edited / restored row of the
 * same expense that happened before the delete. Takes the feed newest first, as
 * the mirror returns it, and walks it oldest first.
 */
export function priorFigures(
  entries: readonly {
    id: string;
    verb: string;
    object_type: string;
    object_id: string | null;
    payload: Record<string, unknown>;
  }[],
): ReadonlyMap<string, PriorFigures> {
  const last = new Map<string, PriorFigures>();
  const out = new Map<string, PriorFigures>();
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const row = entries[i]!;
    if (row.object_type !== 'expense' || !row.object_id) continue;
    if (row.verb === 'deleted') {
      const before = last.get(row.object_id);
      if (before) out.set(row.id, before);
      continue;
    }
    if (row.verb !== 'added' && row.verb !== 'edited' && row.verb !== 'restored') continue;
    const amount = typeof row.payload.amount === 'string' ? row.payload.amount.trim() : '';
    if (!amount) continue;
    const named = typeof row.payload.description === 'string' ? row.payload.description.trim() : '';
    const description = named || last.get(row.object_id)?.description;
    last.set(row.object_id, {
      amount,
      ...(typeof row.payload.currency === 'string' ? { currency: row.payload.currency } : {}),
      ...(description ? { description } : {}),
    });
  }
  return out;
}

/** The money a feed row shows, before formatting. */
export type RowAmount = {
  amount: bigint;
  currency: string;
  /** What an edit changed the amount from; null when it did not move. */
  previous: bigint | null;
  /** A deleted bill: struck through, it no longer counts. */
  strike: boolean;
};

/**
 * The amount on a feed row, whoever wrote it: the payload's figure, or for a
 * delete (whose payload has none) the bill's last known figure. A re-split's
 * sentence already counts its bills, so it carries no total. Null when there
 * is no money to show.
 */
export function rowAmount(
  entry: { id: string; verb: string; payload: Record<string, unknown> },
  fallbackCurrency: string | undefined,
  previous: ReadonlyMap<string, string>,
  prior: ReadonlyMap<string, PriorFigures>,
): RowAmount | null {
  if (activityKind(entry.verb) === 'split') return null;
  let parsed = parseMoney(entry.payload, fallbackCurrency);
  if (!parsed && entry.verb === 'deleted') {
    const before = prior.get(entry.id);
    if (before) parsed = parseMoney(before, fallbackCurrency);
  }
  if (!parsed) return null;
  let from: bigint | null = null;
  const prev = previous.get(entry.id);
  if (prev) {
    try {
      from = BigInt(prev.trim());
    } catch {
      from = null;
    }
  }
  return {
    amount: parsed.amount,
    currency: parsed.currency,
    previous: from,
    strike: entry.verb === 'deleted',
  };
}
