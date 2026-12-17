/**
 * Group Photos overlay (A88, docs/group-photos.md). A photo added, captioned,
 * linked or deleted offline reads as done at once; a refused mutation did not
 * happen; deleted photos and unlinked bills never reach a screen.
 */

import { describe, expect, it } from 'vitest';

import {
  canManageGroupPhoto,
  emptyMirror,
  enqueue,
  materialiseGroupPhotos,
  MutationKind,
  photosOnExpense,
  reconcile,
  tripPhotoKind,
  type MutationEnvelope,
  type QueuedMutation,
  type SyncChange,
} from '../src/sync/index.js';

const GROUP = 'g-1';
const AT = '2026-12-17T09:00:00Z';

function envelope(
  id: string,
  kind: MutationEnvelope['kind'],
  payload: Record<string, unknown>,
  groupId = GROUP,
): MutationEnvelope {
  return { clientMutationId: id, kind, groupId, clientCreatedAt: AT, payload };
}

function queued(...envelopes: MutationEnvelope[]): QueuedMutation[] {
  let queue: QueuedMutation[] = [];
  for (const item of envelopes) queue = enqueue(queue, item);
  return queue;
}

function serverPhoto(
  id: string,
  createdAt: string,
  over: Record<string, unknown> = {},
): SyncChange {
  return {
    table: 'trip_photos' as SyncChange['table'],
    groupId: GROUP,
    seq: 1,
    row: {
      id,
      group_id: GROUP,
      day: null,
      storage_path: `${GROUP}/${id}.webp`,
      caption: null,
      content_type: 'image/webp',
      created_by: 'member-a',
      created_at: createdAt,
      deleted_at: null,
      updated_seq: 1,
      ...over,
    },
  };
}

function serverLink(
  id: string,
  photoId: string,
  expenseId: string,
  over: Record<string, unknown> = {},
): SyncChange {
  return {
    table: 'trip_photo_links' as SyncChange['table'],
    groupId: GROUP,
    seq: 2,
    row: {
      id,
      photo_id: photoId,
      expense_id: expenseId,
      group_id: GROUP,
      created_by: 'member-a',
      created_at: AT,
      deleted_at: null,
      updated_seq: 2,
      ...over,
    },
  };
}

describe('materialiseGroupPhotos', () => {
  it('shows a photo added with no network, marked pending and already on its bill', () => {
    const add = envelope('m-1', MutationKind.TripPhotoAdd, {
      photoId: 'p-1',
      storagePath: `${GROUP}/p-1.webp`,
      contentType: 'image/webp',
      expenseId: 'e-9',
      day: '2026-12-14',
      caption: ' the view ',
    });
    const rows = materialiseGroupPhotos(emptyMirror(), queued(add), {
      groupId: GROUP,
      meId: 'member-me',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'p-1',
      storagePath: `${GROUP}/p-1.webp`,
      kind: 'image',
      day: '2026-12-14',
      caption: 'the view',
      createdBy: 'member-me',
      expenseIds: ['e-9'],
      pending: true,
    });
  });

  it('reads a PDF as a document', () => {
    const { state } = reconcile(emptyMirror(), [
      serverPhoto('doc', AT, { content_type: 'application/pdf' }),
    ]);
    expect(materialiseGroupPhotos(state, [], { groupId: GROUP })[0]?.kind).toBe('document');
    expect(tripPhotoKind('image/heic')).toBe('image');
  });

  it('carries live links only, so an unlinked bill drops off and a deleted photo is gone', () => {
    const { state } = reconcile(emptyMirror(), [
      serverPhoto('p-1', AT),
      serverPhoto('gone', AT, { deleted_at: AT }),
      serverLink('l-1', 'p-1', 'e-1'),
      serverLink('l-2', 'p-1', 'e-2', { deleted_at: AT }),
      serverLink('l-3', 'gone', 'e-1', { deleted_at: AT }),
    ]);
    const rows = materialiseGroupPhotos(state, [], { groupId: GROUP });
    expect(rows.map((r) => r.id)).toEqual(['p-1']);
    expect(rows[0]?.expenseIds).toEqual(['e-1']);
    expect(photosOnExpense(rows, 'e-1').map((r) => r.id)).toEqual(['p-1']);
    expect(photosOnExpense(rows, 'e-2')).toEqual([]);
  });

  it('applies queued link, unlink, caption and replace over the pulled rows', () => {
    const { state } = reconcile(emptyMirror(), [
      serverPhoto('p-1', AT),
      serverLink('l-1', 'p-1', 'e-1'),
    ]);
    const queue = queued(
      envelope('m-1', MutationKind.TripPhotoLink, { photoId: 'p-1', expenseId: 'e-2' }),
      envelope('m-2', MutationKind.TripPhotoUnlink, { photoId: 'p-1', expenseId: 'e-1' }),
      envelope('m-3', MutationKind.TripPhotoCaption, { photoId: 'p-1', caption: 'Dinner' }),
      envelope('m-4', MutationKind.TripPhotoReplace, {
        photoId: 'p-1',
        storagePath: `${GROUP}/p-1-v2.pdf`,
        contentType: 'application/pdf',
      }),
    );
    const [photo] = materialiseGroupPhotos(state, queue, { groupId: GROUP });
    expect(photo).toMatchObject({
      expenseIds: ['e-2'],
      caption: 'Dinner',
      storagePath: `${GROUP}/p-1-v2.pdf`,
      kind: 'document',
      pending: true,
    });
  });

  it('removes a photo deleted offline at once', () => {
    const { state } = reconcile(emptyMirror(), [serverPhoto('p-1', AT)]);
    const remove = envelope('m-1', MutationKind.TripPhotoDelete, { photoId: 'p-1' });
    expect(materialiseGroupPhotos(state, queued(remove), { groupId: GROUP })).toEqual([]);
  });

  it('skips a refused mutation: it did not happen', () => {
    const { state } = reconcile(emptyMirror(), [serverPhoto('p-1', AT)]);
    const [refused] = queued(envelope('m-1', MutationKind.TripPhotoDelete, { photoId: 'p-1' }));
    const queue = [{ ...refused!, rejection: { code: 'NOT_ALLOWED', message: 'no' } }] as never;
    expect(materialiseGroupPhotos(state, queue, { groupId: GROUP }).map((r) => r.id)).toEqual([
      'p-1',
    ]);
  });

  it('orders newest first and ignores another group', () => {
    const { state } = reconcile(emptyMirror(), [
      serverPhoto('old', '2026-12-14T08:00:00Z'),
      serverPhoto('new', '2026-12-14T10:00:00Z'),
    ]);
    const queue = queued(
      envelope('m-1', MutationKind.TripPhotoAdd, {
        photoId: 'fresh',
        storagePath: `${GROUP}/fresh.webp`,
        contentType: 'image/webp',
      }),
      envelope(
        'm-2',
        MutationKind.TripPhotoAdd,
        { photoId: 'p-x', storagePath: 'g-2/p-x.webp', contentType: 'image/webp' },
        'g-2',
      ),
    );
    const rows = materialiseGroupPhotos(state, queue, { groupId: GROUP });
    expect(rows.map((r) => r.id)).toEqual(['fresh', 'new', 'old']);
  });
});

describe('canManageGroupPhoto', () => {
  it('offers caption, replace and delete to the uploader and admins only', () => {
    const photo = { createdBy: 'member-a' };
    expect(canManageGroupPhoto(photo, { meId: 'member-a', isAdmin: false })).toBe(true);
    expect(canManageGroupPhoto(photo, { meId: 'member-b', isAdmin: true })).toBe(true);
    expect(canManageGroupPhoto(photo, { meId: 'member-b', isAdmin: false })).toBe(false);
    expect(canManageGroupPhoto({ createdBy: null }, { meId: null, isAdmin: false })).toBe(false);
  });
});
