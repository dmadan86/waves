import { describe, expect, it } from 'vitest';

import {
  base64Bytes,
  billChoices,
  canLinkPhoto,
  canManagePhoto,
  filterCounts,
  filterPhotos,
  fitBatch,
  gridRows,
  groupHasPhotos,
  keptBillPath,
  linkChanges,
  photoFilterFromParam,
  storageLevel,
  unionGroupPhotos,
  type AlbumPhotoInput,
  type AttachmentInput,
  type ExpenseInput,
  type GridPhoto,
  type ImageEventInput,
} from '@/lib/groupPhotoGrid';

const G = 'g1';
const dayOf = (iso: string) => iso.slice(0, 10);

const expense = (
  id: string,
  date: string,
  deleted = false,
  party: { author?: string; payers?: string[] } = { author: 'me' },
): ExpenseInput => ({
  id,
  deleted_at: deleted ? '2026-11-20T00:00:00Z' : null,
  currentVersion: {
    expense_date: date,
    author_member_id: party.author ?? null,
    payers: (party.payers ?? []).map((member_id) => ({ member_id })),
  },
});

const album = (over: Partial<AlbumPhotoInput> & { id: string }): AlbumPhotoInput => ({
  groupId: G,
  storagePath: `${G}/${over.id}.webp`,
  contentType: 'image/webp',
  kind: 'image',
  day: null,
  caption: null,
  createdBy: 'm1',
  createdAt: '2026-11-14T10:00:00Z',
  expenseIds: [],
  pending: false,
  ...over,
});

const attachment = (over: Partial<AttachmentInput> & { id: string }): AttachmentInput => ({
  expense_id: 'e1',
  group_id: G,
  storage_path: `${G}/e1/${over.id}.webp`,
  visibility: 'group',
  uploader_member_id: 'm2',
  preview: null,
  created_at: '2026-11-15T09:00:00Z',
  deleted_at: null,
  ...over,
});

const event = (over: Partial<ImageEventInput> & { expense_id: string }): ImageEventInput => ({
  group_id: G,
  kind: 'receipt',
  action: 'added',
  actor_member_id: 'm3',
  created_at: '2026-11-13T08:00:00Z',
  ...over,
});

const union = (input: {
  album?: AlbumPhotoInput[];
  attachments?: AttachmentInput[];
  imageEvents?: ImageEventInput[];
  expenses?: ExpenseInput[];
  viewerId?: string | null;
}) =>
  unionGroupPhotos({
    groupId: G,
    album: input.album ?? [],
    attachments: input.attachments ?? [],
    imageEvents: input.imageEvents ?? [],
    expenses: input.expenses ?? [],
    dayOf,
    viewerId: input.viewerId === undefined ? 'me' : input.viewerId,
  });

describe('groupHasPhotos', () => {
  it('is on for trips, events, friends, other and Family homes', () => {
    for (const type of ['trip', 'event', 'friends', 'other', 'home']) {
      expect(groupHasPhotos(type)).toBe(true);
    }
  });

  it('is off for companies, couples and an unknown type', () => {
    expect(groupHasPhotos('company')).toBe(false);
    expect(groupHasPhotos('couple')).toBe(false);
    expect(groupHasPhotos(null)).toBe(false);
  });
});

describe('unionGroupPhotos', () => {
  it('shows a party-only bill photo only while the viewer is a party of the bill', () => {
    const attachments = [attachment({ id: 'a1', visibility: 'parties' })];
    const keys = (expenses: ExpenseInput[], viewerId?: string | null) =>
      union({ attachments, expenses, viewerId }).map((p) => p.key);
    // Author, then payer: a party.
    expect(keys([expense('e1', '2026-11-14')])).toEqual(['attachment:a1']);
    expect(keys([expense('e1', '2026-11-14', false, { author: 'm9', payers: ['me'] })])).toEqual([
      'attachment:a1',
    ]);
    // Taken off the bill but still in the group: the cached row stays hidden.
    expect(keys([expense('e1', '2026-11-14', false, { author: 'm9', payers: ['m8'] })])).toEqual(
      [],
    );
    // An unknown viewer sees no party-only photo.
    expect(keys([expense('e1', '2026-11-14')], null)).toEqual([]);
    // A group-wide bill photo is never filtered.
    expect(
      union({
        attachments: [attachment({ id: 'a2' })],
        expenses: [expense('e1', '2026-11-14', false, { author: 'm9' })],
      }).map((p) => p.key),
    ).toEqual(['attachment:a2']);
  });

  it('puts group photos, bill attachments and kept bills in one list, newest day first', () => {
    const photos = union({
      album: [album({ id: 'p1', createdAt: '2026-11-12T10:00:00Z' })],
      attachments: [attachment({ id: 'a1', expense_id: 'e1' })],
      imageEvents: [event({ expense_id: 'e2' })],
      expenses: [expense('e1', '2026-11-14'), expense('e2', '2026-11-13')],
    });
    expect(photos.map((p) => p.key)).toEqual(['attachment:a1', 'receipt:e2', 'groupPhoto:p1']);
    expect(photos.map((p) => p.day)).toEqual(['2026-11-14', '2026-11-13', '2026-11-12']);
  });

  it('files a bill photo under its bill day, a group photo under its own day', () => {
    const [bill, own] = union({
      album: [album({ id: 'p1', day: '2026-11-10', createdAt: '2026-11-16T10:00:00Z' })],
      attachments: [attachment({ id: 'a1', created_at: '2026-11-18T09:00:00Z' })],
      expenses: [expense('e1', '2026-11-11')],
    });
    expect(bill?.day).toBe('2026-11-11');
    expect(own?.day).toBe('2026-11-10');
  });

  it('describes each source with its bucket, path and signing subject', () => {
    const photos = union({
      album: [album({ id: 'p1' })],
      attachments: [attachment({ id: 'a1', visibility: 'parties' })],
      imageEvents: [event({ expense_id: 'e2' })],
      expenses: [expense('e1', '2026-11-14'), expense('e2', '2026-11-13')],
    });
    const by = (key: string) => photos.find((p) => p.key === key)!;
    expect(by('groupPhoto:p1')).toMatchObject({ bucket: 'trip-photos', subjectId: null });
    expect(by('attachment:a1')).toMatchObject({
      bucket: 'expense-attachments',
      subjectId: 'e1',
      isPrivate: true,
      expenseIds: ['e1'],
      addedBy: 'm2',
    });
    expect(by('receipt:e2')).toMatchObject({
      bucket: 'receipts',
      path: keptBillPath(G, 'e2'),
      expenseIds: ['e2'],
      addedBy: 'm3',
    });
  });

  it('drops a removed attachment, and anything on a deleted bill', () => {
    const photos = union({
      attachments: [
        attachment({ id: 'gone', deleted_at: '2026-11-15T10:00:00Z' }),
        attachment({ id: 'onDeleted', expense_id: 'e9' }),
      ],
      imageEvents: [event({ expense_id: 'e9' })],
      expenses: [expense('e1', '2026-11-14'), expense('e9', '2026-11-14', true)],
    });
    expect(photos).toEqual([]);
  });

  it('keeps a group photo whose bill was deleted, without that link', () => {
    const [photo] = union({
      album: [album({ id: 'p1', expenseIds: ['e1', 'e9'] })],
      expenses: [expense('e1', '2026-11-14'), expense('e9', '2026-11-14', true)],
    });
    expect(photo?.expenseIds).toEqual(['e1']);
  });

  it('shows a kept bill only while its last receipt event is an add', () => {
    const photos = union({
      imageEvents: [
        event({ expense_id: 'e1', action: 'added', created_at: '2026-11-13T08:00:00Z' }),
        event({ expense_id: 'e1', action: 'removed', created_at: '2026-11-13T09:00:00Z' }),
        event({ expense_id: 'e2', action: 'removed', created_at: '2026-11-13T08:00:00Z' }),
        event({ expense_id: 'e2', action: 'added', created_at: '2026-11-13T09:00:00Z' }),
        event({ expense_id: 'e3', kind: 'attachment' }),
      ],
      expenses: [
        expense('e1', '2026-11-13'),
        expense('e2', '2026-11-13'),
        expense('e3', '2026-11-13'),
      ],
    });
    expect(photos.map((p) => p.key)).toEqual(['receipt:e2']);
  });

  it('ignores rows of other groups (a party-only row never arrived at all)', () => {
    const photos = union({
      album: [album({ id: 'p1', groupId: 'other' })],
      attachments: [attachment({ id: 'a1', group_id: 'other' })],
      expenses: [expense('e1', '2026-11-14')],
    });
    expect(photos).toEqual([]);
  });

  it('marks a PDF as a document tile', () => {
    const [photo] = union({
      album: [album({ id: 'p1', contentType: 'application/pdf', kind: 'document' })],
    });
    expect(photo?.kind).toBe('document');
  });
});

describe('filters', () => {
  const photos = [
    { key: 'a', expenseIds: ['e1'], addedBy: 'me' },
    { key: 'b', expenseIds: [], addedBy: 'me' },
    { key: 'c', expenseIds: [], addedBy: 'other' },
    { key: 'd', expenseIds: ['e2', 'e3'], addedBy: null },
  ];

  it('splits the grid into bills and photos, and finds mine', () => {
    expect(filterPhotos(photos, 'all', 'me').map((p) => p.key)).toEqual(['a', 'b', 'c', 'd']);
    expect(filterPhotos(photos, 'bills', 'me').map((p) => p.key)).toEqual(['a', 'd']);
    expect(filterPhotos(photos, 'photos', 'me').map((p) => p.key)).toEqual(['b', 'c']);
    expect(filterPhotos(photos, 'mine', 'me').map((p) => p.key)).toEqual(['a', 'b']);
  });

  it('counts each chip', () => {
    expect(filterCounts(photos, 'me')).toEqual({ all: 4, bills: 2, photos: 2, mine: 2 });
  });

  it('matches nothing as mine before the viewer is known', () => {
    expect(filterPhotos(photos, 'mine', null)).toEqual([]);
  });

  it('reads a filter param, anything unknown as all', () => {
    expect(photoFilterFromParam('bills')).toBe('bills');
    expect(photoFilterFromParam('nope')).toBe('all');
    expect(photoFilterFromParam(undefined)).toBe('all');
  });
});

describe('gridRows', () => {
  const at = (key: string, day: string) => ({ key, day });

  it('heads each month and day, then rows of three', () => {
    const rows = gridRows([
      at('1', '2026-12-02'),
      at('2', '2026-12-02'),
      at('3', '2026-12-02'),
      at('4', '2026-12-02'),
      at('5', '2026-12-01'),
      at('6', '2026-11-30'),
    ]);
    expect(rows.map((row) => row.kind)).toEqual([
      'month',
      'day',
      'tiles',
      'tiles',
      'day',
      'tiles',
      'month',
      'day',
      'tiles',
    ]);
    expect(rows[1]).toMatchObject({ kind: 'day', day: '2026-12-02', count: 4 });
    const tiles = rows.filter((row) => row.kind === 'tiles');
    expect(tiles.map((row) => row.items.map((item) => item.key))).toEqual([
      ['1', '2', '3'],
      ['4'],
      ['5'],
      ['6'],
    ]);
  });

  it('gives every row a unique key', () => {
    const rows = gridRows([at('1', '2026-12-02'), at('2', '2026-12-01'), at('3', '2026-11-01')]);
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
  });

  it('is empty for no photos', () => {
    expect(gridRows([])).toEqual([]);
  });
});

describe('who may change a photo', () => {
  const photo = (source: GridPhoto['source'], addedBy: string | null) => ({ source, addedBy });

  it('lets the uploader and an admin manage a group photo', () => {
    expect(canManagePhoto(photo('groupPhoto', 'me'), { meId: 'me', isAdmin: false })).toBe(true);
    expect(canManagePhoto(photo('groupPhoto', 'other'), { meId: 'me', isAdmin: true })).toBe(true);
    expect(canManagePhoto(photo('groupPhoto', 'other'), { meId: 'me', isAdmin: false })).toBe(
      false,
    );
  });

  it('never matches an unknown viewer to an unknown uploader', () => {
    expect(canManagePhoto(photo('groupPhoto', null), { meId: null, isAdmin: false })).toBe(false);
  });

  it('leaves bill photos to the bill, even for their uploader or an admin', () => {
    expect(canManagePhoto(photo('attachment', 'me'), { meId: 'me', isAdmin: true })).toBe(false);
    expect(canManagePhoto(photo('receipt', 'me'), { meId: 'me', isAdmin: true })).toBe(false);
  });

  it('links group photos only', () => {
    expect(canLinkPhoto({ source: 'groupPhoto' })).toBe(true);
    expect(canLinkPhoto({ source: 'attachment' })).toBe(false);
    expect(canLinkPhoto({ source: 'receipt' })).toBe(false);
  });
});

describe('storage', () => {
  const MB = 1024 * 1024;

  it('turns amber from 80% and red when full', () => {
    expect(storageLevel(10 * MB, 25 * MB)).toBe('ok');
    expect(storageLevel(20 * MB, 25 * MB)).toBe('near');
    expect(storageLevel(25 * MB, 25 * MB)).toBe('full');
    expect(storageLevel(26 * MB, 25 * MB)).toBe('full');
  });

  it('reads an unknown cap as fine', () => {
    expect(storageLevel(5 * MB, 0)).toBe('ok');
  });

  it('fits a batch in order until the next one would not', () => {
    expect(fitBatch([100, 200, 300], 350)).toBe(2);
    expect(fitBatch([400, 10], 350)).toBe(0);
    expect(fitBatch([], 0)).toBe(0);
  });

  it('measures base64 without decoding', () => {
    expect(base64Bytes('')).toBe(0);
    expect(base64Bytes('YQ==')).toBe(1);
    expect(base64Bytes('YWI=')).toBe(2);
    expect(base64Bytes('YWJj')).toBe(3);
  });
});

describe('bill picker', () => {
  const bill = (id: string, title: string, date: string, amountMinor: bigint) => ({
    id,
    title,
    date,
    amountMinor,
    minorDigits: 2,
  });
  const bills = [
    bill('a', 'Dinner at Ramiro', '2026-11-14', 12600n),
    bill('b', 'Tram 28 day passes', '2026-11-14', 3400n),
    bill('c', 'Oceanario tickets', '2026-11-13', 9500n),
    bill('d', 'Alfama apartment', '2026-11-12', 54000n),
  ];

  it('puts the photo day first, then the rest newest first', () => {
    const { sameDay, others } = billChoices(bills, '2026-11-14', '');
    expect(sameDay.map((b) => b.id)).toEqual(['a', 'b']);
    expect(others.map((b) => b.id)).toEqual(['c', 'd']);
  });

  it('lists everything as others when the photo has no day', () => {
    const { sameDay, others } = billChoices(bills, null, '');
    expect(sameDay).toEqual([]);
    expect(others.map((b) => b.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('searches by title or amount', () => {
    expect(billChoices(bills, null, 'tram').others.map((b) => b.id)).toEqual(['b']);
    expect(billChoices(bills, null, '540').others.map((b) => b.id)).toEqual(['d']);
  });

  it('turns ticks into links and unlinks', () => {
    expect(linkChanges(['a', 'b'], new Set(['b', 'c']))).toEqual({ link: ['c'], unlink: ['a'] });
    expect(linkChanges([], ['a'])).toEqual({ link: ['a'], unlink: [] });
    expect(linkChanges(['a'], [])).toEqual({ link: [], unlink: ['a'] });
  });
});
