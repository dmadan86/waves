// @vitest-environment happy-dom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { emptyLedgerMapping, type LedgerMapping } from '@waves/core';

import { LedgerColumnsStep } from '@/components/import/LedgerColumnsStep';
import { STRINGS_BY_LANGUAGE } from '@/i18n';

import { mount } from './covD-F4-util';

vi.mock('@shopify/flash-list', async () => {
  const { AllRows } = await import('./covD-F4-util');
  return { FlashList: AllRows };
});

const s = STRINGS_BY_LANGUAGE.en.ledgerImport.columns;

const rows = [
  ['Date', 'Note', 'Amount', 'Out', 'In', 'Cur', 'Long'],
  ['03/04/2024', 'Coffee', '-120', '120', '', 'INR', 'x'.repeat(60)],
  ['05/04/2024', 'Salary', '5000', '', '5000', 'INR', ''],
  ['nonsense', '', 'abc', '', '', '', ''],
];

const seen: LedgerMapping[] = [];

function Harness({
  start,
  onContinue = () => undefined,
}: {
  start: LedgerMapping;
  onContinue?: () => void;
}) {
  const [mapping, setMapping] = useState(start);
  return (
    <LedgerColumnsStep
      rows={rows}
      headers={[...rows[0]!.slice(0, 6), '']}
      mapping={mapping}
      onChange={(m) => {
        seen.push(m);
        setMapping(m);
      }}
      onContinue={onContinue}
      notice="Looks like a bank export"
      fallbackCurrency={'INR' as never}
      idSeed="seed"
      country="IN"
      today="2024-06-01"
      clearance={0}
    />
  );
}

const fieldTap = async (d: Awaited<ReturnType<typeof mount>>, label: string) =>
  d.tap(new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}, `));

describe('LedgerColumnsStep', () => {
  it('maps the columns through the sheets and continues', async () => {
    const onContinue = vi.fn();
    const d = await mount(<Harness start={emptyLedgerMapping(0)} onContinue={onContinue} />);
    expect(d.has('Looks like a bank export')).toBe(true);
    expect(d.has(s.needs)).toBe(true);

    await fieldTap(d, s.date);
    await d.tap(/^Date · /, -1);
    await fieldTap(d, s.amount);
    await d.tap(/^Amount · /, -1);
    expect(seen.at(-1)).toMatchObject({ date: 0, amount: 2 });

    await fieldTap(d, s.type);
    await d.tap(s.none, -1);

    await fieldTap(d, s.notes);
    await d.tap(/^Note · /, -1);
    await d.tap(/^Note · /, -1);
    await d.tap(/^Note · /, -1);
    await d.tap(s.done);
    expect(seen.at(-1)?.notes).toEqual([1]);

    await fieldTap(d, s.currencyColumn);
    await d.tap(/^Cur · /, -1);
    expect(seen.at(-1)).toMatchObject({ currency: 5, fixedCurrency: null });

    await d.tap(s.signAllExp);
    expect(seen.at(-1)?.sign).toBe('allExpense');
    await d.tap(s.twoColumns);
    expect(seen.at(-1)).toMatchObject({ amount: null, debit: 2, credit: null });
    await d.tap(s.oneColumn);
    expect(seen.at(-1)).toMatchObject({ amount: 2, debit: null, credit: null });
    await d.tap(s.monthFirst);
    expect(seen.at(-1)?.dateOrder).toBe('mdy');
    expect(onContinue).not.toHaveBeenCalled();
    await d.tap(s.continue);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('two-column layout and a fixed currency', async () => {
    const d = await mount(
      <Harness
        start={{
          ...emptyLedgerMapping(0),
          date: 0,
          debit: 3,
          credit: 4,
          dateOrder: 'dmy',
          notes: [1, 6],
        }}
      />,
    );
    expect(d.has(s.debit)).toBe(true);
    await fieldTap(d, s.currency);
    await d.tap(/^USD,/);
    expect(seen.at(-1)).toMatchObject({ fixedCurrency: 'USD' });
  });

  it('nothing to preview', async () => {
    const d = await mount(
      <LedgerColumnsStep
        rows={[]}
        headers={[]}
        mapping={emptyLedgerMapping(-1)}
        onChange={vi.fn()}
        onContinue={vi.fn()}
        notice={null}
        fallbackCurrency={'INR' as never}
        idSeed="s"
        country={null}
        today="2024-06-01"
        clearance={0}
      />,
    );
    expect(d.has(s.intro)).toBe(true);
  });
});
