/**
 * The group Photos tab's rules (A88, docs/group-photos.md), kept pure so they
 * are tested without a phone: which pictures the grid holds, how a filter chip
 * narrows them, how they fall into day rows, who may change one, how full the
 * storage meter reads, and which bills the link picker offers first.
 *
 * The grid is one list made from three stores on the sync mirror:
 *
 * - group photos (`trip_photos`, with their bill links), every member sees;
 * - bill attachments (`expense_attachments`), group or party-only by RLS, so a
 *   party-only row a viewer may not see never reached this phone and is simply
 *   absent here (nothing hints it exists);
 * - legacy kept bills (the fixed-key `receipts` object), which have no row of
 *   their own. The image audit (`expense_image_events`, kind `receipt`) is the
 *   only trace on the phone, so a bill counts while its last receipt event is
 *   `added`. A bill kept before the audit existed has no event and is not shown
 *   here; it still shows on the bill.
 *
 * No imports from React Native: the screens and the tests both read this.
 */

import { amountMatches } from './expenseSearch';

/**
 * The group types with a Photos tab: trips, events, friends, other and a
 * Family home. Not a company (it has Files), and not a couple, whose ledger is
 * end-to-end encrypted while photos are stored readable by the group.
 */
export const PHOTO_GROUP_TYPES: readonly string[] = ['trip', 'event', 'friends', 'other', 'home'];

export function groupHasPhotos(type: string | null | undefined): boolean {
  return PHOTO_GROUP_TYPES.includes(type ?? '');
}

/** Where a grid picture is stored, and so which actions it has. */
export type GridPhotoSource = 'groupPhoto' | 'attachment' | 'receipt';

/** The storage bucket each source lives in. */
export type GridPhotoBucket = 'trip-photos' | 'expense-attachments' | 'receipts';

export interface GridPhoto {
  /** Unique across sources: `<source>:<id>`. */
  readonly key: string;
  readonly source: GridPhotoSource;
  /** The photo id, the attachment id, or (for a kept bill) the expense id. */
  readonly id: string;
  readonly groupId: string;
  readonly bucket: GridPhotoBucket;
  /** The object key in `bucket`. */
  readonly path: string;
  /** The expense a restricted attachment is signed by; null for the others. */
  readonly subjectId: string | null;
  /** A PDF is a document tile, never decoded as an image. */
  readonly kind: 'image' | 'document';
  readonly contentType: string | null;
  readonly createdAt: string | null;
  /** The calendar day it is filed under, 'YYYY-MM-DD'. */
  readonly day: string;
  readonly caption: string | null;
  /** The member who added it, when known. */
  readonly addedBy: string | null;
  /** The bills it is on. A bill photo is on exactly its own bill. */
  readonly expenseIds: readonly string[];
  /** Only the people on the bill can see it (a `parties` attachment). */
  readonly isPrivate: boolean;
  /** Some change to it exists only in this phone's queue. */
  readonly pending: boolean;
  /** A tiny stored stand-in to draw before the bytes arrive. */
  readonly preview: string | null;
}

export interface AlbumPhotoInput {
  readonly id: string;
  readonly groupId: string;
  readonly storagePath: string;
  readonly contentType: string;
  readonly kind: 'image' | 'document';
  readonly day: string | null;
  readonly caption: string | null;
  readonly createdBy: string | null;
  readonly createdAt: string | null;
  readonly expenseIds: readonly string[];
  readonly pending: boolean;
}

export interface AttachmentInput {
  readonly id: string;
  readonly expense_id: string;
  readonly group_id: string;
  readonly storage_path: string;
  readonly visibility?: string | null;
  readonly uploader_member_id?: string | null;
  readonly preview?: string | null;
  readonly created_at?: string | null;
  readonly deleted_at?: string | null;
}

export interface ImageEventInput {
  readonly expense_id: string;
  readonly group_id: string;
  readonly kind: string;
  readonly action: string;
  readonly actor_member_id?: string | null;
  readonly created_at?: string | null;
}

export interface ExpenseInput {
  readonly id: string;
  readonly deleted_at: string | null;
  readonly currentVersion: {
    readonly expense_date: string;
    readonly author_member_id?: string | null;
    readonly payers?: readonly { readonly member_id: string }[];
  } | null;
}

/** Where a kept bill lives: the same key `expenseReceiptPath` builds. */
export function keptBillPath(groupId: string, expenseId: string): string {
  return `${groupId}/${expenseId}.jpg`;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function dayPart(value: string | null | undefined): string | null {
  if (!value) return null;
  const head = value.slice(0, 10);
  return DAY_RE.test(head) ? head : null;
}

/**
 * Every picture the viewer can see in one group, newest day first.
 *
 * `dayOf` turns an instant into the phone's local day (injected so a test can
 * pin the zone). A bill photo is filed under its bill's day, because that is
 * the day it is about; a group photo under the day it was given, else the day
 * it was added. A photo on a deleted bill keeps its place but loses that link;
 * an attachment or kept bill of a deleted bill is gone with it.
 */
export function unionGroupPhotos(input: {
  readonly groupId: string;
  readonly album: readonly AlbumPhotoInput[];
  readonly attachments: readonly AttachmentInput[];
  readonly imageEvents: readonly ImageEventInput[];
  readonly expenses: readonly ExpenseInput[];
  readonly dayOf: (iso: string) => string;
  /**
   * The viewer's member id. A party-only attachment shows only while the
   * viewer is still a party (payer or author) of its bill: the mirror keeps a
   * row it once synced after the server stops sending it, so RLS alone cannot
   * hide it. Null (viewer unknown) hides every party-only attachment.
   */
  readonly viewerId?: string | null;
}): GridPhoto[] {
  const { groupId, dayOf } = input;
  const viewerId = input.viewerId ?? null;
  const liveDay = new Map<string, string>();
  const parties = new Set<string>();
  for (const expense of input.expenses) {
    const version = expense.currentVersion;
    if (expense.deleted_at !== null || !version) continue;
    liveDay.set(expense.id, dayPart(version.expense_date) ?? '');
    const onBill =
      viewerId !== null &&
      (version.author_member_id === viewerId ||
        (version.payers ?? []).some((payer) => payer.member_id === viewerId));
    if (onBill) parties.add(expense.id);
  }
  // An instant to the phone's day; a bare day stays as it is; nothing is ''.
  const when = (iso: string | null | undefined): string =>
    !iso ? '' : DAY_RE.test(iso) ? iso : dayOf(iso);

  const out: GridPhoto[] = [];

  for (const photo of input.album) {
    if (photo.groupId !== groupId) continue;
    out.push({
      key: `groupPhoto:${photo.id}`,
      source: 'groupPhoto',
      id: photo.id,
      groupId,
      bucket: 'trip-photos',
      path: photo.storagePath,
      subjectId: null,
      kind: photo.kind,
      contentType: photo.contentType,
      createdAt: photo.createdAt,
      day: dayPart(photo.day) ?? when(photo.createdAt),
      caption: photo.caption,
      addedBy: photo.createdBy,
      expenseIds: photo.expenseIds.filter((id) => liveDay.has(id)),
      isPrivate: false,
      pending: photo.pending,
      preview: null,
    });
  }

  for (const row of input.attachments) {
    if (row.group_id !== groupId) continue;
    if (row.deleted_at !== null && row.deleted_at !== undefined) continue;
    const billDay = liveDay.get(row.expense_id);
    if (billDay === undefined || !row.storage_path) continue;
    if (row.visibility === 'parties' && !parties.has(row.expense_id)) continue;
    out.push({
      key: `attachment:${row.id}`,
      source: 'attachment',
      id: row.id,
      groupId,
      bucket: 'expense-attachments',
      path: row.storage_path,
      subjectId: row.expense_id,
      kind: 'image',
      contentType: null,
      createdAt: row.created_at ?? null,
      day: billDay || when(row.created_at),
      caption: null,
      addedBy: row.uploader_member_id ?? null,
      expenseIds: [row.expense_id],
      isPrivate: row.visibility === 'parties',
      pending: false,
      preview: row.preview ?? null,
    });
  }

  // The last receipt event per bill decides whether its kept bill exists.
  const lastReceipt = new Map<string, ImageEventInput>();
  for (const event of input.imageEvents) {
    if (event.group_id !== groupId || event.kind !== 'receipt') continue;
    const seen = lastReceipt.get(event.expense_id);
    if (!seen || (event.created_at ?? '') >= (seen.created_at ?? '')) {
      lastReceipt.set(event.expense_id, event);
    }
  }
  for (const [expenseId, event] of lastReceipt) {
    if (event.action !== 'added') continue;
    const billDay = liveDay.get(expenseId);
    if (billDay === undefined) continue;
    out.push({
      key: `receipt:${expenseId}`,
      source: 'receipt',
      id: expenseId,
      groupId,
      bucket: 'receipts',
      path: keptBillPath(groupId, expenseId),
      subjectId: null,
      kind: 'image',
      contentType: null,
      createdAt: event.created_at ?? null,
      day: billDay || when(event.created_at),
      caption: null,
      addedBy: event.actor_member_id ?? null,
      expenseIds: [expenseId],
      isPrivate: false,
      pending: false,
      preview: null,
    });
  }

  return out.sort(newestFirst);
}

/** The grid's order: newest day first, then newest added, then by key (stable). */
export function newestFirst(
  a: Pick<GridPhoto, 'day' | 'createdAt' | 'key'>,
  b: Pick<GridPhoto, 'day' | 'createdAt' | 'key'>,
): number {
  if (a.day !== b.day) return a.day < b.day ? 1 : -1;
  const ac = a.createdAt ?? '';
  const bc = b.createdAt ?? '';
  if (ac !== bc) return ac < bc ? 1 : -1;
  return a.key < b.key ? 1 : a.key > b.key ? -1 : 0;
}

// ─────────────────────────────────────────────────────────── filters ──

export type PhotoFilter = 'all' | 'bills' | 'photos' | 'mine';

export const PHOTO_FILTERS: readonly PhotoFilter[] = ['all', 'bills', 'photos', 'mine'];

/** Whether a picture belongs under a chip. Bills and photos split the grid in two. */
export function matchesFilter(
  photo: Pick<GridPhoto, 'expenseIds' | 'addedBy'>,
  filter: PhotoFilter,
  meId: string | null,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'bills':
      return photo.expenseIds.length > 0;
    case 'photos':
      return photo.expenseIds.length === 0;
    case 'mine':
      return meId !== null && photo.addedBy === meId;
  }
}

export function filterPhotos<T extends Pick<GridPhoto, 'expenseIds' | 'addedBy'>>(
  photos: readonly T[],
  filter: PhotoFilter,
  meId: string | null,
): T[] {
  return photos.filter((photo) => matchesFilter(photo, filter, meId));
}

/** How many pictures each chip holds, so the chip can say so. */
export function filterCounts(
  photos: readonly Pick<GridPhoto, 'expenseIds' | 'addedBy'>[],
  meId: string | null,
): Record<PhotoFilter, number> {
  const counts: Record<PhotoFilter, number> = { all: 0, bills: 0, photos: 0, mine: 0 };
  for (const photo of photos) {
    for (const filter of PHOTO_FILTERS) if (matchesFilter(photo, filter, meId)) counts[filter]++;
  }
  return counts;
}

/** A `?filter=` value read back, anything unknown as All. */
export function photoFilterFromParam(value: string | null | undefined): PhotoFilter {
  return PHOTO_FILTERS.includes(value as PhotoFilter) ? (value as PhotoFilter) : 'all';
}

// ──────────────────────────────────────────────────────────── rows ──

export type GridRow<T> =
  | { readonly kind: 'month'; readonly key: string; readonly month: string }
  | { readonly kind: 'day'; readonly key: string; readonly day: string; readonly count: number }
  | { readonly kind: 'tiles'; readonly key: string; readonly items: readonly T[] };

/**
 * The grid as list rows: a month heading where the month changes, a day
 * heading with its count, then the day's pictures `columns` to a row. One list
 * of rows rather than a multi-column list with full-width headers, so every
 * row is a plain FlashList item and a heading never lands mid-row.
 */
export function gridRows<T extends Pick<GridPhoto, 'key' | 'day'>>(
  photos: readonly T[],
  columns = 3,
): GridRow<T>[] {
  const rows: GridRow<T>[] = [];
  let month = '';
  let i = 0;
  while (i < photos.length) {
    const day = photos[i]!.day;
    let end = i;
    while (end < photos.length && photos[end]!.day === day) end++;
    const thisMonth = day.slice(0, 7);
    if (thisMonth !== month) {
      month = thisMonth;
      rows.push({ kind: 'month', key: `m:${thisMonth}`, month: thisMonth });
    }
    rows.push({ kind: 'day', key: `d:${day}`, day, count: end - i });
    for (let at = i; at < end; at += columns) {
      const items = photos.slice(at, Math.min(at + columns, end));
      rows.push({ kind: 'tiles', key: `t:${items[0]!.key}`, items });
    }
    i = end;
  }
  return rows;
}

// ───────────────────────────────────────────────────────── who may ──

export interface PhotoViewer {
  readonly meId: string | null;
  readonly isAdmin: boolean;
}

/**
 * Whether to offer caption, Replace and Delete on a picture. A group photo:
 * whoever added it, or a group admin (the server decides; this only decides
 * what to show). A bill photo is managed on its bill, where the party-only
 * rules live, so the Photos tab never offers to change one.
 */
export function canManagePhoto(
  photo: Pick<GridPhoto, 'source' | 'addedBy'>,
  viewer: PhotoViewer,
): boolean {
  if (photo.source !== 'groupPhoto') return false;
  if (viewer.isAdmin) return true;
  return viewer.meId !== null && photo.addedBy === viewer.meId;
}

/** Anyone in the group may put a group photo on bills. A bill photo stays on its bill. */
export function canLinkPhoto(photo: Pick<GridPhoto, 'source'>): boolean {
  return photo.source === 'groupPhoto';
}

// ───────────────────────────────────────────────────────── storage ──

export type StorageLevel = 'ok' | 'near' | 'full';

/** From this share of the cap the meter turns amber. */
export const STORAGE_NEAR = 0.8;

/** How full the uploader's own storage is. An unknown cap reads as fine. */
export function storageLevel(usedBytes: number, capBytes: number): StorageLevel {
  if (!(capBytes > 0)) return 'ok';
  if (usedBytes >= capBytes) return 'full';
  return usedBytes / capBytes >= STORAGE_NEAR ? 'near' : 'ok';
}

/**
 * How many of a batch, taken in order, fit in what is left. A batch that will
 * not all fit uploads what does and says how many were left out; the server is
 * still the boundary (a picture's real size is only known once it is encoded).
 */
export function fitBatch(sizes: readonly number[], remainingBytes: number): number {
  let left = remainingBytes;
  let fits = 0;
  for (const size of sizes) {
    if (size > left) break;
    left -= size;
    fits++;
  }
  return fits;
}

/** The bytes a base64 string decodes to, without decoding it. */
export function base64Bytes(base64: string): number {
  const clean = base64.replace(/\s/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

// ─────────────────────────────────────────────────── bill picker ──

export interface BillChoice {
  readonly id: string;
  readonly title: string;
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly amountMinor: bigint;
  readonly minorDigits: number;
}

/**
 * The link picker's two lists: bills from the picture's own day first (a
 * dinner's photos were almost always taken that day), then the rest, newest
 * first. A query keeps the bills whose title contains it, or whose amount
 * starts with the number typed.
 */
export function billChoices<T extends BillChoice>(
  bills: readonly T[],
  photoDay: string | null,
  query: string,
): { readonly sameDay: T[]; readonly others: T[] } {
  const needle = query.trim().toLowerCase();
  const matching = needle
    ? bills.filter(
        (bill) =>
          bill.title.toLowerCase().includes(needle) ||
          amountMatches(needle, bill.amountMinor, bill.minorDigits),
      )
    : [...bills];
  matching.sort((a, b) => (a.date === b.date ? 0 : a.date < b.date ? 1 : -1));
  const sameDay = photoDay ? matching.filter((bill) => bill.date === photoDay) : [];
  const others = photoDay ? matching.filter((bill) => bill.date !== photoDay) : matching;
  return { sameDay, others };
}

/**
 * What a confirm in the picker changes: the bills to link and to unlink, from
 * what the picture is on now and what is ticked.
 */
export function linkChanges(
  current: readonly string[],
  ticked: ReadonlySet<string> | readonly string[],
): { readonly link: string[]; readonly unlink: string[] } {
  const next = new Set(ticked);
  const now = new Set(current);
  return {
    link: [...next].filter((id) => !now.has(id)),
    unlink: current.filter((id) => !next.has(id)),
  };
}
