/**
 * Group Photos (A88): the `trip_photo.*` mutations.
 *
 * Each is a thin call to a definer RPC as the caller; who may do what is
 * decided there (20270419090000_group_photos). What this covers is the
 * boundary: the arguments each RPC receives, that a malformed id, a video or a
 * bad day is refused before any call, and that a database refusal comes back
 * as a rejection carrying its own code rather than as a crash.
 *
 * Driven with a stubbed Supabase client: no Deno, no network, no database.
 */

import { describe, expect, it, vi } from 'vitest';

import { SyncSession } from './index.ts';

const OWNER = 'owner-profile-id';
const GROUP_ID = '99999999-8888-7777-6666-555555555555';
const PHOTO = '11111111-2222-3333-4444-555555555555';
const EXPENSE = '33333333-2222-3333-4444-555555555555';
const PATH = `${GROUP_ID}/${PHOTO}.webp`;

function caller(error: { message: string } | null = null) {
  const rpc = vi.fn(() => Promise.resolve({ data: null, error }));
  return { client: { rpc } as never, rpc };
}

function service() {
  const from = vi.fn(() => {
    const builder: Record<string, unknown> = { insert: () => Promise.resolve({ error: null }) };
    builder.select = () => builder;
    builder.eq = () => builder;
    builder.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return builder;
  });
  return { from } as never;
}

function mutation(kind: string, payload: Record<string, unknown>) {
  return {
    clientMutationId: `${kind}-1`,
    kind,
    groupId: GROUP_ID,
    seq: 1,
    clientCreatedAt: '2026-12-17T10:00:00.000Z',
    payload,
  } as never;
}

async function run(kind: string, payload: Record<string, unknown>, error?: { message: string }) {
  const scoped = caller(error ?? null);
  const session = new SyncSession(scoped.client, service(), OWNER);
  const outcome = await session.apply(mutation(kind, payload));
  return { outcome: outcome as { status: string; code?: string }, rpc: scoped.rpc };
}

describe('group photo mutations', () => {
  it('adds a photo, already on a bill, with its type and day', async () => {
    const { rpc } = await run('trip_photo.add', {
      photoId: PHOTO,
      storagePath: PATH,
      contentType: 'image/webp',
      expenseId: EXPENSE,
      day: '2026-12-14',
      caption: '  The view ',
    });
    expect(rpc).toHaveBeenCalledWith('waves_add_trip_photo', {
      p_group_id: GROUP_ID,
      p_storage_path: PATH,
      p_photo_id: PHOTO,
      p_expense_id: EXPENSE,
      p_day: '2026-12-14',
      p_caption: 'The view',
      p_content_type: 'image/webp',
    });
  });

  it('adds a PDF with no bill and no day', async () => {
    const { rpc } = await run('trip_photo.add', {
      photoId: PHOTO,
      storagePath: `${GROUP_ID}/bill.pdf`,
      contentType: 'application/pdf',
    });
    expect(rpc).toHaveBeenCalledWith(
      'waves_add_trip_photo',
      expect.objectContaining({
        p_expense_id: null,
        p_day: null,
        p_content_type: 'application/pdf',
      }),
    );
  });

  it('captions, links, unlinks, replaces and deletes', async () => {
    const caption = await run('trip_photo.caption', { photoId: PHOTO, caption: null });
    expect(caption.rpc).toHaveBeenCalledWith('waves_set_trip_photo_caption', {
      p_photo_id: PHOTO,
      p_caption: null,
    });
    const link = await run('trip_photo.link', { photoId: PHOTO, expenseId: EXPENSE });
    expect(link.rpc).toHaveBeenCalledWith('waves_link_trip_photo', {
      p_photo_id: PHOTO,
      p_expense_id: EXPENSE,
    });
    const unlink = await run('trip_photo.unlink', { photoId: PHOTO, expenseId: EXPENSE });
    expect(unlink.rpc).toHaveBeenCalledWith('waves_unlink_trip_photo', {
      p_photo_id: PHOTO,
      p_expense_id: EXPENSE,
    });
    const replace = await run('trip_photo.replace', {
      photoId: PHOTO,
      storagePath: `${GROUP_ID}/v2.jpg`,
      contentType: 'image/jpeg',
    });
    expect(replace.rpc).toHaveBeenCalledWith('waves_replace_trip_photo_image', {
      p_photo_id: PHOTO,
      p_new_path: `${GROUP_ID}/v2.jpg`,
      p_content_type: 'image/jpeg',
    });
    const remove = await run('trip_photo.delete', { photoId: PHOTO });
    expect(remove.rpc).toHaveBeenCalledWith('waves_remove_trip_photo', { p_photo_id: PHOTO });
  });

  it('refuses a video, a bad id or a bad day without calling the database', async () => {
    const video = await run('trip_photo.add', {
      photoId: PHOTO,
      storagePath: `${GROUP_ID}/clip.mp4`,
      contentType: 'video/mp4',
    });
    expect(video.outcome.status).toBe('rejected');
    expect(video.rpc).not.toHaveBeenCalled();

    const badId = await run('trip_photo.link', { photoId: 'nope', expenseId: EXPENSE });
    expect(badId.outcome.status).toBe('rejected');
    expect(badId.rpc).not.toHaveBeenCalled();

    const badDay = await run('trip_photo.add', {
      photoId: PHOTO,
      storagePath: PATH,
      contentType: 'image/webp',
      day: '14/12/2026',
    });
    expect(badDay.outcome.status).toBe('rejected');
    expect(badDay.rpc).not.toHaveBeenCalled();
  });

  it("passes the database's refusal through with its code", async () => {
    const refused = await run(
      'trip_photo.delete',
      { photoId: PHOTO },
      { message: 'NOT_ALLOWED: only whoever added it or a group admin can change this' },
    );
    expect(refused.outcome.status).toBe('rejected');
    expect(refused.outcome.code).toBe('NOT_ALLOWED');
  });
});
