import { describe, expect, it } from 'vitest';

import {
  CATEGORIES,
  CHILD_ITEM_CATEGORIES,
  CHILD_ITEM_PRESETS,
  CHILD_PRESET_CATEGORY,
  childLedgerCategory,
  childOverCap,
  cleanItems,
  decodeChild,
  decodeTxn,
  encodeChild,
  encodeTxn,
  generateTerms,
  MAX_ITEMS,
  MAX_SET_ASIDE,
  MAX_TERMS,
  type ChildItem,
  type ChildTerm,
  type PersonalChild,
} from '../src';

const term = (over: Partial<ChildTerm> = {}): ChildTerm => ({
  id: 't1',
  name: 'Term 1',
  dueDate: '2027-04-01',
  amount: 4_500_000n,
  paidOn: null,
  txnId: null,
  ...over,
});

const item = (over: Partial<ChildItem> = {}): ChildItem => ({
  id: 'i1',
  name: 'School fee',
  preset: 'school_fee',
  terms: [
    term(),
    term({ id: 't2', name: 'Term 2', dueDate: '2027-09-01', amount: 3_000_000n }),
    term({ id: 't3', name: null, dueDate: '2028-01-05', amount: null }),
  ],
  remindDaysBefore: 15,
  plan: {
    target: 3_000_000n,
    dueDate: '2027-09-01',
    startFrom: '2027-06-01',
    cadence: 'monthly',
    nudge: true,
    termId: 't2',
    setAside: [{ id: 's1', date: '2027-06-03', amount: 1_000_000n }],
  },
  ...over,
});

const base: Omit<PersonalChild, 'id'> = {
  name: 'Aarav',
  birthYear: 2018,
  birthDate: '2018-06-02',
  school: 'Green Valley School',
  grade: 'Grade 3',
  yearStartMonth: 4,
  currency: 'INR',
  notes: 'Allergic to peanuts',
  customFields: [{ key: 'Roll no', value: '14' }],
  items: [
    item(),
    item({
      id: 'i2',
      name: 'Swimming',
      preset: null,
      terms: [term({ id: 'm1', name: null, paidOn: '2027-04-02', txnId: 'x1' })],
      remindDaysBefore: 3,
      plan: null,
    }),
  ],
};

describe('child codec', () => {
  it('round-trips items, terms, amounts and the save-up plan', () => {
    const { carried: _c, ...back } = decodeChild('c1', encodeChild(base));
    expect(back).toEqual({ id: 'c1', ...base });
  });

  it('keeps fields a newer app wrote, and known fields win over carried ones', () => {
    const d = decodeChild('c1', { ...encodeChild(base), future: 7 });
    expect(d.carried).toEqual({ future: 7 });
    const out = encodeChild({ ...d, name: 'Aarav K', carried: { future: 7, name: 'stale' } });
    expect(out.future).toBe(7);
    expect(out.name).toBe('Aarav K');
  });

  it('reads an old or empty row as a child with nothing on it', () => {
    const d = decodeChild('c', {});
    expect(d).toMatchObject({
      name: '',
      birthYear: null,
      birthDate: null,
      school: null,
      grade: null,
      yearStartMonth: null,
      currency: '',
      notes: null,
      customFields: [],
      items: [],
    });
    expect(d.carried).toBeUndefined();
  });

  it('tolerates garbage', () => {
    const d = decodeChild('c', {
      name: 42,
      birthYear: 'x',
      birthDate: 'soon',
      grade: '   ',
      yearStartMonth: 13,
      items: [
        5,
        null,
        { id: 'noname' },
        { id: 'a', name: ' Karate ', preset: 'zzz', remindDaysBefore: 9999 },
        { id: 'a', name: 'dup' },
        {
          id: 'b',
          preset: 'tuition',
          terms: [
            { id: 'x', dueDate: '2027-09-01', amount: '-5', paidOn: 'never', txnId: 'z' },
            { id: 'y', dueDate: 'bad' },
            { id: 'w', dueDate: '2027-01-10', amount: 'abc' },
            { id: 'x', dueDate: '2027-02-02' },
          ],
          plan: { target: '100', dueDate: '2027-09-01', startFrom: '2028-01-01', termId: 'gone' },
        },
        { id: 'c', name: 'Bad plan', plan: { target: 0, dueDate: '2027-01-01' } },
      ],
    });
    expect(d.name).toBe('');
    expect(d.birthYear).toBeNull();
    expect(d.birthDate).toBeNull();
    expect(d.grade).toBeNull();
    expect(d.yearStartMonth).toBeNull();
    expect(d.items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(d.items[0]).toMatchObject({ name: 'Karate', preset: null, remindDaysBefore: 15 });
    const b = d.items[1];
    expect(b?.name).toBe('');
    expect(b?.preset).toBe('tuition');
    // Sorted by date; bad dates and duplicate ids dropped; a bad paid date means unpaid.
    expect(b?.terms.map((t) => [t.id, t.amount, t.paidOn, t.txnId])).toEqual([
      ['w', null, null, null],
      ['x', null, null, null],
    ]);
    // Saving cannot start after the due date, and a plan for a missing term is for the whole item.
    expect(b?.plan).toMatchObject({
      target: 100n,
      startFrom: '2027-09-01',
      termId: null,
      cadence: 'monthly',
      nudge: true,
      setAside: [],
    });
    expect(d.items[2]?.plan).toBeNull();
  });

  it('caps items and terms', () => {
    const many = Array.from({ length: MAX_ITEMS + 5 }, (_, i) => item({ id: `i${i}` }));
    expect(cleanItems(many)).toHaveLength(MAX_ITEMS);
    const terms = Array.from({ length: MAX_TERMS + 6 }, (_, i) =>
      term({ id: `t${i}`, dueDate: `2027-01-${String((i % 28) + 1).padStart(2, '0')}` }),
    );
    expect(cleanItems([item({ terms, plan: null })])[0]?.terms).toHaveLength(MAX_TERMS);
  });
});

describe('generate terms', () => {
  let n = 0;
  const newId = () => `g${++n}`;
  it('monthly keeps the day after a short month', () => {
    const t = generateTerms({
      first: '2027-01-31',
      every: 'month',
      count: 3,
      amount: 500_00n,
      name: (i) => `Month ${i}`,
      newId,
    });
    expect(t.map((x) => [x.name, x.dueDate, x.amount])).toEqual([
      ['Month 1', '2027-01-31', 500_00n],
      ['Month 2', '2027-02-28', 500_00n],
      ['Month 3', '2027-03-31', 500_00n],
    ]);
    expect(t.every((x) => x.paidOn === null)).toBe(true);
  });
  it('quarterly and yearly', () => {
    const q = generateTerms({
      first: '2027-04-10',
      every: 'quarter',
      count: 4,
      amount: null,
      name: String,
      newId,
    });
    expect(q.map((x) => x.dueDate)).toEqual([
      '2027-04-10',
      '2027-07-10',
      '2027-10-10',
      '2028-01-10',
    ]);
    expect(q[0]?.amount).toBeNull();
    const y = generateTerms({
      first: '2027-06-01',
      every: 'year',
      count: 2,
      amount: 1n,
      name: String,
      newId,
    });
    expect(y.map((x) => x.dueDate)).toEqual(['2027-06-01', '2028-06-01']);
  });
  it('clamps the count and refuses a bad date', () => {
    expect(
      generateTerms({
        first: '2027-01-01',
        every: 'month',
        count: 99,
        amount: null,
        name: String,
        newId,
      }),
    ).toHaveLength(MAX_TERMS);
    expect(
      generateTerms({
        first: '2027-01-01',
        every: 'month',
        count: 0,
        amount: null,
        name: String,
        newId,
      }),
    ).toHaveLength(1);
    expect(
      generateTerms({ first: 'soon', every: 'month', count: 3, amount: null, name: String, newId }),
    ).toEqual([]);
  });
});

describe('child expense tagging', () => {
  const txn = {
    kind: 'expense' as const,
    amount: 4_500_000n,
    currency: 'INR',
    category: 'other',
    note: null,
    date: '2027-04-01',
    loanId: null,
    recurringId: null,
  };
  it('round-trips the child, the name snapshot and what it was for', () => {
    const d = decodeTxn(
      't',
      encodeTxn({ ...txn, childId: 'c1', childName: 'Aarav', childFor: 'School fee' }),
    );
    expect(d.childId).toBe('c1');
    expect(d.childName).toBe('Aarav');
    expect(d.childFor).toBe('School fee');
    expect(d.carried).toBeUndefined();
  });
  it('leaves untagged entries byte-identical', () => {
    expect(encodeTxn(txn)).not.toHaveProperty('childId');
    expect(decodeTxn('t', encodeTxn(txn))).not.toHaveProperty('childId');
  });
  it('ignores a name with no child', () => {
    const d = decodeTxn('t', { ...encodeTxn(txn), childName: 'x', childFor: 'y' });
    expect(d).not.toHaveProperty('childName');
    expect(d).not.toHaveProperty('childFor');
  });
});

describe('childOverCap', () => {
  const item = (id: string, over: Partial<ChildItem> = {}): ChildItem => ({
    id,
    name: 'Fee',
    preset: null,
    terms: [],
    remindDaysBefore: 15,
    plan: null,
    ...over,
  });
  const terms = (n: number): ChildTerm[] =>
    Array.from({ length: n }, (_, i) => term({ id: `t${i}`, name: null }));
  const plan = (n: number) => ({
    target: 10n,
    dueDate: '2027-06-01',
    startFrom: '2027-01-01',
    cadence: 'monthly' as const,
    nudge: true,
    termId: null,
    setAside: Array.from({ length: n }, (_, i) => ({
      id: `s${i}`,
      date: '2027-01-01',
      amount: 1n,
    })),
  });
  const items = (n: number): ChildItem[] => Array.from({ length: n }, (_, i) => item(`i${i}`));

  it('is null at every limit', () => {
    expect(childOverCap({ items: items(MAX_ITEMS) })).toBeNull();
    expect(childOverCap({ items: [item('a', { terms: terms(MAX_TERMS) })] })).toBeNull();
    expect(childOverCap({ items: [item('a', { plan: plan(MAX_SET_ASIDE) })] })).toBeNull();
  });
  it('names the limit passed', () => {
    expect(childOverCap({ items: items(MAX_ITEMS + 1) })).toBe('items');
    expect(childOverCap({ items: [item('a', { terms: terms(MAX_TERMS + 1) })] })).toBe('terms');
    expect(childOverCap({ items: [item('a', { plan: plan(MAX_SET_ASIDE + 1) })] })).toBe(
      'setAside',
    );
  });
});

describe('item category', () => {
  it('an item saved before categories existed loads without one', () => {
    const { category: _gone, ...old } = item();
    const raw = encodeChild({ ...base, items: [old] });
    const items = raw.items as Record<string, unknown>[];
    delete items[0]!.category;
    const back = decodeChild('c1', raw).items[0];
    expect(back?.name).toBe('School fee');
    expect(back?.terms).toHaveLength(3);
    expect(back).not.toHaveProperty('category');
    expect(childLedgerCategory(back?.category)).toBe('other');
  });

  it('round-trips a category and drops one it does not know', () => {
    const back = decodeChild('c1', encodeChild({ ...base, items: [item({ category: 'travel' })] }));
    expect(back.items[0]?.category).toBe('travel');
    const raw = encodeChild({ ...base, items: [item()] });
    (raw.items as Record<string, unknown>[])[0]!.category = 'spaceship';
    expect(decodeChild('c1', raw).items[0]).not.toHaveProperty('category');
  });

  it('every category but education is a built-in expense category', () => {
    const builtins = new Set<string>(CATEGORIES.map((c) => c.id));
    for (const c of CHILD_ITEM_CATEGORIES) {
      expect(childLedgerCategory(c)).toBe(c === 'education' ? 'other' : c);
      expect(builtins.has(childLedgerCategory(c))).toBe(true);
    }
  });

  it('every quick name suggests a category', () => {
    for (const p of CHILD_ITEM_PRESETS)
      expect(CHILD_ITEM_CATEGORIES).toContain(CHILD_PRESET_CATEGORY[p]);
  });
});
