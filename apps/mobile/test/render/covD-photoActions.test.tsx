// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Text } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MutationKind } from '@waves/core';

import {
  extFor,
  freeOldBytes,
  imageType,
  recordNewPhoto,
  recordReplacement,
  sharePhotoFile,
  shareName,
} from '@/components/photos/photoActions';
import {
  localPhotoThumb,
  localPhotoUri,
  photoUrlQuery,
  useRemotePhotoUrl,
} from '@/components/photos/usePhotoUrl';

import { flush, mount } from './covD-mount';

const st = vi.hoisted(() => ({
  available: true,
  share: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
  imageUrl: vi.fn(async () => 'https://signed/x' as string | null),
  restricted: vi.fn(async () => 'https://signed/r' as string | null),
  cache: vi.fn(async () => undefined),
  deleted: [] as string[],
  exists: true,
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: async () => st.available,
  shareAsync: (...a: unknown[]) => st.share(...(a as [])),
}));
vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(
      _dir: string,
      public name: string,
    ) {
      this.uri = `file:///cache/${name}`;
    }
    get exists() {
      return st.exists;
    }
    delete() {
      st.deleted.push(this.name);
    }
    static async downloadFileAsync(_src: string, f: File) {
      return { uri: f.uri };
    }
  }
  return { File, Paths: { cache: 'cache' } };
});
vi.mock('@/lib/storage', () => ({
  removeImage: (...a: unknown[]) => st.remove(...(a as [])),
  imageUrl: (...a: unknown[]) => st.imageUrl(...(a as [])),
  restrictedImageUrl: (...a: unknown[]) => st.restricted(...(a as [])),
}));
vi.mock('@/lib/storage/imageCache', () => ({
  cachedImageUri: (b: string, p: string) => (p === 'has' ? `file:///${b}/${p}` : null),
  cacheImage: (...a: unknown[]) => st.cache(...(a as [])),
}));
vi.mock('@/lib/storage/thumbStore', () => ({
  localThumbUri: (b: string, p: string) => (p === 'thumb' ? `file:///t/${b}/${p}` : null),
}));

beforeEach(() => {
  st.available = true;
  st.exists = true;
  st.deleted = [];
  st.share.mockClear();
  st.remove.mockClear();
  st.cache.mockClear();
});

describe('photoActions', () => {
  it('maps content types and extensions', () => {
    expect(extFor('image/png')).toBe('png');
    expect(extFor('image/webp')).toBe('webp');
    expect(extFor('application/pdf')).toBe('pdf');
    expect(extFor('image/jpeg')).toBe('jpg');
    expect(imageType('image/png')).toBe('image/png');
    expect(imageType('image/webp')).toBe('image/webp');
    expect(imageType('image/heic')).toBe('image/jpeg');
    expect(shareName('abcdef123456', 'g/x.PNG')).toBe('photo-abcdef12.png');
    expect(shareName('abcdef123456', 'g/x')).toBe('photo-abcdef12.jpg');
  });

  it('records a new photo with its first bill and links the rest', async () => {
    const mutate = vi.fn(async () => 'm');
    const rec = recordNewPhoto(mutate, 'g1', ['e1', 'e2', 'e3']);
    await rec({ id: 'p1', path: 'g1/p1.jpg', contentType: 'image/jpeg' } as never);
    expect(mutate).toHaveBeenNthCalledWith(1, MutationKind.TripPhotoAdd, 'g1', {
      photoId: 'p1',
      storagePath: 'g1/p1.jpg',
      contentType: 'image/jpeg',
      expenseId: 'e1',
      day: null,
      caption: null,
    });
    expect(mutate).toHaveBeenCalledWith(MutationKind.TripPhotoLink, 'g1', {
      photoId: 'p1',
      expenseId: 'e3',
    });
    const plain = vi.fn(async () => 'm');
    await recordNewPhoto(
      plain,
      'g1',
      [],
    )({ id: 'p2', path: 'x', contentType: 'image/png' } as never);
    expect(plain).toHaveBeenCalledWith(
      MutationKind.TripPhotoAdd,
      'g1',
      expect.objectContaining({ expenseId: null }),
    );
  });

  it('records a replacement and frees the old bytes only after the queue lands', async () => {
    const mutate = vi.fn(async () => 'm');
    const flushGroup = vi.fn(async () => true);
    const rec = recordReplacement(mutate, flushGroup, 'g1', 'g1/old.jpg');
    await rec({ id: 'n', replaces: null } as never);
    expect(mutate).not.toHaveBeenCalled();
    await rec({ id: 'n', replaces: 'p1', path: 'g1/new.jpg', contentType: 'image/png' } as never);
    expect(mutate).toHaveBeenCalledWith(MutationKind.TripPhotoReplace, 'g1', {
      photoId: 'p1',
      storagePath: 'g1/new.jpg',
      contentType: 'image/png',
    });
    await flush(1);
    expect(st.remove).toHaveBeenCalledWith('trip-photos', 'g1/old.jpg');

    st.remove.mockClear();
    freeOldBytes(async () => false, 'g1', 'p');
    freeOldBytes(
      async () => {
        throw new Error('offline');
      },
      'g1',
      'p',
    );
    await flush(1);
    expect(st.remove).not.toHaveBeenCalled();
  });

  it('shares a local file directly, a remote one through a cache copy', async () => {
    st.available = false;
    expect(await sharePhotoFile('file:///a.jpg', 'image/jpeg', 'a.jpg')).toBe(false);
    st.available = true;
    expect(await sharePhotoFile('file:///a.jpg', 'image/jpeg', 'a.jpg')).toBe(true);
    expect(st.share).toHaveBeenCalledWith('file:///a.jpg', {
      mimeType: 'image/jpeg',
      dialogTitle: 'a.jpg',
    });
    expect(await sharePhotoFile('https://x/b.jpg', 'image/jpeg', 'b.jpg')).toBe(true);
    expect(st.share).toHaveBeenLastCalledWith('file:///cache/b.jpg', expect.anything());
    // deleted once before download (stale copy) and once after
    expect(st.deleted).toEqual(['b.jpg', 'b.jpg']);
  });
});

describe('usePhotoUrl', () => {
  const photo = { bucket: 'trip-photos', path: 'g/p.jpg', subjectId: null, kind: 'image' } as const;

  it('finds local copies', () => {
    expect(localPhotoUri({ ...photo, path: 'has' })).toBe('file:///trip-photos/has');
    expect(localPhotoUri(photo)).toBeNull();
    expect(localPhotoThumb({ ...photo, path: 'thumb' })).toBe('file:///t/trip-photos/thumb');
  });

  it('mints a signed url through the right door', async () => {
    const q = photoUrlQuery(photo, true);
    expect(q.enabled).toBe(true);
    expect(await q.queryFn()).toBe('https://signed/x');
    expect(st.cache).toHaveBeenCalledWith('trip-photos', 'g/p.jpg', 'https://signed/x');
    const r = photoUrlQuery(
      { bucket: 'expense-attachments', path: 'a', subjectId: 'e1', kind: 'document' },
      true,
    );
    expect(await r.queryFn()).toBe('https://signed/r');
    expect(st.restricted).toHaveBeenCalledWith('expense-attachments', 'e1', 'a');
    expect(photoUrlQuery(null, true).enabled).toBe(false);
    expect(await photoUrlQuery(null, true).queryFn()).toBeNull();
  });

  it('answers undefined while asking, then the url; null when not wanted', async () => {
    const seen: (string | null | undefined)[] = [];
    function Probe({ wanted }: { wanted: boolean }) {
      const url = useRemotePhotoUrl(photo, wanted);
      seen.push(url);
      return <Text>{String(url)}</Text>;
    }
    const client = new QueryClient();
    const m = await mount(
      <QueryClientProvider client={client}>
        <Probe wanted />
      </QueryClientProvider>,
    );
    await flush(3);
    expect(seen[0]).toBeUndefined();
    expect(m.text()).toBe('https://signed/x');
    await m.rerender(
      <QueryClientProvider client={client}>
        <Probe wanted={false} />
      </QueryClientProvider>,
    );
    expect(m.text()).toBe('null');
    await m.unmount();
  });
});
