// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
const rpc = vi.fn();
const upload = vi.fn();
const remove = vi.fn();

vi.mock('@/lib/waves', () => ({
  supabase: {
    functions: { invoke: (...a: unknown[]) => invoke(...a) },
    rpc: (...a: unknown[]) => rpc(...a),
    storage: {
      from: (bucket: string) => ({
        upload: (...a: unknown[]) => upload(bucket, ...a),
        remove: (...a: unknown[]) => remove(bucket, ...a),
      }),
    },
  },
}));

import {
  canAddAttachment,
  attachReceipt,
  fitWithin,
  isAttachable,
  MAX_SOURCE_BYTES,
  removeAttachment,
  shrinkImage,
} from '../../../src/lib/expenseAttachments';
import { editorFromVersion } from '../../../src/lib/expenseEditor';
import {
  putImage,
  removeImage,
  removeRestrictedImage,
  StorageCapError,
} from '../../../src/lib/upload';

const fetchMock = vi.fn();

beforeEach(() => {
  invoke.mockReset();
  rpc.mockReset();
  upload.mockReset();
  remove.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const actions = () =>
  invoke.mock.calls.map((c) => (c[1] as { body: { action: string } }).body.action);

describe('upload: putImage', () => {
  it('uploads straight to storage for an open bucket when R2 is off', async () => {
    upload.mockResolvedValue({ error: null });
    const path = await putImage({
      bucket: 'avatars',
      path: 'p1/a.jpg',
      body: new ArrayBuffer(4),
      contentType: 'image/jpeg',
    });
    expect(path).toBe('p1/a.jpg');
    expect(upload).toHaveBeenCalledWith('avatars', 'p1/a.jpg', expect.any(ArrayBuffer), {
      contentType: 'image/jpeg',
      upsert: true,
    });
    expect(invoke).not.toHaveBeenCalled();
  });

  it('throws the storage message when a direct upload fails', async () => {
    upload.mockResolvedValue({ error: { message: 'bucket full' } });
    await expect(
      putImage({ bucket: 'receipts', path: 'x', body: new Blob(['a']), contentType: 'image/png' }),
    ).rejects.toThrow('bucket full');
  });

  it('refuses a restricted bucket with no subject', async () => {
    await expect(
      putImage({
        bucket: 'expense-attachments',
        path: 'x',
        body: new Blob(['a']),
        contentType: 'image/jpeg',
      }),
    ).rejects.toThrow(/subject/);
  });

  it('signs, PUTs and commits for a restricted bucket', async () => {
    invoke.mockResolvedValue({
      data: { url: 'https://r2/put', headers: { 'x-a': '1' } },
      error: null,
    });
    fetchMock.mockResolvedValue(new Response('', { status: 200 }));
    const out = await putImage({
      bucket: 'expense-attachments',
      path: 'e1/a.jpg',
      body: new Blob(['abc']),
      contentType: 'image/jpeg',
      groupId: 'g1',
      subjectId: 'e1',
    });
    expect(out).toBe('e1/a.jpg');
    expect(actions()).toEqual(['put', 'commit']);
    expect(fetchMock.mock.calls[0]![0]).toBe('https://r2/put');
    expect(fetchMock.mock.calls[0]![1].headers).toMatchObject({
      'content-type': 'image/jpeg',
      'x-a': '1',
    });
    expect(invoke.mock.calls[0]![1].body).toMatchObject({
      contentLength: 3,
      groupId: 'g1',
      subjectId: 'e1',
    });
  });

  it('releases the reservation when the PUT answers non-ok', async () => {
    invoke.mockResolvedValue({ data: { url: 'https://r2/put' }, error: null });
    fetchMock.mockResolvedValue(new Response('', { status: 503 }));
    await expect(
      putImage({
        bucket: 'settlement-proofs',
        path: 's1/a.jpg',
        body: new Blob(['a']),
        contentType: 'image/jpeg',
        subjectId: 's1',
      }),
    ).rejects.toThrow('Upload failed (503)');
    expect(actions()).toEqual(['put', 'release']);
  });

  it('releases and explains when the PUT cannot reach the network', async () => {
    invoke.mockResolvedValue({ data: { url: 'https://r2/put' }, error: null });
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(
      putImage({
        bucket: 'settlement-proofs',
        path: 'p',
        body: new Blob(['a']),
        contentType: 'image/jpeg',
        subjectId: 's1',
      }),
    ).rejects.toThrow('Upload failed: offline');
    expect(actions()).toContain('release');
  });

  it('refuses when the signer gives no url', async () => {
    invoke.mockResolvedValue({ data: null, error: null });
    await expect(
      putImage({
        bucket: 'expense-attachments',
        path: 'p',
        body: new Blob(['a']),
        contentType: 'image/jpeg',
        subjectId: 'e1',
      }),
    ).rejects.toThrow('Could not start the upload');
  });

  it('turns a STORAGE_CAP refusal into StorageCapError', async () => {
    invoke.mockResolvedValue({
      data: null,
      error: { context: new Response(JSON.stringify({ code: 'STORAGE_CAP', message: 'Full up' })) },
    });
    const err = await putImage({
      bucket: 'expense-attachments',
      path: 'p',
      body: new Blob(['a']),
      contentType: 'image/jpeg',
      subjectId: 'e1',
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(StorageCapError);
    expect((err as Error).message).toBe('Full up');
    expect(new StorageCapError().message).toMatch(/free storage limit/);
  });

  it('passes other signer messages through, and falls back when the body is not JSON', async () => {
    const input = {
      bucket: 'expense-attachments' as const,
      path: 'p',
      body: new Blob(['a']),
      contentType: 'image/jpeg',
      subjectId: 'e1',
    };
    invoke.mockResolvedValueOnce({
      data: null,
      error: { context: new Response(JSON.stringify({ message: 'Not a party' })) },
    });
    await expect(putImage(input)).rejects.toThrow('Not a party');
    invoke.mockResolvedValueOnce({ data: null, error: { context: new Response('<html>') } });
    await expect(putImage(input)).rejects.toThrow('Storage request failed');
    invoke.mockResolvedValueOnce({ data: null, error: new Error('boom') });
    await expect(putImage(input)).rejects.toThrow('boom');
  });
});

describe('upload: removal', () => {
  it('removes an open-bucket object from storage and swallows failures', async () => {
    remove.mockRejectedValue(new Error('nope'));
    await expect(removeImage('group-photos', 'g1/logo.webp')).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith('group-photos', ['g1/logo.webp']);
  });

  it('asks the signer to delete a restricted object, never throwing', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('down') });
    await expect(
      removeRestrictedImage('expense-attachments', 'e1', 'e1/a.jpg'),
    ).resolves.toBeUndefined();
    await expect(removeImage('company-entry-images', 'x')).resolves.toBeUndefined();
    expect(invoke.mock.calls.map((c) => c[1].body)).toEqual([
      { action: 'delete', bucket: 'expense-attachments', subjectId: 'e1', path: 'e1/a.jpg' },
      { action: 'delete', bucket: 'company-entry-images', path: 'x' },
    ]);
  });

  it('does nothing to restrict-delete an open bucket', async () => {
    await removeRestrictedImage('avatars', 'p1', 'x');
    expect(invoke).not.toHaveBeenCalled();
  });
});

describe('expenseAttachments', () => {
  it('fits within the edge without enlarging, and gates the picker', async () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(4000, 2000)).toEqual({ width: 2000, height: 1000 });
    expect(fitWithin(1000, 3000, 300)).toEqual({ width: 100, height: 300 });
    expect(isAttachable({ type: 'image/png', size: 10 })).toBe(true);
    expect(isAttachable({ type: 'application/pdf', size: 10 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: 0 })).toBe(false);
    expect(isAttachable({ type: 'image/png', size: MAX_SOURCE_BYTES + 1 })).toBe(false);
  });

  it('falls back to the original file when the image cannot be decoded', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('bad')));
    const file = new File(['x'], 'a.png', { type: '' });
    const out = await shrinkImage(file);
    expect(out.body).toBe(file);
    expect(out.contentType).toBe('image/jpeg');
  });

  it('re-encodes a decoded image as JPEG', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 1000, close }));
    const drawImage = vi.fn();
    const origCreate = document.createElement.bind(document);
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'canvas') {
        Object.assign(el, {
          getContext: () => ({ drawImage }),
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['j'], { type: 'image/jpeg' })),
        });
      }
      return el;
    });
    const out = await shrinkImage(new File(['x'], 'a.png', { type: 'image/png' }));
    spy.mockRestore();
    expect(out.contentType).toBe('image/jpeg');
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 2000, 500);
    expect(close).toHaveBeenCalled();
  });

  it('keeps the original when the canvas has no context or no blob', async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 10, height: 10, close() {} }));
    const origCreate = document.createElement.bind(document);
    let ctx: unknown = null;
    const spy = vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      const el = origCreate(tag);
      if (tag === 'canvas')
        Object.assign(el, {
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(null),
        });
      return el;
    });
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    expect((await shrinkImage(file)).body).toBe(file);
    ctx = { drawImage() {} };
    const out = await shrinkImage(file);
    spy.mockRestore();
    expect(out).toEqual({ body: file, contentType: 'image/png' });
  });

  it('asks whether one more image fits, and surfaces errors', async () => {
    rpc.mockResolvedValueOnce({ data: true, error: null });
    expect(await canAddAttachment('e1')).toBe(true);
    rpc.mockResolvedValueOnce({ data: false, error: null });
    expect(await canAddAttachment('e1')).toBe(false);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'denied' } });
    await expect(canAddAttachment('e1')).rejects.toThrow('denied');
    expect(rpc).toHaveBeenCalledWith('waves_can_add_expense_attachment', { p_expense_id: 'e1' });
  });

  it('refuses to upload once the expense is full', async () => {
    rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(
      attachReceipt({
        groupId: 'g1',
        expenseId: 'e1',
        file: new File(['x'], 'a.jpg'),
        visibility: 'group',
      }),
    ).rejects.toThrow('ATTACHMENT_CAP');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('uploads, then attaches the row', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('x')));
    rpc.mockResolvedValue({ data: true, error: null });
    invoke.mockResolvedValue({ data: { url: 'https://r2/put' }, error: null });
    fetchMock.mockResolvedValue(new Response('', { status: 200 }));
    await attachReceipt({
      groupId: 'g1',
      expenseId: 'e1',
      file: new File(['x'], 'a.png', { type: 'image/png' }),
      visibility: 'parties',
    });
    const attach = rpc.mock.calls.find((c) => c[0] === 'waves_attach_expense_attachment')!;
    expect(attach[1]).toMatchObject({
      p_expense_id: 'e1',
      p_visibility: 'parties',
      p_preview: null,
    });
    expect(attach[1].p_storage_path).toMatch(/^e1\/.+\.png$/);
  });

  it('takes the object back out when the row cannot be written', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('x')));
    rpc
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: 'NOT_A_PARTY' } });
    invoke.mockResolvedValue({ data: { url: 'https://r2/put' }, error: null });
    fetchMock.mockResolvedValue(new Response('', { status: 200 }));
    await expect(
      attachReceipt({
        groupId: 'g1',
        expenseId: 'e1',
        file: new File(['x'], 'a.jpg', { type: 'image/jpeg' }),
        visibility: 'group',
      }),
    ).rejects.toThrow('NOT_A_PARTY');
    expect(actions()).toEqual(['put', 'commit', 'delete']);
  });

  it('soft-deletes then frees the bytes, or stops on error', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    invoke.mockResolvedValue({ data: {}, error: null });
    await removeAttachment({ expenseId: 'e1', attachmentId: 'a1', storagePath: 'e1/a.jpg' });
    expect(rpc).toHaveBeenCalledWith('waves_remove_expense_attachment', { p_attachment_id: 'a1' });
    expect(actions()).toEqual(['delete']);
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'gone' } });
    await expect(
      removeAttachment({ expenseId: 'e1', attachmentId: 'a1', storagePath: 'x' }),
    ).rejects.toThrow('gone');
    expect(actions()).toEqual(['delete']);
  });
});

describe('editorFromVersion', () => {
  const v = (split_params: unknown) =>
    ({ currency: 'INR', split_params }) as unknown as Parameters<typeof editorFromVersion>[0];

  it('reads each split kind back into editor fields', async () => {
    expect(editorFromVersion(v({ kind: 'equal' }))?.kind).toBe('equal');
    expect(editorFromVersion(v({ kind: 'exact', amounts: { m1: 1050, m2: 50 } }))).toMatchObject({
      kind: 'exact',
      exact: { m1: '10.50', m2: '0.50' },
    });
    expect(
      editorFromVersion(v({ kind: 'percent', basisPoints: { m1: 2500, m2: 7500 } }))?.percent,
    ).toEqual({ m1: '25', m2: '75' });
    expect(editorFromVersion(v({ kind: 'shares', weights: { m1: 2, m2: 1 } }))?.weights).toEqual({
      m1: '2',
      m2: '1',
    });
    expect(editorFromVersion(v({ kind: 'adjustment', adjustments: { m1: 200 } }))).toMatchObject({
      kind: 'adjustment',
      adjust: { m1: '2.00' },
    });
  });

  it('reads a family (units) split with each mode', async () => {
    const units = { u1: ['m1', 'm2'], u2: ['m3'] };
    const shares = editorFromVersion(
      v({ kind: 'units', units, weights: { u1: 2, u2: 1 }, mode: 'weights', bySize: true }),
    )!;
    expect(shares.kind).toBe('shares');
    expect(shares.familyBySize).toBe(true);
    expect(shares.weights).toEqual({ u1: '2', u2: '1' });
    expect(shares.snapshot).not.toBeNull();
    expect(
      editorFromVersion(v({ kind: 'units', units, mode: 'exact', amounts: { u1: 100, u2: 0 } }))
        ?.exact,
    ).toEqual({ u1: '1.00', u2: '0.00' });
    expect(
      editorFromVersion(
        v({ kind: 'units', units, mode: 'percent', basisPoints: { u1: 5000, u2: 5000 } }),
      )?.percent,
    ).toEqual({ u1: '50', u2: '50' });
    expect(editorFromVersion(v({ kind: 'units', units }))?.kind).toBe('equal');
  });

  it('gives null for an itemised or unreadable split', async () => {
    expect(
      editorFromVersion(v({ kind: 'itemized', items: [{ total: 100 }], claims: [{}] })),
    ).toBeNull();
    expect(editorFromVersion(v(null))).toBeNull();
    expect(editorFromVersion(v({ kind: 'nope' }))).toBeNull();
  });
});
