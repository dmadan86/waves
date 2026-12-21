// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { ColumnMapper, choiceLabel } from '@/components/import/ColumnMapper';
import { PeopleMapper } from '@/components/import/PeopleMapper';
import { RowEditSheet } from '@/components/import/RowEditSheet';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { GHOST } from '@/lib/groupImport/people';
import { COLUMN_CHOICES } from '@/lib/groupImport/columns';

import { mount } from './covD-F4-util';

vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));

const t = STRINGS_BY_LANGUAGE.en;
const g = t.groupImport;

const layout = {
  kind: 'flat',
  headerRow: 0,
  columns: { date: 0, description: 1, amount: 2 },
  personColumns: [{ column: 3, name: 'Asha' }],
  dateOrder: 'dmy',
  dateBasis: 'text',
  dateAmbiguous: true,
  dateMixed: false,
  decimalStyle: 'dot',
  decimalAmbiguous: true,
} as never;

describe('ColumnMapper', () => {
  it('labels every choice', () => {
    for (const c of COLUMN_CHOICES) expect(choiceLabel(c, g)).toBeTruthy();
  });

  it('shows columns, ambiguity chips, preview and picks a column', async () => {
    const onPick = vi.fn();
    const onDateOrder = vi.fn();
    const onDecimalStyle = vi.fn();
    const d = await mount(
      <ColumnMapper
        header={['Date', 'What', 'Amount', 'Asha', '  ']}
        samples={['03/04/2024', 'Dinner', '120', '', '']}
        layout={layout}
        detected={layout}
        preview={[
          {
            key: 'a',
            description: 'Dinner',
            date: '2024-04-03',
            amount: 12000n,
            currency: 'INR' as never,
            unreadable: false,
          },
          {
            key: 'b',
            description: 'Taxi',
            date: null,
            amount: null,
            currency: 'INR' as never,
            unreadable: false,
          },
          {
            key: 'c',
            description: 'Junk',
            date: null,
            amount: null,
            currency: 'INR' as never,
            unreadable: true,
          },
        ]}
        noAmount
        dateSample="03/04/2024"
        onPick={onPick}
        onDateOrder={onDateOrder}
        onDecimalStyle={onDecimalStyle}
      />,
    );
    expect(d.has('Dinner')).toBe(true);
    expect(d.has(g.previewUnreadable)).toBe(true);
    expect(d.has(g.needAmount)).toBe(true);
    expect(d.has(g.columnFallback.replace('{n}', '5'))).toBe(true);
    await d.tap(g.dateMonthFirst);
    expect(onDateOrder).toHaveBeenCalledWith('mdy');
    await d.tap('1.234,56');
    expect(onDecimalStyle).toHaveBeenCalledWith('comma');
    await d.tap(`What, ${g.colDescription}`);
    expect(d.has(g.chooseColumn.replace('{header}', 'What'))).toBe(true);
    await d.tap(g.colCategory);
    expect(onPick).toHaveBeenCalledWith(1, 'category');
  });
});

describe('PeopleMapper', () => {
  it('maps people and offers rest-as-new', async () => {
    const onMap = vi.fn();
    const onRestAsNew = vi.fn();
    const d = await mount(
      <PeopleMapper
        people={['Asha', 'Ravi', 'Kim', 'Zed']}
        mapping={{ Asha: 'm1', Ravi: GHOST, Kim: 'gone' }}
        matched={{ Asha: true }}
        members={[{ id: 'm1', label: 'Asha K' }]}
        merged={[['Asha', 'asha ']]}
        onMap={onMap}
        onRestAsNew={onRestAsNew}
      />,
    );
    expect(d.has('Asha K')).toBe(true);
    expect(d.has(g.matchedByName)).toBe(true);
    expect(d.has(g.chooseWho)).toBe(true);
    await d.tap(g.addRestAsNew);
    expect(onRestAsNew).toHaveBeenCalled();
    await d.tap(`Zed. ${g.chooseWho}`);
    await d.tap('Asha K', -1);
    expect(onMap).toHaveBeenCalledWith('Zed', 'm1');
    await d.tap(`Zed. ${g.chooseWho}`);
    const adds = d.labels();
    expect(adds.length).toBeGreaterThan(0);
    await d.tap(g.addAsNew, -1);
    expect(onMap).toHaveBeenCalledWith('Zed', GHOST);
  });

  it('says when there are no people', async () => {
    const d = await mount(
      <PeopleMapper
        people={[]}
        mapping={{}}
        matched={{}}
        members={[]}
        merged={[]}
        onMap={() => {}}
        onRestAsNew={() => {}}
      />,
    );
    expect(d.has(t.importLedger.problemNoPeople)).toBe(true);
  });
});

const row = {
  key: 'r',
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
  sharers: ['Asha', 'Ravi', 'Ghost'],
  issues: [],
  duplicate: null,
  foreign: false,
  edited: false,
} as never;

describe('RowEditSheet', () => {
  it('validates and saves edits', async () => {
    const onSave = vi.fn();
    const onReset = vi.fn();
    const d = await mount(
      <RowEditSheet
        context={{ row, people: ['Asha', 'Ravi'], category: null, decimalStyle: 'dot' }}
        edited
        nameOf={(n) => `@${n}`}
        onSave={onSave}
        onReset={onReset}
        onClose={() => {}}
      />,
    );
    await d.input(g.fieldAmount, 'abc');
    await d.tap(t.common.save);
    expect(d.has(g.invalidAmount)).toBe(true);
    await d.input(g.fieldAmount, '150');
    await d.input('Date (YYYY-MM-DD)', 'nope');
    await d.tap(t.common.save);
    expect(d.has(g.invalidDate)).toBe(true);
    await d.input('Date (YYYY-MM-DD)', '2024-05-01');
    await d.input(g.fieldDescription, 'Lunch');
    await d.tap('@Ravi', 0);
    await d.tap('@Ravi', 1);
    await d.tap('@Asha', 1);
    await d.tap(t.categories.food);
    await d.tap(g.categoryNone);
    await d.tap(t.common.save);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Lunch',
        amount: 15000n,
        date: '2024-05-01',
        payer: 'Ravi',
        category: null,
      }),
    );
    await d.tap(g.resetRow);
    expect(onReset).toHaveBeenCalled();
  });

  it('settlement rows hide expense fields; cancel closes', async () => {
    const onClose = vi.fn();
    const d = await mount(
      <RowEditSheet
        context={{
          row: { ...(row as object), kind: 'settlement', amount: null, date: null } as never,
          people: ['Asha'],
          category: 'food',
          decimalStyle: 'dot',
        }}
        edited={false}
        nameOf={(n) => n}
        onSave={() => {}}
        onReset={() => {}}
        onClose={onClose}
      />,
    );
    expect(d.has(g.fieldPayer)).toBe(false);
    await d.tap(t.common.cancel);
    expect(onClose).toHaveBeenCalled();
  });
});
