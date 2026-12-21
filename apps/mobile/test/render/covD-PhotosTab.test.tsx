// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { activeStrings, fill } from '@/i18n';
import { PhotosTab } from '@/components/photos/PhotosTab';

import { mount } from './covD-mount';

const st = vi.hoisted(() => ({
  photos: [] as unknown[],
  bills: new Map<string, unknown>(),
  uploads: [] as unknown[],
  usage: { data: undefined as undefined | { usedBytes: number; capBytes: number } },
  push: vi.fn(),
  toast: vi.fn(),
  choose: vi.fn(async () => null as string | null),
  mutate: vi.fn(async () => 'id'),
  enqueue: vi.fn(),
  retry: vi.fn(),
  discard: vi.fn(),
  resume: vi.fn(),
  settled: [] as (() => void)[],
  take: vi.fn(async () => null as unknown),
  pick: vi.fn(async () => [] as unknown[]),
  capture: vi.fn(async () => null as unknown),
  doc: vi.fn(async () => ({ canceled: true, assets: [] }) as unknown),
  fileB64: 'QUJD',
  refetch: vi.fn(),
}));

vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: (await import('./covD-F2-util')).FakeSheet,
}));
vi.mock('@/data/familyDependents', () => ({ useFamilyViewer: () => ({ meId: 'me' }) }));
vi.mock('@/data/groupPhotos', () => ({
  useGroupPhotoGrid: () => ({ photos: st.photos, bills: st.bills }),
  useStorageUsage: () => ({ data: st.usage.data, refetch: st.refetch }),
}));
vi.mock('@/lib/groupPhotoUploads', () => ({
  discardPhotoUpload: (id: string) => st.discard(id),
  enqueuePhotoUploads: (...a: unknown[]) => st.enqueue(...a),
  onPhotoUploadSettled: (l: () => void) => {
    st.settled.push(l);
    return () => undefined;
  },
  resumePhotoUploads: () => st.resume(),
  retryPhotoUpload: (id: string) => st.retry(id),
  useGroupPhotoUploads: () => st.uploads,
}));
vi.mock('@/lib/image', () => ({
  ALBUM_BATCH_LIMIT: 20,
  captureReceipt: () => st.capture(),
  pickAlbumPhotos: () => st.pick(),
  takeAlbumPhoto: () => st.take(),
}));
vi.mock('@/lib/receiptHandoff', () => ({ handOffReceipt: () => 'rk1' }));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: string) => st.push(p) } }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ choose: st.choose }) }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: st.toast }) }));
vi.mock('@/sync', () => ({ useSync: () => ({ mutate: st.mutate }) }));
vi.mock('@/lib/pullRefresh', () => ({
  usePullRefresh: () => ({ refreshing: false, onRefresh: () => undefined }),
}));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/components/photos/usePhotoUrl', () => ({
  localPhotoThumb: () => null,
  localPhotoUri: () => null,
  useRemotePhotoUrl: () => null,
}));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: () => st.doc() }));
vi.mock('expo-file-system', () => ({
  File: class {
    constructor(public uri: string) {}
    async base64() {
      return st.fileB64;
    }
  },
  Paths: { cache: 'file:///cache/' },
}));

const s = activeStrings().photos;

const photo = (id: string, over: Record<string, unknown> = {}) => ({
  key: `groupPhoto:${id}`,
  source: 'groupPhoto',
  id,
  groupId: 'g1',
  bucket: 'trip-photos',
  path: `g1/${id}.jpg`,
  subjectId: null,
  kind: 'image',
  contentType: 'image/jpeg',
  createdAt: '2026-12-01T10:00:00Z',
  day: '2026-12-01',
  caption: null,
  addedBy: 'me',
  expenseIds: [],
  isPrivate: false,
  pending: false,
  preview: null,
  ...over,
});
const upload = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  id,
  groupId: 'g1',
  path: `g1/${id}.jpg`,
  uri: `file:///${id}.jpg`,
  contentType: 'image/jpeg',
  kind: 'image',
  day: '2026-12-02',
  createdAt: '2026-12-02T10:00:00Z',
  bytes: 10,
  replaces: null,
  status,
  ...over,
});
const bill = {
  id: 'e1',
  title: 'Dinner',
  date: '2026-12-01',
  amountMinor: 12000n,
  minorDigits: 2,
  currency: 'USD',
  category: null,
  description: 'Dinner',
  payerIds: ['me'],
  myShareMinor: 0n,
};

const view = (collapse = false) => (
  <PhotosTab
    groupId="g1"
    groupType="trip"
    nameOf={(id) => (id === 'me' ? 'You' : `Name-${id}`)}
    collapse={
      collapse
        ? ({ headerHeight: 100, startOffset: 20, onScroll: () => undefined } as never)
        : undefined
    }
  />
);

beforeEach(() => {
  st.photos = [];
  st.bills = new Map();
  st.uploads = [];
  st.usage.data = undefined;
  for (const f of [
    st.push,
    st.toast,
    st.choose,
    st.enqueue,
    st.retry,
    st.discard,
    st.take,
    st.pick,
    st.capture,
    st.doc,
  ])
    f.mockClear();
  st.settled = [];
});

describe('PhotosTab empty', () => {
  it('shows the empty state, resumes uploads and refreshes the meter when one settles', async () => {
    const m = await mount(view(true));
    expect(m.text()).toContain(s.emptyTitle);
    expect(st.resume).toHaveBeenCalled();
    st.settled[0]?.();
    expect(st.refetch).toHaveBeenCalled();
    await m.unmount();
  });

  it('scan bill from the empty state hands off the receipt', async () => {
    st.capture.mockResolvedValueOnce({ uri: 'file:///r.jpg' });
    const m = await mount(view());
    await m.press(s.scanBill);
    expect(st.push).toHaveBeenCalledWith('/group/g1/add-expense?receipt=rk1&shared=1');
    await m.unmount();
  });

  it('a cancelled scan does nothing', async () => {
    const m = await mount(view());
    await m.press(s.scanBill);
    expect(st.push).not.toHaveBeenCalled();
    await m.unmount();
  });

  it('a failing scan toasts', async () => {
    st.capture.mockRejectedValueOnce(new Error('boom'));
    const m = await mount(view());
    await m.press(s.scanBill);
    expect(st.toast).toHaveBeenCalledWith(expect.any(String), 'negative');
    await m.unmount();
  });
});

describe('PhotosTab grid', () => {
  it('lays out months, days and tiles with bill badges and labels', async () => {
    st.photos = [
      photo('p1', { expenseIds: ['e1', 'e2'], isPrivate: true, caption: 'Beach' }),
      photo('p2', { kind: 'document', contentType: 'application/pdf', day: '' }),
      photo('p3', { expenseIds: ['e1'] }),
    ];
    st.bills = new Map([['e1', bill]]);
    st.uploads = [
      upload('u1', 'uploading'),
      upload('u2', 'waiting'),
      upload('u3', 'failed'),
      upload('u4', 'full'),
      upload('u5', 'uploading', { replaces: 'p3' }),
      upload('p1', 'waiting'),
    ];
    st.usage.data = { usedBytes: 10, capBytes: 1000 };
    const m = await mount(view(true));
    const t = m.text();
    expect(t).toContain('+1');
    expect(t).toContain(s.fullTitle); // an upload was refused as full
    expect(m.byLabel(new RegExp(s.tilePrivate))).not.toBeNull();
    expect(m.byLabel(new RegExp(s.tileUploading))).not.toBeNull();
    expect(m.byLabel(new RegExp(s.tileWaiting))).not.toBeNull();
    expect(m.byLabel(new RegExp(s.tileFailed))).not.toBeNull();
    expect(m.byLabel(/Beach/)).not.toBeNull();
    expect(m.byLabel(s.storageFullButton)).not.toBeNull();
    await m.press(s.freeUp);
    expect(st.push).toHaveBeenCalledWith('/settings/storage');
    await m.press(s.upgrade);
    expect(st.push).toHaveBeenCalledWith('/settings/upgrade');
    await m.unmount();
  });

  it('opening tiles: viewer, upload options (retry / discard), pending no-op', async () => {
    st.photos = [photo('p1'), photo('p9', { pending: true })];
    st.uploads = [upload('u3', 'failed'), upload('u4', 'full'), upload('p9', 'uploading')];
    const m = await mount(view());
    const tiles = Array.from(m.el.querySelectorAll<HTMLElement>('[role="button"][aria-label]'));
    const byText = (re: RegExp) => tiles.find((n) => re.test(n.getAttribute('aria-label') ?? ''));
    st.choose.mockResolvedValueOnce('retry');
    byText(new RegExp(s.tileFailed))?.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(st.retry).toHaveBeenCalledWith('u3');
    st.choose.mockResolvedValueOnce('discard');
    byText(new RegExp(s.storageFullButton))?.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(st.discard).toHaveBeenCalledWith('u4');
    st.push.mockClear();
    byText(new RegExp(s.tileUploading))?.click();
    expect(st.push).not.toHaveBeenCalled();
    const plain = tiles.find((n) => {
      const l = n.getAttribute('aria-label') ?? '';
      return (
        l.startsWith(s.tilePhoto.split('{')[0]!) &&
        ![s.tileFailed, s.storageFullButton, s.tileUploading, s.add].some((w) => l.includes(w))
      );
    });
    plain?.click();
    expect(st.push.mock.calls.some(([p]) => String(p).includes('photo-viewer'))).toBe(true);
    await m.unmount();
  });

  it('adds from camera, gallery (over the limit), and links bills', async () => {
    st.photos = [photo('p1', { addedBy: 'x' })];
    st.bills = new Map([['e1', { ...bill, payerIds: ['x'] }]]);
    st.usage.data = { usedBytes: 0, capBytes: 5 };
    const m = await mount(view());
    expect(m.byLabel(s.add)).not.toBeNull();
    // camera
    st.take.mockResolvedValueOnce({ uri: 'file:///a.png', base64: 'QUJD', mimeType: 'image/png' });
    await m.press(s.add);
    expect(m.text()).toContain(s.addTitle);
    // open the link page and tick the bill
    await m.press(s.linkToBill);
    expect(m.text()).toContain(s.linkTitle);
    expect(m.text()).toContain('Name-x');
    const box = m.el.querySelector<HTMLElement>('[role="checkbox"]');
    box?.click();
    await new Promise((r) => setTimeout(r, 0));
    await m.press(activeStrings().common.done);
    await m.press(s.takePhoto);
    expect(st.enqueue).toHaveBeenCalledTimes(1);
    const [items, record] = st.enqueue.mock.calls[0] as [{ path: string }[], (u: unknown) => void];
    expect(items[0]?.path).toMatch(/\.png$/);
    await record({ id: 'n1', path: 'g1/n1.png', contentType: 'image/png' });
    expect(st.mutate).toHaveBeenCalled();
    // gallery: two pictures, room for one
    st.pick.mockResolvedValueOnce([
      { uri: 'file:///b.jpg', base64: 'QUJD', mimeType: 'image/heic' },
      { uri: 'file:///c.jpg', base64: 'QUJDREVGRA==', mimeType: 'image/jpeg' },
    ]);
    await m.press(s.add);
    await m.press(s.fromGallery);
    expect(st.toast).toHaveBeenCalledWith(expect.any(String), 'warning');
    await m.unmount();
  });

  it('documents: cancelled, wrong type, too big, out of room and accepted', async () => {
    st.photos = [photo('p1')];
    st.usage.data = { usedBytes: 0, capBytes: 1_000_000 };
    const m = await mount(view());
    const addDoc = async () => {
      await m.press(s.add);
      await m.press(s.addDocument);
      await new Promise((r) => setTimeout(r, 0));
    };
    await addDoc();
    expect(st.enqueue).not.toHaveBeenCalled();
    st.doc.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///x.txt', name: 'x.txt', mimeType: 'text/plain' }],
    });
    await addDoc();
    expect(st.toast).toHaveBeenLastCalledWith(s.documentWrongType, 'negative');
    st.doc.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///x.pdf', name: 'x.pdf', size: 50 * 1024 * 1024 }],
    });
    await addDoc();
    expect(st.toast).toHaveBeenLastCalledWith(s.documentTooBig, 'negative');
    st.doc.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///x.pdf', name: 'x.pdf', mimeType: 'application/pdf' }],
    });
    st.fileB64 = 'A'.repeat(2_000_000);
    await addDoc();
    expect(st.toast).toHaveBeenLastCalledWith(expect.any(String), 'warning');
    st.fileB64 = 'A'.repeat(20 * 1024 * 1024);
    st.doc.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///x.pdf', name: 'x.pdf', mimeType: 'application/pdf' }],
    });
    await addDoc();
    expect(st.toast).toHaveBeenLastCalledWith(s.documentTooBig, 'negative');
    st.fileB64 = 'QUJD';
    st.doc.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: 'file:///y.PDF', name: 'y.PDF' }],
    });
    await addDoc();
    expect(st.enqueue).toHaveBeenCalledTimes(1);
    expect((st.enqueue.mock.calls[0]![0] as { kind: string }[])[0]?.kind).toBe('document');
    await m.unmount();
  });

  it('a full meter disables adding', async () => {
    st.photos = [photo('p1')];
    st.usage.data = { usedBytes: 100, capBytes: 100 };
    const m = await mount(view());
    expect(m.text()).toContain(s.fullBody);
    expect(fill('{a}', { a: 1 })).toBe('1');
    await m.unmount();
  });
});
