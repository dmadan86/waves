/** Kids, read from and written to the same store Vehicles and Rentals use (Personal or a couple/home space). */

import { useMemo } from 'react';
import { randomUUID } from 'expo-crypto';

import {
  childLedgerCategory,
  decodeChild,
  encodeChild,
  encodeTxn,
  type ChildItem,
  type PersonalChild,
} from '@waves/core';

import { useRentalStore, useSpaceCurrency, type RentalStore } from '@/data/personalWealth';
import {
  assertWithinCaps,
  forgetWritten,
  kidTermTxnId,
  latestChild,
  noteWritten,
  serialise,
} from '@/lib/kidWrites';
import { kidCurrency, setTermPaid, termNote, withKidCurrency } from '@/lib/kidsPlan';

/**
 * The space's children, each with a currency every screen can format in: a record with none
 * (empty decodes as '') reads as the space's own, so no reader meets an empty code.
 */
export function useKids(groupId?: string): readonly PersonalChild[] {
  const { records } = useRentalStore(groupId);
  const spaceCurrency = useSpaceCurrency(groupId);
  return useMemo(
    () =>
      records
        .filter((r) => r.record_kind === 'child')
        .map((r) => withKidCurrency(decodeChild(r.id, r.data), spaceCurrency))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [records, spaceCurrency],
  );
}

export type ChildDraft = Omit<PersonalChild, 'id' | 'items' | 'customFields' | 'notes' | 'carried'>;

/** Write one child; refuses one past a limit rather than let the decoder drop the overflow. */
export const putChild = (store: RentalStore, c: PersonalChild): Promise<unknown> => {
  assertWithinCaps(c);
  const { id, ...rest } = c;
  return store.upsert(id, 'child', encodeChild(rest));
};

const replaceItem = (c: PersonalChild, item: ChildItem): PersonalChild => ({
  ...c,
  items: c.items.map((i) => (i.id === item.id ? item : i)),
});

export function useKidWrites(groupId?: string) {
  const store = useRentalStore(groupId);
  const spaceCurrency = useSpaceCurrency(groupId);
  /**
   * Change a child, one write at a time per child, starting from the newest copy this phone has
   * (see lib/kidWrites): `change` gets that copy, never the one a screen rendered. Returning null
   * writes nothing.
   */
  const update = (
    rendered: PersonalChild,
    change: (latest: PersonalChild) => PersonalChild | null,
  ): Promise<void> =>
    serialise(rendered.id, async () => {
      const next = change(latestChild(rendered, Date.now()));
      if (!next) return;
      await putChild(store, next);
      noteWritten(next, Date.now());
    });
  /** Change one item of a child; nothing is written when the item is gone. */
  const updateItem = (
    rendered: PersonalChild,
    itemId: string,
    change: (latest: ChildItem) => ChildItem,
  ): Promise<void> =>
    update(rendered, (c) => {
      const item = c.items.find((i) => i.id === itemId);
      return item ? replaceItem(c, change(item)) : null;
    });
  return {
    async createChild(d: ChildDraft): Promise<string> {
      const id = randomUUID();
      await putChild(store, {
        id,
        ...d,
        currency: kidCurrency(d.currency, spaceCurrency),
        notes: null,
        customFields: [],
        items: [],
      });
      return id;
    },
    /** Change a child's own details (name, school, notes...) on the newest copy; items untouched. */
    saveChild: (c: PersonalChild, patch: Partial<Omit<PersonalChild, 'id' | 'items'>>) =>
      update(c, (latest) => ({ ...latest, ...patch })),
    /** Add a new item (refused past MAX_ITEMS), or replace one that is already there. */
    addItem: (c: PersonalChild, item: ChildItem) =>
      update(c, (latest) =>
        latest.items.some((i) => i.id === item.id)
          ? replaceItem(latest, item)
          : { ...latest, items: [...latest.items, item] },
      ),
    updateItem,
    deleteItem: (c: PersonalChild, itemId: string) =>
      update(c, (latest) => ({ ...latest, items: latest.items.filter((i) => i.id !== itemId) })),
    async deleteChild(id: string): Promise<void> {
      await serialise(id, () => store.del(id));
      forgetWritten(id);
    },
    /**
     * Pay one term: an ordinary expense tagged with the child (so it shows in Transactions and
     * Reports) and filed under the item's category, then the term remembers the day and the entry. The entry's id is derived from the
     * term, so if marking the term fails after the entry is written, trying again rewrites that
     * same entry rather than adding a second one. A term already paid is left alone.
     */
    payTerm(
      rendered: PersonalChild,
      itemId: string,
      termId: string,
      pay: { amount: bigint; date: string; itemName: string },
    ): Promise<void> {
      return serialise(rendered.id, async () => {
        const c = latestChild(rendered, Date.now());
        const item = c.items.find((i) => i.id === itemId);
        const term = item?.terms.find((t) => t.id === termId);
        if (!item || !term) throw new Error('KIDS_TERM_GONE');
        if (term.paidOn) return;
        const txnId = kidTermTxnId(c.id, item.id, term.id);
        // A term with no amount learns it from what was paid.
        const paid = setTermPaid(item, term.id, { on: pay.date, txnId });
        const next = replaceItem(c, {
          ...paid,
          terms: paid.terms.map((t) =>
            t.id === term.id && t.amount === null ? { ...t, amount: pay.amount } : t,
          ),
        });
        assertWithinCaps(next);
        await store.upsert(
          txnId,
          'txn',
          encodeTxn({
            kind: 'expense',
            amount: pay.amount,
            // Never an empty code onto the ledger, where every screen formats it.
            currency: kidCurrency(c.currency, spaceCurrency),
            // The item's own kind of cost; education, and items saved before categories, as Other.
            category: childLedgerCategory(item.category),
            note: termNote(pay.itemName, term.name, c.name),
            date: pay.date,
            loanId: null,
            recurringId: null,
            childId: c.id,
            childName: c.name,
            childFor: pay.itemName,
          }),
        );
        await putChild(store, next);
        noteWritten(next, Date.now());
      });
    },
    /**
     * Undo a payment: the entry it recorded goes first, then the term is due again. A failure
     * part-way leaves a paid term with no entry, which un-marking again finishes; never an entry
     * for a term that says it is due.
     */
    unpayTerm(rendered: PersonalChild, itemId: string, termId: string): Promise<void> {
      return serialise(rendered.id, async () => {
        const c = latestChild(rendered, Date.now());
        const item = c.items.find((i) => i.id === itemId);
        const term = item?.terms.find((t) => t.id === termId);
        if (!item || !term) throw new Error('KIDS_TERM_GONE');
        if (!term.paidOn) return;
        if (term.txnId) await store.del(term.txnId);
        const next = replaceItem(c, setTermPaid(item, term.id, null));
        await putChild(store, next);
        noteWritten(next, Date.now());
      });
    },
  };
}
