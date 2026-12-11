import { beforeEach, describe, expect, it, vi } from 'vitest';

import { decodeTxn } from '@waves/core';

import {
  isOwnReceiptKey,
  personalReceiptKey,
  personalReceiptUrl,
  removePersonalReceipt,
  resolvePersonalReceipt,
  savePersonalReceipt,
  staleReceiptKeys,
} from '../src/lib/personalReceipt';
import { entryRecord, type EntryDraft } from '../src/lib/personalEntry';

const removeImage = vi.fn(async () => {});
const putImage = vi.fn(async () => 'x');
const imageUrl = vi.fn(async (_b: string, k: string | null) => (k ? `https://signed/${k}` : null));
vi.mock('@/lib/storage', () => ({
  removeImage: (...a: unknown[]) => removeImage(...(a as [])),
  putImage: (...a: unknown[]) => putImage(...(a as [])),
  imageUrl: (...a: unknown[]) => imageUrl(...(a as [string, string | null])),
}));

const files = new Set<string>();
const savePersonalPhoto = vi.fn(async () => 'local:11111111-aaaa.jpg');
const deletePersonalPhoto = vi.fn((_o: unknown, ref: string) => void files.delete(ref));
vi.mock('../src/lib/personalPhotos', () => ({
  savePersonalPhoto: (...a: unknown[]) => savePersonalPhoto(...(a as [])),
  deletePersonalPhoto: (...a: unknown[]) => deletePersonalPhoto(...(a as [unknown, string])),
  personalPhotoUri: (_o: unknown, ref: string) => (files.has(ref) ? `file:///${ref}` : null),
}));

const LOCAL = 'local:11111111-aaaa.jpg';

const DRAFT: EntryDraft = {
  kind: 'expense',
  amount: 5000n,
  currency: 'INR',
  category: 'food',
  note: 'lunch',
  date: '2026-10-19',
  loanId: null,
  recurringId: null,
};

beforeEach(() => {
  removeImage.mockClear();
  putImage.mockClear();
  imageUrl.mockClear();
  deletePersonalPhoto.mockClear();
  files.clear();
});

describe('personal receipts', () => {
  it('server keys live under the owner and only the owner may aim a delete at them', () => {
    const key = personalReceiptKey('u1', 'f1');
    expect(key).toBe('personal/u1/f1.jpg');
    expect(isOwnReceiptKey('u1', key)).toBe(true);
    expect(isOwnReceiptKey('u2', key)).toBe(false);
    expect(isOwnReceiptKey('u1', 'personal/u1/../u2/x.jpg')).toBe(false);
    expect(isOwnReceiptKey('u1', 'g1/e1.jpg')).toBe(false);
    expect(isOwnReceiptKey(null, key)).toBe(false);
  });

  it('a new photo is kept on the phone and never uploaded', async () => {
    const ref = await savePersonalReceipt({ ownerId: 'u1', uri: 'file:///cache/a.jpg' });
    expect(ref).toBe(LOCAL);
    expect(putImage).not.toHaveBeenCalled();
  });

  it('removes a phone photo from the phone and an old server photo from the server', async () => {
    await removePersonalReceipt('u1', LOCAL);
    expect(deletePersonalPhoto).toHaveBeenCalledWith('u1', LOCAL);
    expect(removeImage).not.toHaveBeenCalled();
    await removePersonalReceipt('u1', 'personal/u1/a.jpg');
    expect(removeImage).toHaveBeenCalledWith('receipts', 'personal/u1/a.jpg');
  });

  it("never deletes someone else's key and never throws", async () => {
    await removePersonalReceipt('u1', 'personal/u2/a.jpg');
    await removePersonalReceipt('u1', null);
    await removePersonalReceipt('u1', 'local:../../x.jpg');
    expect(removeImage).not.toHaveBeenCalled();
    expect(deletePersonalPhoto).not.toHaveBeenCalled();
    removeImage.mockRejectedValueOnce(new Error('offline'));
    await expect(removePersonalReceipt('u1', 'personal/u1/b.jpg')).resolves.toBeUndefined();
  });

  it('never signs a URL for a phone photo', async () => {
    expect(await personalReceiptUrl(LOCAL)).toBeNull();
    expect(imageUrl).not.toHaveBeenCalled();
  });

  it('shows the photo here, says it is on another phone, or reads an old one from the server', async () => {
    expect(await resolvePersonalReceipt('u1', LOCAL)).toEqual({ kind: 'elsewhere' });
    files.add(LOCAL);
    expect(await resolvePersonalReceipt('u1', LOCAL)).toEqual({
      kind: 'image',
      uri: `file:///${LOCAL}`,
    });
    expect(await resolvePersonalReceipt('u1', 'personal/u1/a.jpg')).toEqual({
      kind: 'image',
      uri: 'https://signed/personal/u1/a.jpg',
    });
    expect(await resolvePersonalReceipt('u1', 'personal/u2/a.jpg')).toEqual({
      kind: 'unavailable',
    });
  });

  it('after a save, only the replaced or removed saved photo is stale', () => {
    const a = 'personal/u1/a.jpg';
    const b = 'personal/u1/b.jpg';
    expect(staleReceiptKeys('u1', a, b)).toEqual([a]);
    expect(staleReceiptKeys('u1', a, null)).toEqual([a]);
    expect(staleReceiptKeys('u1', a, a)).toEqual([]);
    expect(staleReceiptKeys('u1', null, b)).toEqual([]);
    expect(staleReceiptKeys('u2', a, null)).toEqual([]);
    expect(staleReceiptKeys('u1', LOCAL, null)).toEqual([LOCAL]);
    expect(staleReceiptKeys('u1', a, LOCAL)).toEqual([a]);
  });

  it('the entry blob keeps the ref through an edit and drops it when removed', () => {
    const record = entryRecord({ ...DRAFT, receiptKey: LOCAL }, null);
    expect(record.data.receiptKey).toBe(LOCAL);
    const txn = decodeTxn('t1', record.data);
    const edited = entryRecord({ ...DRAFT, note: 'edited', receiptKey: txn.receiptKey }, null, {
      txn,
    });
    expect(edited.data.receiptKey).toBe(LOCAL);
    expect(entryRecord({ ...DRAFT, receiptKey: null }, null, { txn }).data.receiptKey).toBeNull();
  });
});
