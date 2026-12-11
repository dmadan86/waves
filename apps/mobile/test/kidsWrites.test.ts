/**
 * Kids writes at the data layer (data/kids.ts over a fake store): a paid term's entry is written
 * under an id derived from the term, so a retry cannot record it twice; un-paying removes the
 * entry before the term; a child past a limit is refused, never truncated; and two quick changes
 * from the same rendered child both land.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  decodeChild,
  MAX_ITEMS,
  MAX_SET_ASIDE,
  MAX_TERMS,
  type ChildItem,
  type ChildTerm,
  type PersonalChild,
} from '@waves/core';

const h = vi.hoisted(() => ({
  upsert: vi.fn<(id: string, kind: string, data: Record<string, unknown>) => Promise<unknown>>(
    async () => undefined,
  ),
  del: vi.fn<(id: string) => Promise<unknown>>(async () => undefined),
}));

vi.mock('expo-crypto', () => ({ randomUUID: () => 'minted-uuid' }));
vi.mock('@/data/personalWealth', () => ({
  useRentalStore: () => ({ records: [], upsert: h.upsert, del: h.del, isPending: false }),
  useSpaceCurrency: () => 'INR',
}));

const { useKidWrites } = await import('@/data/kids');
const { KidsCapError, kidTermTxnId } = await import('@/lib/kidWrites');

const term = (id: string, over: Partial<ChildTerm> = {}): ChildTerm => ({
  id,
  name: null,
  dueDate: '2027-04-01',
  amount: null,
  paidOn: null,
  txnId: null,
  ...over,
});
const item = (id: string, over: Partial<ChildItem> = {}): ChildItem => ({
  id,
  name: 'Fee',
  preset: null,
  terms: [],
  remindDaysBefore: 15,
  plan: null,
  ...over,
});
let seq = 0;
/** A fresh child id per test: the writer remembers its last write per child for a few seconds. */
const child = (items: ChildItem[]): PersonalChild => ({
  id: `c${++seq}`,
  name: 'Aarav',
  birthYear: null,
  birthDate: null,
  school: null,
  grade: null,
  yearStartMonth: 4,
  currency: 'INR',
  notes: null,
  customFields: [],
  items,
});
const pay = { amount: 500n, date: '2027-04-01', itemName: 'Fee' };
const childWrites = () => h.upsert.mock.calls.filter((c) => c[1] === 'child');
const lastChild = (id: string): PersonalChild => decodeChild(id, childWrites().at(-1)?.[2] ?? {});

beforeEach(() => {
  h.upsert.mockReset();
  h.upsert.mockImplementation(async () => undefined);
  h.del.mockReset();
  h.del.mockImplementation(async () => undefined);
});

describe('payTerm', () => {
  it('a retry after the term failed to save rewrites the same entry, not a second one', async () => {
    const c = child([item('i', { terms: [term('t')] })]);
    const w = useKidWrites();
    h.upsert.mockImplementation(async (_id, kind) => {
      if (kind === 'child' && childWrites().length === 1) throw new Error('offline');
      return undefined;
    });
    await expect(w.payTerm(c, 'i', 't', pay)).rejects.toThrow('offline');
    await w.payTerm(c, 'i', 't', pay);

    const txnIds = h.upsert.mock.calls.filter((x) => x[1] === 'txn').map((x) => x[0]);
    expect(txnIds).toEqual([kidTermTxnId(c.id, 'i', 't'), kidTermTxnId(c.id, 'i', 't')]);
    const paid = lastChild(c.id).items[0]?.terms[0];
    expect(paid?.paidOn).toBe('2027-04-01');
    expect(paid?.txnId).toBe(kidTermTxnId(c.id, 'i', 't'));
    expect(paid?.amount).toBe(500n);
  });

  it("files the entry under the item's category; education and none as Other", async () => {
    const txnCategory = () => h.upsert.mock.calls.find((x) => x[1] === 'txn')?.[2].category;
    const w = useKidWrites();
    await w.payTerm(child([item('i', { category: 'travel', terms: [term('t')] })]), 'i', 't', pay);
    expect(txnCategory()).toBe('travel');
    for (const category of ['education', undefined] as const) {
      h.upsert.mockClear();
      await w.payTerm(
        child([item('i', { ...(category ? { category } : {}), terms: [term('t')] })]),
        'i',
        't',
        pay,
      );
      expect(txnCategory()).toBe('other');
    }
  });

  it('the id is derived from child, item and term', () => {
    expect(kidTermTxnId('c', 'i', 't')).toBe(kidTermTxnId('c', 'i', 't'));
    expect(kidTermTxnId('c', 'i', 't')).not.toBe(kidTermTxnId('c', 'i', 't2'));
    expect(kidTermTxnId('c', 'i', 't')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-/);
  });

  it('a term already paid writes nothing', async () => {
    const c = child([
      item('i', { terms: [term('t', { paidOn: '2027-03-01', txnId: 'x', amount: 5n })] }),
    ]);
    await useKidWrites().payTerm(c, 'i', 't', pay);
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it('a second tap right after the first finds the term paid and writes nothing more', async () => {
    const c = child([item('i', { terms: [term('t')] })]);
    const w = useKidWrites();
    await Promise.all([w.payTerm(c, 'i', 't', pay), w.payTerm(c, 'i', 't', pay)]);
    expect(h.upsert.mock.calls.map((x) => x[1])).toEqual(['txn', 'child']);
  });
});

describe('a child with no currency of its own', () => {
  it('is created in the space currency, never an empty code', async () => {
    const { id: _id, items: _i, notes: _n, customFields: _f, ...draft } = child([]);
    await useKidWrites().createChild({ ...draft, currency: '' });
    expect(lastChild('minted-uuid').currency).toBe('INR');
  });

  it('pays a term onto the ledger in the space currency', async () => {
    const c = { ...child([item('i', { terms: [term('t')] })]), currency: '' };
    await useKidWrites().payTerm(c, 'i', 't', pay);
    const txn = h.upsert.mock.calls.find((x) => x[1] === 'txn')?.[2];
    expect(txn?.currency).toBe('INR');
  });
});

describe('unpayTerm', () => {
  const paidChild = () =>
    child([item('i', { terms: [term('t', { paidOn: '2027-04-01', txnId: 'e1', amount: 5n })] })]);

  it('removes the entry first, then marks the term due', async () => {
    const order: string[] = [];
    h.del.mockImplementation(async (id) => void order.push(`del:${id}`));
    h.upsert.mockImplementation(async (_id, kind) => void order.push(`upsert:${kind}`));
    const c = paidChild();
    await useKidWrites().unpayTerm(c, 'i', 't');
    expect(order).toEqual(['del:e1', 'upsert:child']);
    expect(lastChild(c.id).items[0]?.terms[0]?.paidOn).toBeNull();
  });

  it('a failed entry delete leaves the term paid', async () => {
    h.del.mockRejectedValueOnce(new Error('offline'));
    await expect(useKidWrites().unpayTerm(paidChild(), 'i', 't')).rejects.toThrow('offline');
    expect(h.upsert).not.toHaveBeenCalled();
  });
});

describe('limits are refused, never truncated', () => {
  it('an item past MAX_ITEMS', async () => {
    const c = child(Array.from({ length: MAX_ITEMS }, (_, i) => item(`i${i}`)));
    await expect(useKidWrites().addItem(c, item('new'))).rejects.toBeInstanceOf(KidsCapError);
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it('a term past MAX_TERMS', async () => {
    const full = Array.from({ length: MAX_TERMS }, (_, i) => term(`t${i}`));
    const c = child([item('i', { terms: full })]);
    await expect(
      useKidWrites().updateItem(c, 'i', (it) => ({ ...it, terms: [...it.terms, term('extra')] })),
    ).rejects.toMatchObject({ cap: 'terms' });
    expect(h.upsert).not.toHaveBeenCalled();
  });

  it('money set aside past MAX_SET_ASIDE', async () => {
    const setAside = Array.from({ length: MAX_SET_ASIDE }, (_, i) => ({
      id: `s${i}`,
      date: '2027-01-01',
      amount: 1n,
    }));
    const plan = {
      target: 10n,
      dueDate: '2027-06-01',
      startFrom: '2027-01-01',
      cadence: 'monthly' as const,
      nudge: true,
      termId: null,
      setAside,
    };
    const c = child([item('i', { plan })]);
    await expect(
      useKidWrites().updateItem(c, 'i', (it) => ({
        ...it,
        plan: { ...plan, setAside: [...setAside, { id: 'x', date: '2027-02-01', amount: 1n }] },
      })),
    ).rejects.toMatchObject({ cap: 'setAside' });
    expect(h.upsert).not.toHaveBeenCalled();
  });
});

describe('quick writes from one render', () => {
  it('both land: the second starts from the first, not from what was rendered', async () => {
    const c = child([item('i')]);
    const w = useKidWrites();
    await Promise.all([
      w.updateItem(c, 'i', (it) => ({ ...it, remindDaysBefore: 3 })),
      w.updateItem(c, 'i', (it) => ({ ...it, name: 'School fee' })),
    ]);
    const saved = lastChild(c.id).items[0];
    expect(saved?.remindDaysBefore).toBe(3);
    expect(saved?.name).toBe('School fee');
  });

  it('a details save keeps an item added just before it', async () => {
    const c = child([]);
    const w = useKidWrites();
    await w.addItem(c, item('i'));
    await w.saveChild(c, { school: 'Hill School' });
    const saved = lastChild(c.id);
    expect(saved.school).toBe('Hill School');
    expect(saved.items.map((i) => i.id)).toEqual(['i']);
  });
});
