import { describe, expect, it } from 'vitest';

import {
  answerQuestion,
  isReady,
  needsCheckCount,
  parseEntries,
  saveSummary,
  typeAmount,
  undoBatch,
  writeTarget,
  type EntryContext,
  type EntryDraft,
  type SavedBatch,
} from '../src/lib/voiceEntry/entries';

let n = 0;
const ctx = (over: Partial<EntryContext> = {}): EntryContext => ({
  currency: 'INR',
  today: '2026-12-22',
  people: null,
  strings: {
    amountWhich: 'Was that {a} or {b}?',
    amountTotalOrEach: '{amount} total or {amount} each?',
    amountTotal: '{amount} total',
    amountEach: '{amount} each',
    whichDollars: 'US or Australian dollars?',
    dollarNames: { USD: 'US', AUD: 'AU' },
    twoEntries: '{first} and {second} separately',
    wasIt: 'Was it {a} or {b}?',
  },
  formatMajor: (major, currency) => `${currency} ${major}`,
  newId: () => `id${(n += 1)}`,
  ...over,
});

describe('sentences naming people', () => {
  it.each(['Ravi paid 600 for dinner with Priya', 'lunch 300 split with Ravi'])(
    '%s goes to the assistant',
    (text) => {
      expect(parseEntries(text, ctx({ people: 6 })).kind).toBe('command');
    },
  );
  it('keeps a plain entry', () => {
    expect(parseEntries('I paid 200 for tea', ctx()).kind).toBe('entries');
  });
});

describe('a different space re-reads the same words', () => {
  it('takes the new currency', () => {
    const [inr] = entries('lunch 500');
    const [usd] = entries('lunch 500', { currency: 'USD' });
    expect([inr?.currency, usd?.currency]).toEqual(['INR', 'USD']);
  });
});

const entries = (text: string, over?: Partial<EntryContext>): EntryDraft[] => {
  const parsed = parseEntries(text, ctx(over));
  if (parsed.kind !== 'entries') throw new Error(`${text}: ${parsed.kind}`);
  return parsed.drafts;
};

describe('live rows from a (partial) transcript', () => {
  it('gives one row per spoken clause, in the space currency', () => {
    const rows = entries('chai 30, samosa 40, auto 60');
    expect(rows.map((r) => [r.note.toLowerCase(), r.amount])).toEqual([
      ['chai', '30'],
      ['samosa', '40'],
      ['auto', '60'],
    ]);
    expect(rows.every((r) => r.currency === 'INR' && isReady(r))).toBe(true);
  });

  it('has nothing to show until an amount is heard', () => {
    expect(parseEntries('10000 rupees for', ctx()).kind).toBe('entries');
    expect(parseEntries('I got salary for', ctx()).kind).toBe('none');
    expect(parseEntries('', ctx()).kind).toBe('none');
  });

  it('reads income and labels it income', () => {
    const [row] = entries('got salary 52000');
    expect(row.kind).toBe('income');
    expect(row.amount).toBe('52000');
  });

  it('keeps a spoken currency over the space one', () => {
    const [row] = entries('lunch 12 dollars', { currency: 'INR' });
    expect(row.currency).not.toBe('INR');
  });

  it('hands commands and questions to the assistant', () => {
    expect(parseEntries('settle up with Ravi', ctx()).kind).toBe('command');
    expect(parseEntries('how much did I spend on food?', ctx()).kind).toBe('command');
    expect(parseEntries('create group Goa with Ravi and Anu', ctx()).kind).toBe('command');
  });
});

describe('ready or needs a choice', () => {
  it('asks "15 or 50" but fills in the likelier one, so it can be saved straight away', () => {
    const rows = entries('fifteen rupees for tea', { alternatives: ['fifty rupees for tea'] });
    const [row] = rows;
    expect(row.questions[0].prompt).toBe('Was that INR 15 or INR 50?');
    expect(row.amount).toBe('15');
    expect(isReady(row)).toBe(true);
    expect(needsCheckCount(rows)).toBe(0);
    const next = answerQuestion(rows, row.key, 'b', ctx().newId);
    expect(next[0].amount).toBe('50');
    expect(isReady(next[0])).toBe(true);
    expect(next[0].questions).toHaveLength(0);
  });

  it('turns "300 and 44 for lunch" into 344 with a choice, and the other answer into two entries', () => {
    const rows = entries('300 and 44 for lunch');
    expect(rows).toHaveLength(1);
    expect(rows[0].amount).toBe('344');
    expect(isReady(rows[0])).toBe(true);
    const two = answerQuestion(rows, rows[0].key, 'two', ctx().newId);
    expect(two.map((d) => d.amount)).toEqual(['300', '44']);
    expect(two.every(isReady)).toBe(true);
    expect(new Set(two.map((d) => d.key)).size).toBe(2);
    const sum = answerQuestion(rows, rows[0].key, 'sum', ctx().newId);
    expect(sum).toHaveLength(1);
    expect(isReady(sum[0])).toBe(true);
  });

  it('typing the amount settles the amount question', () => {
    const rows = entries('300 and 44 for lunch');
    const typed = typeAmount(rows[0], '344');
    expect(isReady(typed)).toBe(true);
    expect(isReady({ ...typed, amount: '' })).toBe(false);
  });
});

describe('the Save button', () => {
  const row = (over: Partial<EntryDraft>): EntryDraft => ({
    key: 'k',
    kind: 'expense',
    note: 'x',
    amount: '30',
    currency: 'INR',
    category: null,
    guessed: true,
    date: '2026-12-22',
    questions: [],
    ...over,
  });
  const open = { kind: 'currency' as const, prompt: '?', answers: [] };

  it('is empty when nothing is ready', () => {
    expect(saveSummary([row({ questions: [open] })]).label).toBe('none');
    expect(saveSummary([]).count).toBe(0);
  });

  it('totals only the ready entries', () => {
    const s = saveSummary([
      row({ amount: '30' }),
      row({ amount: '44' }),
      row({ questions: [open] }),
    ]);
    expect(s).toMatchObject({ count: 2, label: 'expense', minor: 7400n, currency: 'INR' });
  });

  it('names income, and falls back to a count for mixed kinds or currencies', () => {
    expect(saveSummary([row({ kind: 'income', amount: '810' })]).label).toBe('income');
    expect(saveSummary([row({}), row({ kind: 'income' })]).label).toBe('mixed');
    expect(saveSummary([row({}), row({ currency: 'USD' })]).label).toBe('mixed');
  });
});

describe('where an entry is written', () => {
  it('sends income to Personal, expenses to the space', () => {
    expect(writeTarget({ kind: 'income' }, { kind: 'group', company: false })).toBe('personal');
    expect(writeTarget({ kind: 'expense' }, { kind: 'group', company: false })).toBe('group');
    expect(writeTarget({ kind: 'expense' }, { kind: 'group', company: true })).toBe('company');
    expect(writeTarget({ kind: 'expense' }, { kind: 'personal' })).toBe('personal');
  });
});

describe('undo', () => {
  const batch: SavedBatch = {
    id: 'b',
    date: '2026-12-22',
    summary: { count: 2, label: 'expense', minor: 100n, currency: 'INR' },
    items: [],
    writes: [
      { id: 'a', kind: 'expense', target: 'personal', groupId: null },
      { id: 'b', kind: 'expense', target: 'group', groupId: 'g' },
    ],
  };

  it('removes every write and reports none left', async () => {
    const gone: string[] = [];
    const left = await undoBatch(batch, async (w) => void gone.push(w.id));
    expect(gone).toEqual(['a', 'b']);
    expect(left).toEqual([]);
  });

  it('keeps going past a failure and returns what is still there', async () => {
    const left = await undoBatch(batch, async (w) => {
      if (w.id === 'a') throw new Error('x');
    });
    expect(left.map((w) => w.id)).toEqual(['a']);
  });
});
