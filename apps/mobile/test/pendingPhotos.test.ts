import { describe, expect, it, vi } from 'vitest';

import { keepPendingPhotos, pendingPhotoExt } from '@/lib/pendingPhotos';

const two = [
  { key: 'a', uri: 'file:///a.jpg' },
  { key: 'b', uri: 'file:///b.jpg' },
];

describe('keepPendingPhotos', () => {
  it('keeps each photo under the new id, numbered in order', async () => {
    const attach = vi.fn(async () => undefined);
    const failed = await keepPendingPhotos('v1', two, attach, () => undefined);
    expect(failed).toBe(0);
    expect(attach.mock.calls).toEqual([
      ['v1', two[0], 1],
      ['v1', two[1], 2],
    ]);
  });

  it('reports and skips a photo that fails, and never throws', async () => {
    const report = vi.fn();
    const attach = vi.fn(async (_id: string, p: { key: string }) => {
      if (p.key === 'a') throw new Error('disk full');
    });
    const failed = await keepPendingPhotos('v1', two, attach, report);
    expect(failed).toBe(1);
    expect(report).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(2);
  });
});

describe('pendingPhotoExt', () => {
  it('names a WebP photo .webp and anything else .jpg', () => {
    expect(pendingPhotoExt({ mime: 'image/webp' })).toBe('webp');
    expect(pendingPhotoExt({ mime: 'image/jpeg' })).toBe('jpg');
    expect(pendingPhotoExt({})).toBe('jpg');
  });
});
