// @vitest-environment happy-dom
import { act, createElement, createRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ExpenseReceipts, type ExpenseReceiptsHandle } from '@/components/ExpenseReceipts';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';
import { cleanup, find, findAll, flush, mount, press } from './covA-dom';

const s = vi.hoisted(() => ({
  capData: true as boolean | undefined,
  capError: false,
  attachments: [] as unknown[],
  pending: [] as unknown[],
  status: 'online',
  flush: vi.fn(async () => undefined),
  invalidate: vi.fn(),
  confirm: vi.fn(async () => true),
  choose: vi.fn(async () => undefined as string | undefined),
  notify: vi.fn(async () => undefined),
  toast: vi.fn(),
  removeAttachment: vi.fn(),
  removeLegacy: vi.fn(),
  annotate: vi.fn(),
  replace: vi.fn(),
  push: vi.fn(),
  flushQueue: vi.fn(),
  retry: vi.fn(),
  discard: vi.fn(async (_id: string) => undefined),
  drop: vi.fn(async (_ids: string[]) => undefined),
  enqueue: vi.fn(),
  prepare: vi.fn(),
  capture: vi.fn(),
  pick: vi.fn(),
  save: vi.fn(async () => 'error'),
  cached: null as string | null,
  restricted: vi.fn(async () => 'https://cdn/att.jpg' as string | null),
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: s.capData, isLoading: false, isError: s.capError }),
  useQueryClient: () => ({ invalidateQueries: s.invalidate }),
}));
vi.mock('@/data/api', () => ({ canAddExpenseAttachment: async () => true }));
vi.mock('@/data/hooks', () => ({
  useExpenseAttachments: () => ({ data: s.attachments }),
  useRemoveExpenseAttachment: () => ({ mutate: s.removeAttachment, isPending: false }),
  useRemoveExpenseReceipt: () => ({ mutate: s.removeLegacy, isPending: false }),
  useAnnotateExpenseAttachment: () => ({ mutate: s.annotate, isPending: false }),
  useReplaceExpenseAttachmentImage: () => ({ mutate: s.replace, isPending: false }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline', Metered: 'metered' },
  useSync: () => ({ status: s.status, flush: s.flush }),
}));
vi.mock('@/lib/receiptQueue', () => ({
  usePendingReceipts: () => s.pending,
  settledPast: (e: { old?: boolean }) => e.old === true,
  pendingReceiptUri: () => 'file://pending.jpg',
  SETTLED_MAX_AGE_MS: 1,
  flushReceiptQueue: () => s.flushQueue(),
  retryPendingReceipts: (ids: string[]) => s.retry(ids),
  discardPendingReceipt: (id: string) => s.discard(id),
  dropSettledReceipts: (ids: string[]) => s.drop(ids),
  enqueueReceipt: (a: unknown) => s.enqueue(a),
}));
vi.mock('@/lib/image', () => ({
  captureReceiptAsset: () => s.capture(),
  pickReceiptAsset: () => s.pick(),
  prepareReceipt: (a: unknown) => s.prepare(a),
}));
vi.mock('@/lib/storage', () => ({
  imageUrl: async () => 'https://cdn/legacy.jpg',
  restrictedImageUrl: () => s.restricted(),
}));
vi.mock('@/lib/storage/imageCache', () => ({
  cacheImage: async () => undefined,
  cachedImageUri: () => s.cached,
  evictImage: vi.fn(),
}));
vi.mock('@/lib/storage/thumbStore', () => ({ localThumbUri: () => null }));
vi.mock('@/lib/saveImage', () => ({ saveImageToDevice: () => s.save() }));
vi.mock('@/lib/navigation', () => ({ router: { push: s.push } }));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ confirm: s.confirm, choose: s.choose, notify: s.notify }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: s.toast }) }));

const btn = (label: string, onPress?: () => void) =>
  createElement('button', { 'aria-label': label, onClick: onPress }, label);
vi.mock('@/components/ViewerButton', () => ({
  ViewerButton: (p: { label: string; onPress: () => void }) => btn(p.label, p.onPress),
}));
vi.mock('@/components/ZoomableGallery', () => ({
  ZoomableGallery: (p: { onIndexChange: (i: number) => void }) =>
    btn('gallery-next', () => p.onIndexChange(0)),
}));
vi.mock('@/components/ModalNotice', () => ({
  ModalNotice: (p: { message: string | null; onDismiss: () => void }) =>
    p.message ? btn(`notice:${p.message}`, p.onDismiss) : null,
}));
vi.mock('@/components/ReceiptAddRow', () => ({
  ReceiptAddRow: (p: { title: string; onPress: () => void; onLongPress: () => void }) =>
    createElement('div', null, btn(p.title, p.onPress), btn('add-long', p.onLongPress)),
}));
vi.mock('@/components/ReceiptAnnotator', () => ({
  ReceiptAnnotator: (p: {
    error: string | null;
    onSave: (a: unknown) => void;
    onCancel: () => void;
    onDismissError: () => void;
  }) =>
    createElement(
      'div',
      null,
      p.error,
      btn('ann-save', () => p.onSave({ strokes: [], texts: [] })),
      btn('ann-cancel', p.onCancel),
      btn('ann-dismiss', p.onDismissError),
    ),
}));
vi.mock('@/components/ReceiptCropper', () => ({
  ReceiptCropper: (p: {
    error: string | null;
    onSave: (a: unknown) => void;
    onCancel: () => void;
    onDismissError: () => void;
  }) =>
    createElement(
      'div',
      null,
      p.error,
      btn('crop-save', () => p.onSave({ uri: 'x' })),
      btn('crop-cancel', p.onCancel),
      btn('crop-dismiss', p.onDismissError),
    ),
}));

const t = STRINGS_BY_LANGUAGE[Language.En];

const att = (id: string, visibility = 'group') => ({
  id,
  storagePath: `p/${id}.jpg`,
  preview: null,
  visibility,
  annotations: null,
});
const pend = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  attachmentId: id,
  status,
  visibility: 'group',
  storagePath: `p/${id}.jpg`,
  preview: 'data:preview',
  held: false,
  sentAt: null,
  permanent: false,
  ...over,
});

const base = {
  groupId: 'g1',
  expenseId: 'e1',
  canManage: true,
  canRemoveLegacy: true,
  legacyReceiptPath: null as string | null,
};

beforeEach(() => {
  s.capData = true;
  s.capError = false;
  s.attachments = [];
  s.pending = [];
  s.status = 'online';
  s.cached = null;
  for (const f of [
    s.flush,
    s.invalidate,
    s.toast,
    s.removeAttachment,
    s.removeLegacy,
    s.annotate,
    s.replace,
    s.push,
    s.discard,
    s.drop,
    s.notify,
  ])
    f.mockClear();
  s.confirm.mockReset().mockResolvedValue(true);
  s.choose.mockReset().mockResolvedValue(undefined);
  s.flushQueue.mockReset().mockResolvedValue({
    uploadedExpenseIds: ['e1'],
    hadPermanentFailure: false,
    capReached: true,
  });
  s.retry.mockReset().mockResolvedValue({
    uploadedExpenseIds: [],
    hadPermanentFailure: true,
    capReached: false,
  });
  s.enqueue.mockReset().mockResolvedValue({ held: false });
  s.prepare
    .mockReset()
    .mockResolvedValue({ uri: 'file://r.jpg', mimeType: 'image/jpeg', preview: null });
  s.capture.mockReset().mockResolvedValue({ uri: 'file://c.jpg' });
  s.pick.mockReset().mockResolvedValue(null);
  s.save.mockReset().mockResolvedValue('error');
});
afterEach(cleanup);

describe('ExpenseReceipts', () => {
  it('captures, prepares and queues a new receipt, then flushes and upsells at the cap', async () => {
    const m = await mount(<ExpenseReceipts {...base} />);
    await flush();
    // Initial flush on mount: uploaded → sync flush, cap refresh and upsell.
    expect(s.flush).toHaveBeenCalled();
    expect(s.invalidate).toHaveBeenCalled();
    expect(s.confirm).toHaveBeenCalled();
    expect(s.push).toHaveBeenCalledWith('/settings/upgrade');
    await press(t.receipts.add);
    await flush();
    expect(s.prepare).toHaveBeenCalledWith({ uri: 'file://c.jpg' });
    expect(s.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({ expenseId: 'e1', visibility: 'group', held: false }),
    );
    await press('add-long');
    await flush();
    expect(s.pick).toHaveBeenCalled();
    expect(m.el).toBeTruthy();
  });

  it('tells the user when the photo could not be kept', async () => {
    s.prepare.mockRejectedValue(new Error('disk'));
    s.status = 'offline';
    await mount(<ExpenseReceipts {...base} draft />);
    await press(t.receipts.add);
    await flush();
    expect(s.notify).toHaveBeenCalledWith({ title: t.receipts.couldNotKeep });
  });

  it('shows the cap upsell instead of the camera when locked', async () => {
    s.capData = false;
    s.status = 'metered';
    s.confirm.mockResolvedValue(false);
    const ref = createRef<ExpenseReceiptsHandle>();
    await mount(<ExpenseReceipts {...base} ref={ref} />);
    await act(async () => ref.current!.openAdd());
    await act(async () => ref.current!.openPick());
    expect(s.capture).not.toHaveBeenCalled();
    expect(s.confirm).toHaveBeenCalledTimes(2);
    expect(s.push).not.toHaveBeenCalled();
  });

  it('draws pending tiles, retries failed ones and handles the unsent menu', async () => {
    s.status = 'offline';
    s.pending = [
      pend('a', 'failed', { permanent: true }),
      pend('b', 'queued', { visibility: 'parties' }),
      pend('c', 'uploading'),
      pend('d', 'sent', { old: true }),
      pend('e', 'sent'),
    ];
    s.attachments = [att('e')];
    s.choose.mockResolvedValueOnce('retry').mockResolvedValueOnce('discard');
    const m = await mount(<ExpenseReceipts {...base} />);
    await flush();
    expect(s.drop).toHaveBeenCalledWith(['d', 'e']);
    expect(m.text()).toContain(t.receipts.title);
    // With an upload in flight the strip says "sending", not "failed".
    expect(find(t.receipts.tryAgain)).toBeNull();
    const failed = findAll(new RegExp(t.receipts.notSent));
    await press(failed[0]!);
    await flush();
    expect(s.retry).toHaveBeenCalledWith(['a']);
    await press(findAll(new RegExp(t.receipts.notSent))[0]!);
    await flush();
    expect(s.discard).toHaveBeenCalledWith('a');
  });

  it('offers a strip-level retry when everything left has failed', async () => {
    s.status = 'offline';
    s.pending = [pend('a', 'failed'), pend('b', 'failed')];
    await mount(<ExpenseReceipts {...base} externalAdd />);
    await press(t.receipts.tryAgain);
    await flush();
    expect(s.retry).toHaveBeenCalledWith(['b', 'a']);
  });

  it('opens an attachment, saves, annotates, adjusts and removes it', async () => {
    s.status = 'offline';
    s.attachments = [att('x', 'parties')];
    s.annotate
      .mockImplementationOnce((_v, o) => o.onError())
      .mockImplementation((_v, o) => o.onSuccess());
    s.replace
      .mockImplementationOnce((_v, o) => o.onError())
      .mockImplementation((_v, o) => o.onSuccess());
    s.removeAttachment.mockImplementation((_v, o) => o.onError());
    const m = await mount(<ExpenseReceipts {...base} />);
    await flush();
    await press(`${t.receipts.title} — ${t.receipts.privateTag}`);
    expect(m.text()).toContain('1');
    await press('gallery-next');
    await press(t.receipts.download);
    await flush();
    await press(`notice:${t.receipts.couldNotSave}`);
    await press(t.annotate.title);
    await press('ann-save');
    expect(m.text()).toContain(t.annotate.couldNotSave);
    await press('ann-dismiss');
    await press('ann-save');
    expect(s.annotate).toHaveBeenLastCalledWith(
      { attachmentId: 'x', annotations: null },
      expect.anything(),
    );
    await press(t.annotate.title);
    await press('ann-cancel');
    await press(t.adjust.title);
    await press('crop-save');
    expect(m.text()).toContain(t.adjust.couldNotSave);
    await press('crop-dismiss');
    await press('crop-save');
    await press(t.adjust.title);
    await press('crop-cancel');
    await press(t.receipts.remove);
    await flush();
    expect(s.removeAttachment).toHaveBeenCalled();
    expect(s.toast).toHaveBeenCalledWith(t.imageAudit.couldNotRemove, 'negative');
  });

  it('removes a legacy receipt and a sent pending one', async () => {
    s.status = 'offline';
    s.cached = 'file://cached.jpg';
    s.pending = [pend('p', 'sent', { sentAt: 1 })];
    s.removeLegacy.mockImplementation((_v, o) => o.onSuccess());
    s.removeAttachment.mockImplementation((_v, o) => o.onSuccess());
    const onLegacyRemoved = vi.fn();
    await mount(
      <ExpenseReceipts {...base} legacyReceiptPath="e1/r.jpg" onLegacyRemoved={onLegacyRemoved} />,
    );
    await flush();
    const tiles = findAll(t.receipts.title).filter((e) => e.getAttribute('aria-label'));
    await press(tiles[0]!);
    await press(t.receipts.remove);
    await flush();
    expect(onLegacyRemoved).toHaveBeenCalled();
    await press(findAll(t.receipts.title).filter((e) => e.getAttribute('aria-label'))[1]!);
    await press(t.receipts.remove);
    await flush();
    expect(s.removeAttachment).toHaveBeenCalledWith(
      { attachmentId: 'p', storagePath: 'p/p.jpg' },
      expect.anything(),
    );
    expect(s.drop).toHaveBeenCalledWith(['p']);
  });

  it('discards an unsent pending receipt, and keeps it when declined', async () => {
    s.status = 'offline';
    s.pending = [pend('q', 'queued', { held: true })];
    s.attachments = [att('z')];
    s.restricted.mockResolvedValueOnce(null);
    await mount(<ExpenseReceipts {...base} />);
    await flush();
    const tiles = () => findAll(t.receipts.title).filter((e) => e.getAttribute('aria-label'));
    await press(tiles()[0]!);
    s.confirm.mockResolvedValueOnce(false);
    await press(t.receipts.remove);
    await flush();
    expect(s.discard).not.toHaveBeenCalled();
    await press(t.receipts.remove);
    await flush();
    expect(s.discard).toHaveBeenCalledWith('q');
  });

  it('renders nothing when there is nothing to show and no way to add', async () => {
    const m = await mount(<ExpenseReceipts {...base} canManage={false} />);
    expect(m.el.innerHTML).toBe('');
  });
});
