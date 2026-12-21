// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DocumentsCard } from '@/components/wealth/RentalExtras';
import { activeStrings } from '@/i18n';

import { flush, mountB, pressMenu } from './covD-F3-util';

const h = vi.hoisted(() => ({
  index: {} as Record<string, unknown[]>,
  choose: vi.fn(async (): Promise<string | null> => null),
  confirm: vi.fn(async () => true),
  notify: vi.fn(async () => undefined),
  attachDoc: vi.fn(async () => undefined),
  deleteLocalDoc: vi.fn(async () => undefined),
  openLocalDoc: vi.fn(async () => true),
  renameLocalSlot: vi.fn(async () => undefined),
  scan: vi.fn(async (): Promise<unknown> => ({ kind: 'cancelled' })),
  pickPhoto: vi.fn(async (): Promise<unknown> => null),
  pickImage: vi.fn(async (): Promise<unknown> => null),
  getDoc: vi.fn(async (): Promise<unknown> => ({ canceled: true, assets: [] })),
}));

vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ choose: h.choose, confirm: h.confirm, notify: h.notify }),
}));
vi.mock('@/lib/secretScreen', () => ({ usePreventCapture: () => undefined }));
vi.mock('@/lib/propertyDocs', () => ({
  readIndex: async () => h.index,
  attachDoc: h.attachDoc,
  deleteLocalDoc: h.deleteLocalDoc,
  localDocUri: (_p: string, d: { id: string }) => `file:///${d.id}`,
  openLocalDoc: h.openLocalDoc,
  renameLocalSlot: h.renameLocalSlot,
}));
vi.mock('@/lib/scanner', () => ({ scanDocument: h.scan, scannerAvailable: () => true }));
vi.mock('@/lib/image', () => ({ pickReceiptPhoto: h.pickPhoto, pickReceiptImage: h.pickImage }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: h.getDoc }));
vi.mock('expo-file-system', () => ({
  File: class {
    size = 1234;
  },
}));

const t = activeStrings();
const w = t.wealth;

const pdf = {
  id: 'd1',
  name: 'Agreement.pdf',
  mime: 'application/pdf',
  size: 2048,
  slot: 'agreement',
  added: Date.UTC(2026, 2, 4),
};
const img1 = { id: 'd2', name: 'id front.jpg', mime: 'image/jpeg', size: 4096, slot: 'tenant_id' };
const img2 = { id: 'd3', name: 'id back.jpg', mime: 'image/jpeg', size: 4096, slot: 'tenant_id' };
const custom = {
  id: 'd4',
  name: 'Gas bill.pdf',
  mime: 'application/pdf',
  size: 99,
  slot: 'c_x',
  slotLabel: 'Gas',
};

beforeEach(() => {
  h.index = { p1: [pdf, img1, img2, custom] };
  for (const f of Object.values(h))
    if (typeof f === 'function' && 'mockClear' in f) (f as { mockClear: () => void }).mockClear();
  h.choose.mockImplementation(async () => null);
  h.openLocalDoc.mockImplementation(async () => true);
});

describe('DocumentsCard', () => {
  it('shows filled and empty slots, counts and opens a single doc', async () => {
    const m = await mountB(<DocumentsCard propertyId="p1" region="IN" groupId="g1" />);
    expect(m.text()).toContain(w.docSlotAgreement);
    expect(m.text()).toContain(w.docOf.replace('{a}', '3').replace('{b}', '5'));
    expect(m.text()).toContain('Gas');
    await m.press(new RegExp(`^${w.docSlotAgreement}, ${w.docPdf}`));
    expect(h.openLocalDoc).toHaveBeenCalledWith('p1', pdf);
    h.openLocalDoc.mockImplementationOnce(async () => false);
    await m.press(new RegExp(`^Gas, ${w.docPdf}`));
    expect(h.notify).toHaveBeenCalled();
    h.openLocalDoc.mockImplementationOnce(async () => {
      throw new Error('x');
    });
    await m.press(new RegExp(`^Gas, ${w.docPdf}`));
    expect(h.notify).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('a multi-file slot opens the viewer sheet: open, delete, add more', async () => {
    const m = await mountB(<DocumentsCard propertyId="p1" region="US" />);
    await m.press(new RegExp(`^${w.docSlotTenantId}, `));
    expect(m.text()).toContain('id front.jpg');
    await m.press(/^id back\.jpg /);
    expect(h.openLocalDoc).toHaveBeenCalledWith('p1', img2);
    await m.press(`${t.common.delete} id back.jpg`);
    expect(h.confirm).toHaveBeenCalled();
    expect(h.deleteLocalDoc).toHaveBeenCalledWith('p1', 'd3');
    await m.press(w.docAddMore);
    expect(h.choose).toHaveBeenCalled();
    await m.unmount();
  });

  it('adds to an empty slot via camera, library, scan and file', async () => {
    const m = await mountB(<DocumentsCard propertyId="p1" region="IN" />);
    const empty = w.docAddTo.replace('{name}', w.docSlotMoveIn);
    // camera
    h.choose.mockImplementationOnce(async () => 'camera');
    h.pickPhoto.mockImplementationOnce(async () => ({ uri: 'file:///cam.jpg' }));
    await m.press(empty);
    await flush(3);
    expect(h.attachDoc).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ uri: 'file:///cam.jpg', mime: 'image/jpeg', size: 1234 }),
      expect.objectContaining({ id: 'move_in' }),
    );
    // library, cancelled
    h.choose.mockImplementationOnce(async () => 'library');
    await m.press(empty);
    // scan: several pages
    h.choose.mockImplementationOnce(async () => 'scan');
    h.scan.mockImplementationOnce(async () => ({ kind: 'ok', uris: ['a.jpg', 'b.jpg'] }));
    await m.press(empty);
    await flush(3);
    expect(h.attachDoc).toHaveBeenCalledTimes(3);
    // scan unavailable
    h.choose.mockImplementationOnce(async () => 'scan');
    h.scan.mockImplementationOnce(async () => ({ kind: 'unavailable' }));
    await m.press(empty);
    expect(h.notify).toHaveBeenCalled();
    // file: bad type, then pdf
    h.choose.mockImplementationOnce(async () => 'file');
    h.getDoc.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'x.exe', name: 'x.exe', mimeType: 'application/x' }],
    }));
    await m.press(empty);
    expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ body: w.docBadType }));
    h.choose.mockImplementationOnce(async () => 'file');
    h.getDoc.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [{ uri: 'y.pdf', name: 'y.pdf', mimeType: 'application/pdf', size: 10 }],
    }));
    await m.press(empty);
    await flush(3);
    expect(h.attachDoc).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({ name: 'y.pdf', size: 10 }),
      expect.anything(),
    );
    // cancelled file / picker throws
    h.choose.mockImplementationOnce(async () => 'file');
    await m.press(empty);
    h.choose.mockImplementationOnce(async () => 'camera');
    h.pickPhoto.mockImplementationOnce(async () => {
      throw new Error('boom');
    });
    await m.press(empty);
    expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ body: w.docOpenFailed }));
    await m.unmount();
  });

  it('names a new custom slot then adds to it', async () => {
    const m = await mountB(<DocumentsCard propertyId="p1" region="IN" />);
    await m.press(w.docAddTo.replace('{name}', w.docSlotOther));
    expect(m.text()).toContain(w.docNameTitle);
    await m.type(m.inputs().length - 1, 'Insurance');
    await m.press(t.common.save);
    expect(h.choose).toHaveBeenCalled();
    await m.unmount();
  });

  it('the overflow menu renames, replaces, shares and deletes', async () => {
    const m = await mountB(<DocumentsCard propertyId="p1" region="IN" groupId="g1" />);
    const more = () => m.all(t.personalHome.toolMore);
    expect(more().length).toBe(3);
    // custom slot is last
    await m.press(t.personalHome.toolMore, 2);
    await flush(3);
    await pressMenu(m, w.renameDoc);
    await m.type(m.inputs().length - 1, 'Gas 2');
    await m.press(t.common.save);
    expect(h.renameLocalSlot).toHaveBeenCalledWith('p1', 'c_x', 'Gas 2');
    await m.press(t.personalHome.toolMore, 2);
    await pressMenu(m, w.sendToPartner);
    expect(h.openLocalDoc).toHaveBeenCalled();
    await m.press(t.personalHome.toolMore, 0);
    await pressMenu(m, t.common.delete);
    expect(h.deleteLocalDoc).toHaveBeenCalledWith('p1', 'd1');
    await m.press(t.personalHome.toolMore, 0);
    h.choose.mockImplementationOnce(async () => 'camera');
    h.pickPhoto.mockImplementationOnce(async () => ({ uri: 'file:///new.jpg' }));
    await pressMenu(m, w.docReplace);
    await flush(3);
    expect(h.deleteLocalDoc).toHaveBeenCalledTimes(2);
    await m.press(t.personalHome.toolMore, 0);
    await pressMenu(m, w.docAddMore);
    expect(h.choose).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('read-only shows only filled slots with fixed names', async () => {
    h.index = { v1: [{ id: 'r', name: 'rc.pdf', mime: 'application/pdf', size: 1, slot: 'rc' }] };
    const m = await mountB(
      <DocumentsCard
        propertyId="v1"
        region="IN"
        readOnly
        slotNames={{ rc: 'Registration', ins: 'Insurance' }}
      />,
    );
    expect(m.text()).toContain('Registration');
    expect(m.text()).not.toContain('Insurance');
    expect(m.has(t.personalHome.toolMore)).toBe(false);
    await m.unmount();
  });
});
