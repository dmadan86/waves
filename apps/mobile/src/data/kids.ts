/** Kids, read from and written to the same store Vehicles and Rentals use (Personal or a couple/home space). */

import { useMemo } from 'react';
import { randomUUID } from 'expo-crypto';

import {
  decodeChild,
  encodeChild,
  encodeTxn,
  type ChildItem,
  type ChildTerm,
  type PersonalChild,
} from '@waves/core';

import { useRentalStore, type RentalStore } from '@/data/personalWealth';
import { KIDS_CATEGORY, setTermPaid, termNote } from '@/lib/kidsPlan';

export function useKids(groupId?: string): readonly PersonalChild[] {
  const { records } = useRentalStore(groupId);
  return useMemo(
    () =>
      records
        .filter((r) => r.record_kind === 'child')
        .map((r) => decodeChild(r.id, r.data))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [records],
  );
}

export type ChildDraft = Omit<PersonalChild, 'id' | 'items' | 'customFields' | 'notes' | 'carried'>;

export const putChild = (store: RentalStore, c: PersonalChild): Promise<unknown> => {
  const { id, ...rest } = c;
  return store.upsert(id, 'child', encodeChild(rest));
};

export function useKidWrites(groupId?: string) {
  const store = useRentalStore(groupId);
  return {
    async createChild(d: ChildDraft): Promise<string> {
      const id = randomUUID();
      await putChild(store, { id, ...d, notes: null, customFields: [], items: [] });
      return id;
    },
    saveChild: (c: PersonalChild) => putChild(store, c),
    /** Replace one item (or add it when new) and save the child. */
    saveItem: (c: PersonalChild, item: ChildItem) =>
      putChild(store, {
        ...c,
        items: c.items.some((i) => i.id === item.id)
          ? c.items.map((i) => (i.id === item.id ? item : i))
          : [...c.items, item],
      }),
    deleteItem: (c: PersonalChild, itemId: string) =>
      putChild(store, { ...c, items: c.items.filter((i) => i.id !== itemId) }),
    deleteChild: (id: string) => store.del(id),
    /**
     * Pay one term: an ordinary expense tagged with the child (so it shows in Transactions and
     * Reports), then the term remembers the day and the entry. The entry is written first, so a
     * failure leaves the term unpaid and the tap can simply be tried again.
     */
    async payTerm(
      c: PersonalChild,
      item: ChildItem,
      term: ChildTerm,
      pay: { amount: bigint; date: string; itemName: string },
    ): Promise<void> {
      const txnId = randomUUID();
      await store.upsert(
        txnId,
        'txn',
        encodeTxn({
          kind: 'expense',
          amount: pay.amount,
          currency: c.currency,
          category: KIDS_CATEGORY,
          note: termNote(pay.itemName, term.name, c.name),
          date: pay.date,
          loanId: null,
          recurringId: null,
          childId: c.id,
          childName: c.name,
          childFor: pay.itemName,
        }),
      );
      // A term with no amount learns it from what was paid.
      const paid = setTermPaid(item, term.id, { on: pay.date, txnId });
      await putChild(store, {
        ...c,
        items: c.items.map((i) =>
          i.id === item.id
            ? {
                ...paid,
                terms: paid.terms.map((t) =>
                  t.id === term.id && t.amount === null ? { ...t, amount: pay.amount } : t,
                ),
              }
            : i,
        ),
      });
    },
    /** Undo a payment: the term is due again first, then the entry it recorded goes. */
    async unpayTerm(c: PersonalChild, item: ChildItem, term: ChildTerm): Promise<void> {
      const next = setTermPaid(item, term.id, null);
      await putChild(store, { ...c, items: c.items.map((i) => (i.id === item.id ? next : i)) });
      if (term.txnId) await store.del(term.txnId);
    },
  };
}
