import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind, SyncTable } from '@waves/core';

import { render, resetHarness, type CapturedMutation } from './support/hookHarness';

vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});
vi.mock(
  '@tanstack/react-query',
  async () => (await import('./support/hookHarness')).fakeReactQuery,
);

const s = vi.hoisted(() => ({
  mutate: vi.fn(async (..._a: unknown[]) => undefined),
  viewer: { meId: 'm1', isAdmin: false } as Record<string, unknown>,
  album: [] as unknown[],
  expenses: [] as unknown[],
  rows: {} as Record<string, unknown[]>,
  union: vi.fn((input: Record<string, unknown>) => input),
  usage: vi.fn(async () => ({ used: 1, cap: 2 })),
  r2: true,
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  materialiseGroupPhotos: (_m: unknown, _q: unknown, o: { groupId: string; meId: string }) =>
    s.album.map((p) => ({ ...(p as object), seenBy: o.meId })),
  materialiseExpenses: () => s.expenses,
  rowsFor: (_m: unknown, table: string) => s.rows[table] ?? [],
  canManageGroupPhoto: (photo: { uploaderId: string }, viewer: { meId: string }) =>
    photo.uploaderId === viewer.meId,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
vi.mock('@/data/api', () => ({ myStorageUsage: s.usage }));
vi.mock('@/data/familyDependents', () => ({ useFamilyViewer: () => s.viewer }));
vi.mock('@/lib/dates/day', () => ({ localDayKey: (ms: number) => `day:${ms}` }));
vi.mock('@/lib/groupPhotoGrid', () => ({ unionGroupPhotos: s.union }));
vi.mock('@/lib/storage', () => ({ r2Enabled: () => s.r2 }));
vi.mock('@/sync', () => ({ useSync: () => ({ mirror: {}, queue: [], mutate: s.mutate }) }));

const mod = await import('../src/data/groupPhotos');

function expense(id: string, extra: Record<string, unknown> = {}, version: unknown = {}) {
  return {
    id,
    deleted_at: null,
    ...extra,
    currentVersion:
      version === null
        ? null
        : {
            amount: '1250',
            currency: 'INR',
            description: 'Dinner',
            category: 'food',
            expense_date: '2026-12-01T00:00:00Z',
            payers: [{ member_id: 'm2', amount: '1250' }],
            shares: [
              { member_id: 'm1', amount: '625' },
              { member_id: 'm2', amount: '625' },
            ],
            ...(version as object),
          },
  };
}

beforeEach(() => {
  resetHarness();
  s.mutate.mockClear();
  s.union.mockClear();
  s.album = [{ id: 'p1', uploaderId: 'm1', expenseIds: ['e1'] }];
  s.expenses = [];
  s.rows = {};
  s.r2 = true;
});

describe('photo reads', () => {
  it('materialises photos for the viewer and filters a bill’s photos', () => {
    s.album = [
      { id: 'p1', uploaderId: 'm1', expenseIds: ['e1'] },
      { id: 'p2', uploaderId: 'm2', expenseIds: [] },
    ];
    const photos = render(() => mod.useGroupPhotos('g1'));
    expect(photos.map((p) => (p as unknown as { seenBy: string }).seenBy)).toEqual(['m1', 'm1']);
    const onBill = render(() => mod.useExpensePhotos('g1', 'e1'));
    expect(onBill.map((p) => p.id)).toEqual(['p1']);
  });
  it('decides what the viewer may manage', () => {
    const can = render(() => mod.useCanManageGroupPhoto('g1'));
    expect(can({ uploaderId: 'm1' } as never)).toBe(true);
    expect(can({ uploaderId: 'm9' } as never)).toBe(false);
  });
});

describe('photo writes', () => {
  it('adds a photo with a fresh or given id and null defaults', async () => {
    const add = render(() => mod.useAddGroupPhoto('g1')) as unknown as CapturedMutation<
      Record<string, unknown>,
      string
    >;
    await expect(
      add.mutationFn({ storagePath: 'a/b.jpg', contentType: 'image/jpeg' }),
    ).resolves.toBe('uuid-1');
    expect(s.mutate).toHaveBeenCalledWith(MutationKind.TripPhotoAdd, 'g1', {
      photoId: 'uuid-1',
      storagePath: 'a/b.jpg',
      contentType: 'image/jpeg',
      expenseId: null,
      day: null,
      caption: null,
    });
    await expect(
      add.mutationFn({
        photoId: 'mine',
        storagePath: 'x.pdf',
        contentType: 'application/pdf',
        expenseId: 'e1',
        day: '2026-12-01',
        caption: 'hi',
      }),
    ).resolves.toBe('mine');
    expect(s.mutate.mock.calls[1]![2]).toMatchObject({ expenseId: 'e1', caption: 'hi' });
  });
  it('captions, links each bill, unlinks, replaces and deletes', async () => {
    const cap = render(() => mod.useSetGroupPhotoCaption('g1')) as unknown as CapturedMutation;
    await cap.mutationFn({ photoId: 'p1', caption: null });
    const link = render(() => mod.useLinkGroupPhoto('g1')) as unknown as CapturedMutation;
    await link.mutationFn({ photoId: 'p1', expenseIds: ['e1', 'e2'] });
    const unlink = render(() => mod.useUnlinkGroupPhoto('g1')) as unknown as CapturedMutation;
    await unlink.mutationFn({ photoId: 'p1', expenseId: 'e1' });
    const replace = render(() => mod.useReplaceGroupPhoto('g1')) as unknown as CapturedMutation;
    await replace.mutationFn({ photoId: 'p1', storagePath: 'n.jpg', contentType: 'image/png' });
    const del = render(() => mod.useDeleteGroupPhoto('g1')) as unknown as CapturedMutation;
    await del.mutationFn('p1');
    expect(s.mutate.mock.calls.map((c) => c[0])).toEqual([
      MutationKind.TripPhotoCaption,
      MutationKind.TripPhotoLink,
      MutationKind.TripPhotoLink,
      MutationKind.TripPhotoUnlink,
      MutationKind.TripPhotoReplace,
      MutationKind.TripPhotoDelete,
    ]);
    expect(s.mutate.mock.calls[2]![2]).toEqual({ photoId: 'p1', expenseId: 'e2' });
    expect(s.mutate.mock.calls[5]![2]).toEqual({ photoId: 'p1' });
  });
});

describe('useGroupPhotoGrid', () => {
  it('builds bills by id (skipping deleted / versionless) and unions the grid inputs', () => {
    s.expenses = [
      expense('e1'),
      expense('e2', { deleted_at: '2026-12-02' }),
      expense('e3', {}, null),
      expense('e4', {}, { amount: 'oops', shares: [{ member_id: 'm1', amount: 'bad' }] }),
      expense('e5', {}, { description: null, currency: 'JPY', shares: [] }),
    ];
    s.rows = {
      [SyncTable.ExpenseAttachments]: [{ id: 'a1' }],
      [SyncTable.ExpenseImageEvents]: [{ id: 'i1' }],
    };
    const grid = render(() => mod.useGroupPhotoGrid('g1'));
    expect([...grid.bills.keys()]).toEqual(['e1', 'e4', 'e5']);
    expect(grid.bills.get('e1')).toMatchObject({
      title: 'Dinner',
      date: '2026-12-01',
      amountMinor: 1250n,
      minorDigits: 2,
      payerIds: ['m2'],
      myShareMinor: 625n,
    });
    expect(grid.bills.get('e4')).toMatchObject({ amountMinor: 0n, myShareMinor: 0n });
    expect(grid.bills.get('e5')).toMatchObject({ title: '', minorDigits: 0, myShareMinor: 0n });
    const input = s.union.mock.calls[0]![0] as {
      groupId: string;
      attachments: unknown[];
      imageEvents: unknown[];
      viewerId: string;
      dayOf: (iso: string) => string;
    };
    expect(input).toMatchObject({
      groupId: 'g1',
      attachments: [{ id: 'a1' }],
      imageEvents: [{ id: 'i1' }],
      viewerId: 'm1',
    });
    expect(input.dayOf('not a date')).toBe('');
    expect(input.dayOf('2026-12-01T00:00:00Z')).toBe(`day:${Date.parse('2026-12-01T00:00:00Z')}`);
  });
});

describe('useStorageUsage', () => {
  it('asks only where R2 counts bytes', async () => {
    const q = render(() => mod.useStorageUsage()) as unknown as {
      options: { queryKey: unknown[]; enabled: boolean; queryFn: () => Promise<unknown> };
    };
    expect(q.options.queryKey).toEqual(['storage-usage']);
    expect(q.options.enabled).toBe(true);
    await expect(q.options.queryFn()).resolves.toEqual({ used: 1, cap: 2 });
    s.r2 = false;
    expect(
      (render(() => mod.useStorageUsage()) as unknown as { options: { enabled: boolean } }).options
        .enabled,
    ).toBe(false);
  });
});
