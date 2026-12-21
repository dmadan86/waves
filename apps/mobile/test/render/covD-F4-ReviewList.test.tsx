// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { ReviewList } from '@/components/import/ReviewList';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import type { ReviewModel, ReviewRow } from '@/lib/groupImport/review';

import { mount } from './covD-F4-util';

const g = STRINGS_BY_LANGUAGE.en.groupImport;

const base: ReviewRow = {
  key: 'r1',
  line: 2,
  kind: 'expense',
  date: '2024-04-03',
  description: 'Dinner',
  amount: 12000n,
  currency: 'INR',
  status: 'ok',
  selectable: true,
  ticked: true,
  payers: ['Asha'],
  sharers: ['Asha', 'Ravi'],
  issues: [],
  duplicate: null,
  foreign: false,
  edited: false,
};

const rows: ReviewRow[] = [
  base,
  {
    ...base,
    key: 'r2',
    description: 'Taxi',
    status: 'duplicate',
    ticked: false,
    edited: true,
    foreign: true,
    currency: 'USD',
    duplicate: {
      level: 'exact',
      existing: { description: 'Taxi', date: '2024-04-02', amount: 500n, currency: 'USD' },
    } as never,
  },
  {
    ...base,
    key: 'r3',
    description: 'Broken',
    status: 'wont',
    selectable: false,
    ticked: false,
    amount: null,
    date: null,
    payers: [],
    issues: [
      { severity: 'warning', code: 'missing_date', field: 'date', message: 'm' },
      { severity: 'error', code: 'bad_amount', field: 'amount', message: 'm' },
    ] as never,
  },
  {
    ...base,
    key: 'r4',
    kind: 'settlement',
    description: 'Paid back',
    status: 'attention',
    payers: ['Ravi'],
    sharers: ['Asha'],
  },
];

const model = (over: Partial<ReviewModel> = {}): ReviewModel => ({
  rows,
  summary: {
    expenses: 3,
    settlements: 1,
    total: 12000n,
    otherCurrency: 1,
    firstDate: '2024-04-02',
    lastDate: '2024-04-03',
    newPeople: 1,
    left: 1,
  },
  changes: Array.from({ length: 8 }, (_, i) => ({
    name: `P${i}`,
    memberId: null,
    net: BigInt(i * 100 - 300),
  })),
  counts: { all: 4, attention: 1, wont: 1, duplicates: 1 },
  selected: [],
  people: [],
  equal: new Set(),
  ...over,
});

describe('ReviewList', () => {
  it('summary, changes, filters, rows; ticks and edits', async () => {
    const onFilter = vi.fn();
    const onTick = vi.fn();
    const onEdit = vi.fn();
    const d = await mount(
      <ReviewList
        model={model()}
        filter="all"
        groupCurrency={'INR' as never}
        note="Heads up"
        nameOf={(n) => `~${n}`}
        onFilter={onFilter}
        onTick={onTick}
        onEdit={onEdit}
      />,
    );
    expect(d.has('Heads up')).toBe(true);
    expect(d.has(g.changesTitle)).toBe(true);
    expect(d.has('~P0')).toBe(true);
    expect(d.has(g.edited)).toBe(true);
    expect(d.has('~Ravi')).toBe(true);
    await d.tap(`${g.filterWont} 1`);
    expect(onFilter).toHaveBeenCalledWith('wont');
    await d.tap(`Taxi, ${g.stateDuplicate}`);
    expect(onTick).toHaveBeenCalledWith('r2', true);
    await d.tap(/^Dinner, /, -1);
    expect(onEdit).toHaveBeenCalledWith('r1');
  });

  it('filtered to nothing', async () => {
    const d = await mount(
      <ReviewList
        model={model({
          changes: [],
          summary: {
            ...model().summary,
            settlements: 0,
            otherCurrency: 0,
            firstDate: null,
            newPeople: 0,
            left: 0,
          },
          counts: { all: 4, attention: 0, wont: 0, duplicates: 0 },
          rows: [base],
        })}
        filter="attention"
        groupCurrency={'INR' as never}
        note={null}
        nameOf={(n) => n}
        onFilter={() => {}}
        onTick={() => {}}
        onEdit={() => {}}
      />,
    );
    expect(d.has(g.noneHere)).toBe(true);
  });
});
