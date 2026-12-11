/**
 * The recent-activity feed as a pure read over the mirror, so the screen hook
 * (`useRecentActivity`) and the watch relay share one definition — and the
 * relay can ask for only the newest few rows, on demand, instead of holding the
 * whole joined feed in memory on every sync.
 */

import {
  byNewest,
  rowsFor,
  SyncTable,
  type CategoryMeta,
  type MemberId,
  type MirrorExpense,
  type MirrorState,
} from '@waves/core';

import { myStake } from './activity';
import { isViewer } from './types';
import type { ActivityActor, ActivityGroup, ActivityRow, ExpenseVersionRow } from './types';

export type RecentActivityRow = ActivityRow & {
  group: ActivityGroup | null;
  /**
   * What this event did to the reader's own balance, when that is knowable: an
   * expense event carries the reader's stake in that bill (positive: they lent,
   * negative: they borrowed) — the same figure the group ledger's expense rows
   * show, so a coloured amount means one thing across the app.
   *
   * Null when the event is not an expense, when the reader is on neither side
   * of the bill, or when no profile id was given. The row then falls back to
   * the payload's neutral total, which belongs to nobody in particular.
   */
  stake: { amount: bigint; currency: string } | null;
  /** The expense's category as it stands now (key and custom-tag display), for
   *  the row's glyph; null when the row is not about a known expense. */
  category: { key: string | null; meta: CategoryMeta | null } | null;
};

/**
 * The recent-activity feed, entirely from the mirror — offline-first (ADR-005).
 *
 * `activity_log` is already pulled into the mirror per group, so the global feed
 * is a read over what is on the phone rather than a network call: it shows the
 * moment the app opens, works with no connection, and never empties because a
 * request failed. The rows are stored raw (no embeds), so the group and the
 * actor are joined back on from the mirrored `groups` and `group_members` — a
 * member row carries its own `profile.display_name`, so a name needs no fetch.
 *
 * Newest-first across every group the phone knows about; the screen paginates
 * this local list rather than asking the server for the next page. `limit`
 * keeps only the newest that many, and joins only those.
 */
export function recentActivity(
  mirror: MirrorState,
  myProfileId: string | null = null,
  limit?: number,
): RecentActivityRow[] {
  const groups = new Map<string, ActivityGroup>();
  // Groups the mirror still holds only to carry their tombstone. Their rows
  // stay in `activity_log` — a delete is a tombstone, not an erasure (ADR-004)
  // — so without this the feed goes on listing what happened in a group that
  // is gone, each row linking to the "Group not found" screen.
  const deleted = new Set<string>();
  for (const row of rowsFor(mirror, SyncTable.Groups)) {
    const g = row as unknown as {
      id: string;
      name: string | null;
      cover_emoji: string | null;
      archived_at: string | null;
      deleted_at: string | null;
      type?: string | null;
      event_template?: string | null;
      custom_tag?: string | null;
    };
    if (g.deleted_at) {
      deleted.add(g.id);
      continue;
    }
    groups.set(g.id, {
      id: g.id,
      name: g.name,
      cover_emoji: g.cover_emoji,
      archived_at: g.archived_at ?? null,
      type: g.type ?? null,
      event_template: g.event_template ?? null,
      custom_tag: g.custom_tag ?? null,
    });
  }

  const actors = new Map<string, ActivityActor>();
  for (const row of rowsFor(mirror, SyncTable.GroupMembers)) {
    const m = row as unknown as {
      id: string;
      profile_id: string | null;
      ghost_name: string | null;
      profile?: { display_name: string | null; avatar_url?: string | null } | null;
    };
    actors.set(m.id, {
      id: m.id,
      profile_id: m.profile_id,
      ghost_name: m.ghost_name,
      profile: m.profile
        ? { display_name: m.profile.display_name, avatar_url: m.profile.avatar_url ?? null }
        : null,
    });
  }

  // The reader's own member id in each group, so an expense event can be told
  // apart into "you lent" and "you borrowed". The same person holds a
  // different member id in every group, hence a map rather than one id.
  const myMemberByGroup = new Map<string, MemberId>();
  if (myProfileId) {
    for (const row of rowsFor(mirror, SyncTable.GroupMembers)) {
      const m = row as unknown as {
        id: MemberId;
        group_id: string;
        profile_id: string | null;
        left_at: string | null;
      };
      if (isViewer(m, myProfileId) && !m.left_at) myMemberByGroup.set(m.group_id, m.id);
    }
  }

  // Every expense the phone holds, by id — an activity row names its object,
  // so the stake is a map lookup rather than a scan per row.
  // Built whoever is reading: the row's category glyph needs it as much as
  // the stake does.
  const expenseById = new Map<string, MirrorExpense>();
  for (const row of rowsFor(mirror, SyncTable.Expenses) as MirrorExpense[]) {
    expenseById.set(row.id, row);
  }

  // Sorted before it is joined: the order depends only on `created_at`, which
  // the join does not touch, so the result is the same — and a caller that
  // wants only the newest few (the watch) joins only those.
  const sorted = [
    ...(rowsFor(mirror, SyncTable.ActivityLog) as unknown as ActivityRow[]),
    ...commentActivity(mirror, actors, expenseById),
  ]
    // A row whose group the mirror has never seen is kept, with a null group —
    // that is the existing "newer build, unknown group" fallback and it reads
    // as a plain line. A row whose group the mirror knows to be deleted is
    // dropped, because there we know the destination is gone.
    .filter((row) => !deleted.has(row.group_id))
    .sort(byNewest((row) => String(row.created_at)));
  // Undo payloads only carry the batch id; the original event records the name.
  const batchNames = new Map<string, unknown>();
  for (const row of sorted) {
    const batchId = resplitBatchId(row);
    if (batchId) batchNames.set(`${row.group_id}:${batchId}`, row.payload.name);
  }
  // The newest "edited" row of each expense: the one whose figures the expense now holds.
  const newestEdit = new Map<string, string>();
  for (const row of sorted)
    if (row.verb === 'edited' && row.object_type === 'expense' && row.object_id)
      if (!newestEdit.has(row.object_id)) newestEdit.set(row.object_id, row.id);
  return (limit === undefined ? sorted : sorted.slice(0, limit)).map((row) => ({
    ...row,
    payload:
      row.verb === 'edited' || row.verb === 'deleted' || row.verb === 'restored'
        ? currentFigures(row, expenseById, newestEdit)
        : row.verb === 'resplit' && !row.payload.currency
          ? { ...row.payload, currency: resplitCurrency(row, expenseById) ?? undefined }
          : row.verb === 'resplit_undone'
            ? {
                ...row.payload,
                name:
                  row.payload.name ??
                  batchNames.get(
                    `${row.group_id}:${row.payload.batchId ?? row.payload.batch_id ?? row.object_id}`,
                  ),
              }
            : row.payload,
    group: groups.get(row.group_id) ?? null,
    actor: row.actor_member_id ? (actors.get(row.actor_member_id) ?? null) : null,
    stake: stakeFor(row, expenseById, myMemberByGroup),
    category: categoryFor(row, expenseById),
  }));
}

/**
 * An "edited" or "deleted" row's payload can carry the amount and name from before the change
 * ("Edited Dinner ₹300" after 300 -> 450). The newest edit, and a delete, show what the expense
 * holds now; older edits keep what they recorded.
 */
export function currentFigures(
  row: ActivityRow,
  expenseById: ReadonlyMap<string, Pick<MirrorExpense, 'currentVersion'>>,
  newestEdit: ReadonlyMap<string, string>,
): ActivityRow['payload'] {
  if (row.object_type !== 'expense' || !row.object_id) return row.payload;
  if (row.verb === 'edited' && newestEdit.get(row.object_id) !== row.id) return row.payload;
  const version = expenseById.get(row.object_id)?.currentVersion;
  if (!version) return row.payload;
  return {
    ...row.payload,
    amount: version.amount,
    currency: version.currency,
    ...(version.description.trim() ? { description: version.description } : {}),
  };
}

/**
 * A re-split row's payload has an amount but no currency, so a USD bill read as
 * rupees. The versions it wrote share its instant and author, so the currency
 * is theirs when they all agree; otherwise null and the caller keeps its fallback.
 */
export function resplitCurrency(
  row: ActivityRow,
  expenseById: ReadonlyMap<string, Pick<MirrorExpense, 'group_id' | 'currentVersion'>>,
): string | null {
  const at = Date.parse(String(row.created_at));
  const found = new Set<string>();
  for (const e of expenseById.values()) {
    const v = e.currentVersion;
    if (
      e.group_id === row.group_id &&
      v &&
      v.author_member_id === row.actor_member_id &&
      Date.parse(v.created_at) === at
    )
      found.add(v.currency);
  }
  return found.size === 1 ? [...found][0]! : null;
}

/** The category of the expense an activity row is about, or null. */
function categoryFor(
  row: ActivityRow,
  expenseById: ReadonlyMap<string, MirrorExpense>,
): RecentActivityRow['category'] {
  if (row.object_type !== 'expense' || !row.object_id) return null;
  const version = expenseById.get(row.object_id)?.currentVersion;
  if (!version) return null;
  return { key: version.category ?? null, meta: version.category_meta ?? null };
}

/**
 * When somebody *else* last did something the reader can see, in ms — 0 when
 * nothing has happened. Drives the red dot on the dashboard's bell: a thing you
 * did yourself is not news. One pass over the log with no sort and no join, so
 * it is cheap enough to run on the dashboard as the mirror moves. Rows from a
 * deleted group are skipped, the same as the feed skips them.
 */
export function newestActivityFromOthers(
  mirror: MirrorState,
  myProfileId: string | null,
  hideCompanies = false,
): number {
  const deleted = new Set<string>();
  for (const row of rowsFor(mirror, SyncTable.Groups)) {
    const g = row as unknown as { id: string; deleted_at: string | null; type?: string | null };
    if (g.deleted_at || (hideCompanies && g.type === 'company')) deleted.add(g.id);
  }
  const mine = new Set<string>();
  if (myProfileId) {
    for (const row of rowsFor(mirror, SyncTable.GroupMembers)) {
      const m = row as unknown as { id: MemberId; profile_id: string | null };
      if (isViewer(m, myProfileId)) mine.add(m.id);
    }
  }
  let newest = 0;
  for (const row of rowsFor(mirror, SyncTable.ActivityLog) as unknown as ActivityRow[]) {
    if (deleted.has(row.group_id)) continue;
    if (row.actor_member_id && mine.has(row.actor_member_id)) continue;
    const at = Date.parse(String(row.created_at));
    if (at > newest) newest = at;
  }
  return newest;
}

/**
 * The same "somebody else did something" signal as `newestActivityFromOthers`,
 * kept per group: group id → ms of the newest row another member wrote. Drives
 * the small unread dot on each group row (`lib/groupUnread`). One pass over the
 * log, no sort and no join, so the dashboard can afford it on every mirror
 * move. A group nobody else has touched is simply absent from the map.
 */
export function newestActivityFromOthersByGroup(
  mirror: MirrorState,
  myProfileId: string | null,
  hideCompanies = false,
): Map<string, number> {
  const deleted = new Set<string>();
  for (const row of rowsFor(mirror, SyncTable.Groups)) {
    const g = row as unknown as { id: string; deleted_at: string | null; type?: string | null };
    if (g.deleted_at || (hideCompanies && g.type === 'company')) deleted.add(g.id);
  }
  // Every member id that is the reader, across all groups: their own rows are
  // never news to them, whichever group they were written in.
  const mine = new Set<string>();
  if (myProfileId) {
    for (const row of rowsFor(mirror, SyncTable.GroupMembers)) {
      const m = row as unknown as { id: MemberId; profile_id: string | null };
      if (isViewer(m, myProfileId)) mine.add(m.id);
    }
  }
  const newest = new Map<string, number>();
  for (const row of rowsFor(mirror, SyncTable.ActivityLog) as unknown as ActivityRow[]) {
    if (deleted.has(row.group_id)) continue;
    if (row.actor_member_id && mine.has(row.actor_member_id)) continue;
    const at = Date.parse(String(row.created_at));
    if (!(at > (newest.get(row.group_id) ?? 0))) continue;
    newest.set(row.group_id, at);
  }
  return newest;
}

/**
 * The reader's stake in the expense an activity row is about, or null when the
 * row is not about an expense they are on. A settled/confirmed row is left
 * null on purpose: a settlement moves money one way and the balance the other,
 * so colouring it by either sign misreads the other — it keeps the neutral
 * total.
 */
function stakeFor(
  row: ActivityRow,
  expenseById: ReadonlyMap<string, MirrorExpense>,
  myMemberByGroup: ReadonlyMap<string, MemberId>,
): { amount: bigint; currency: string } | null {
  if (row.object_type !== 'expense' || !row.object_id) return null;
  const version = expenseById.get(row.object_id)?.currentVersion;
  if (!version) return null;
  const stake = myStake(
    version as unknown as ExpenseVersionRow,
    myMemberByGroup.get(row.group_id) ?? null,
  );
  // A square stake (paid exactly what you owed) has no direction to colour, so
  // it reads as the neutral total rather than a grey zero.
  if (stake === null || stake === 0n) return null;
  return { amount: stake, currency: version.currency };
}

/** Batch events have no individual expense target. Keep their Undo metadata on the row. */
export function resplitBatchId(row: ActivityRow): string | null {
  if (row.verb !== 'resplit') return null;
  const id = row.payload.batchId ?? row.payload.batch_id ?? row.object_id;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/**
 * The ids of the "deleted" expense events that can still be restored: the newest
 * thing that happened to that expense is its deletion. An older delete that a
 * later restore (or a delete after a restore) has overtaken is not offered.
 * Takes the feed newest first, as `recentActivityFrom` returns it. A delete older than the
 * server's 30-day restore window is not offered either (the database would refuse it).
 */
export const RESTORE_WINDOW_MS = 30 * 24 * 3600 * 1000;

/** Whether something deleted at `deletedAt` can still be restored. */
export function withinRestoreWindow(
  deletedAt: string | null | undefined,
  now = Date.now(),
): boolean {
  const at = deletedAt ? Date.parse(deletedAt) : NaN;
  return Number.isFinite(at) && now - at <= RESTORE_WINDOW_MS;
}

export function restorableDeletes(
  rows: readonly Pick<ActivityRow, 'id' | 'verb' | 'object_type' | 'object_id' | 'created_at'>[],
  now = Date.now(),
): ReadonlySet<string> {
  const seen = new Set<string>();
  const out = new Set<string>();
  for (const row of rows) {
    if (row.object_type !== 'expense' || !row.object_id || seen.has(row.object_id)) continue;
    if (!['created', 'edited', 'deleted', 'restored'].includes(row.verb)) continue;
    seen.add(row.object_id);
    if (row.verb === 'deleted' && withinRestoreWindow(String(row.created_at), now)) out.add(row.id);
  }
  return out;
}

type CommentRow = {
  id: string;
  group_id: string;
  expense_id: string;
  author_member_id: string | null;
  deleted_by?: string | null;
  body: string;
  created_at: string | null;
  deleted_at: string | null;
};

const memberName = (a: ActivityActor | undefined) =>
  a?.profile?.display_name?.trim() || a?.ghost_name?.trim() || null;

/**
 * Comments are not in activity_log, so the feed reads them from the mirror: one
 * row when added and, once deleted, one naming who deleted it (its `deleted_by`
 * when the server recorded it). Authors are looked up among every member ever,
 * so a person who has left still reads by name.
 */
function commentActivity(
  mirror: MirrorState,
  actors: ReadonlyMap<string, ActivityActor>,
  expenseById: ReadonlyMap<string, MirrorExpense>,
): ActivityRow[] {
  const out: ActivityRow[] = [];
  // A mirror saved by an older build may not have the table yet.
  if (!mirror.tables[SyncTable.ExpenseComments]) return out;
  for (const c of rowsFor(mirror, SyncTable.ExpenseComments) as unknown as CommentRow[]) {
    const description = expenseById.get(c.expense_id)?.currentVersion?.description ?? '';
    const base = { group_id: c.group_id, object_type: 'comment', object_id: c.expense_id };
    if (c.created_at)
      out.push({
        ...base,
        id: `comment:${c.id}`,
        actor_member_id: c.author_member_id,
        verb: 'commented',
        payload: { description, body: c.deleted_at ? '' : c.body.slice(0, 80) },
        created_at: c.created_at,
      });
    if (c.deleted_at)
      out.push({
        ...base,
        id: `comment-deleted:${c.id}`,
        actor_member_id: c.deleted_by ?? null,
        verb: 'comment_deleted',
        payload: {
          description,
          author:
            c.deleted_by === c.author_member_id
              ? null
              : memberName(actors.get(c.author_member_id ?? '')),
        },
        created_at: c.deleted_at,
      });
  }
  return out;
}
