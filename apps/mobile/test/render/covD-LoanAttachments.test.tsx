// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LoanAttachments } from '@/components/personal/LoanAttachments';
import { activeStrings } from '@/i18n';

import { hold, mountB } from './covD-F3-util';

const h = vi.hoisted(() => ({
  index: {} as Record<string, unknown[]>,
  choose: vi.fn(async (): Promise<string | null> => null),
  confirm: vi.fn(async () => true),
  notify: vi.fn(async () => undefined),
  attachDoc: vi.fn(async () => undefined),
  deleteLocalDoc: vi.fn(async () => undefined),
  openLocalDoc: vi.fn(async () => true),
  pickPhoto: vi.fn(async (): Promise<unknown> => null),
  pickImage: vi.fn(async (): Promise<unknown> => null),
  getDoc: vi.fn(async (): Promise<unknown> => ({ canceled: true, assets: [] })),
}));
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({ choose: h.choose, confirm: h.confirm, notify: h.notify }),
}));
vi.mock('@/lib/propertyDocs', () => ({
  readIndex: async () => h.index,
  attachDoc: h.attachDoc,
  deleteLocalDoc: h.deleteLocalDoc,
  openLocalDoc: h.openLocalDoc,
}));
vi.mock('@/lib/image', () => ({ pickReceiptPhoto: h.pickPhoto, pickReceiptImage: h.pickImage }));
vi.mock('expo-document-picker', () => ({ getDocumentAsync: h.getDoc }));
vi.mock('expo-file-system', () => ({
  File: class {
    size = 77;
  },
}));

const t = activeStrings();
const doc = { id: 'a1', name: 'Sanction letter.pdf', mime: 'application/pdf', size: 10 };

beforeEach(() => {
  h.index = { l1: [doc] };
  for (const f of [h.choose, h.confirm, h.notify, h.attachDoc, h.deleteLocalDoc, h.openLocalDoc])
    f.mockClear();
});

describe('LoanAttachments', () => {
  it('lists files, opens them and reports a failed open', async () => {
    const m = await mountB(<LoanAttachments ownerId="l1" tint="#eee" />);
    expect(m.text()).toContain('Sanction letter.pdf');
    await m.press('Sanction letter.pdf');
    expect(h.openLocalDoc).toHaveBeenCalledWith('l1', doc);
    h.openLocalDoc.mockImplementationOnce(async () => false);
    await m.press('Sanction letter.pdf');
    h.openLocalDoc.mockImplementationOnce(async () => {
      throw new Error('x');
    });
    await m.press('Sanction letter.pdf');
    expect(h.notify).toHaveBeenCalledTimes(2);
    await m.unmount();
  });

  it('attaches from camera, library and files', async () => {
    const m = await mountB(<LoanAttachments ownerId="l1" tint="#eee" />);
    const attach = new RegExp(`^${t.loanTerms.attach}`);
    await m.press(attach); // chooser dismissed
    h.choose.mockImplementationOnce(async () => 'camera');
    h.pickPhoto.mockImplementationOnce(async () => ({ uri: 'file:///c.jpg' }));
    await m.press(attach);
    expect(h.attachDoc).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ uri: 'file:///c.jpg', size: 77 }),
    );
    h.choose.mockImplementationOnce(async () => 'library');
    await m.press(attach);
    h.choose.mockImplementationOnce(async () => 'file');
    await m.press(attach);
    h.choose.mockImplementationOnce(async () => 'file');
    h.getDoc.mockImplementationOnce(async () => ({
      canceled: false,
      assets: [
        { uri: 'a.exe', name: 'a.exe', mimeType: 'application/x' },
        { uri: 'b.pdf', name: 'b.pdf', mimeType: 'application/pdf' },
      ],
    }));
    await m.press(attach);
    expect(h.notify).toHaveBeenCalledWith(expect.objectContaining({ body: t.wealth.docBadType }));
    expect(h.attachDoc).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ name: 'b.pdf', size: 77 }),
    );
    h.choose.mockImplementationOnce(async () => 'camera');
    h.pickPhoto.mockImplementationOnce(async () => {
      throw new Error('denied');
    });
    await m.press(attach);
    expect(h.notify).toHaveBeenCalledWith(
      expect.objectContaining({ body: t.wealth.docOpenFailed }),
    );
    await m.unmount();
  });

  it('long-press removes after confirming; locked hides attach', async () => {
    const m = await mountB(<LoanAttachments ownerId="l1" tint="#eee" />);
    await hold(m, 'Sanction letter.pdf');
    expect(h.confirm).toHaveBeenCalled();
    expect(h.deleteLocalDoc).toHaveBeenCalledWith('l1', 'a1');
    await m.unmount();
    const m2 = await mountB(<LoanAttachments ownerId="l1" tint="#eee" locked />);
    expect(m2.has(new RegExp(`^${t.loanTerms.attach}`))).toBe(false);
    await m2.unmount();
  });
});
