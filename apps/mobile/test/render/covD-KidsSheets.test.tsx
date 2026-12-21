// @vitest-environment happy-dom
import { createElement as ce, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { CategoryGrid, ItemNameField, QuickNameChips } from '@/components/kids/ItemFormParts';
import { KidsReport } from '@/components/kids/KidsReport';
import {
  GenerateSheet,
  PaySheet,
  PlanSheet,
  SetAsideSheet,
  TermSheet,
} from '@/components/kids/KidsSheets';

import { fakeClock } from './covD-F5-util';
import { mount, type Mounted } from './covD-mount';

const btn = (label: string, onClick?: () => void) =>
  ce('button', { key: label, 'aria-label': label, onClick }, label);

vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children, title }: { children: ReactNode; title?: string }) =>
    ce('div', null, title, children),
  AmountField: ({ label, onChange }: { label: string; onChange: (v: bigint) => void }) =>
    ce(
      'div',
      null,
      btn(`amt:${label}`, () => onChange(50000n)),
      btn(`amt0:${label}`, () => onChange(0n)),
    ),
  ChipRow: ({
    options,
    onChange,
  }: {
    options: { value: string; label: string }[];
    onChange: (v: string) => void;
  }) =>
    ce(
      'div',
      null,
      options.map((o) => btn(`chip:${o.label}`, () => onChange(o.value))),
    ),
  Toggle: ({ value, onValueChange }: { value: boolean; onValueChange: (v: boolean) => void }) =>
    btn(`toggle:${value}`, () => onValueChange(!value)),
}));
vi.mock('@/components/wealth/parts', () => ({
  useWealthMoney: () => (n: bigint, c: string) => `${c}${n}`,
  TextAnswer: ({ label, onChange }: { label: string; onChange: (v: string) => void }) =>
    btn(`text:${label}`, () => onChange('  Term A  ')),
  DateAnswer: ({ label, onChange }: { label: string; onChange: (v: string | null) => void }) =>
    ce(
      'div',
      null,
      btn(`date:${label}`, () => onChange('2027-06-01')),
      btn(`nodate:${label}`, () => onChange(null)),
    ),
}));
vi.mock('@/lib/kidsPlan', async (orig) => ({
  ...(await orig<typeof import('@/lib/kidsPlan')>()),
  kidsReportFigures: (kids: unknown[]) =>
    kids.length
      ? {
          currency: 'USD',
          year: { total: 1000n },
          term: { total: 500n },
          others: [{ amount: 30n, currency: 'EUR' }],
          byItem: [{ label: 'School', total: 900n }],
          upcoming: [{ month: '2027-01', total: 200n }],
          pvd: { paid: 100n, due: 300n, unknown: 2 },
          saved: { plans: 1, saved: 50n, needed: 400n },
        }
      : {
          currency: 'USD',
          year: { total: 0n },
          term: null,
          others: [],
          byItem: [],
          upcoming: [],
          pvd: { paid: 0n, due: 0n, unknown: 0 },
          saved: { plans: 0, saved: 0n, needed: 0n },
        },
}));

const clickRe = async (m: Mounted, re: RegExp) => {
  const all = Array.from(m.el.querySelectorAll('[aria-label]')).filter((n) =>
    re.test(n.getAttribute('aria-label') ?? ''),
  ) as HTMLElement[];
  for (const n of all) await m.press(n.getAttribute('aria-label')!);
  return all.length;
};

describe('Kids sheets', () => {
  it('TermSheet: needs a date, saves, fails with error, deletes', async () => {
    const tick = fakeClock();
    const onSave = vi.fn(async () => undefined);
    const onDelete = vi.fn(async () => {
      throw new Error('nope');
    });
    const m = await mount(
      <TermSheet initial={null} currency="USD" onSave={onSave} onClose={vi.fn()} />,
    );
    await clickRe(m, /^text:/);
    await clickRe(m, /^date:/);
    await clickRe(m, /^amt:/);
    await m.press(/^Save$/);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Term A', dueDate: '2027-06-01', amount: 50000n }),
    );
    await m.unmount();
    const term = {
      id: 't1',
      name: null,
      dueDate: '2027-01-01',
      amount: null,
      paidOn: '2026-12-01',
      txnId: 'x',
    };
    const e = await mount(
      <TermSheet
        initial={term as never}
        currency="USD"
        onSave={onSave}
        onDelete={onDelete}
        onClose={vi.fn()}
      />,
    );
    tick();
    await e.press(/Delete/i);
    expect(onDelete).toHaveBeenCalled();
    expect(e.text()).toMatch(/./);
    await e.unmount();
    vi.useRealTimers();
  });

  it('GenerateSheet: every, counts, room callouts, saves terms', async () => {
    const onSave = vi.fn(async (_t: unknown[]) => undefined);
    const m = await mount(
      <GenerateSheet currency="USD" room={12} onSave={onSave} onClose={vi.fn()} />,
    );
    await clickRe(m, /^chip:/);
    await clickRe(m, /^amt:/);
    await clickRe(m, /^date:/);
    const gen = Array.from(m.el.querySelectorAll('[role="button"]')).pop() as HTMLElement;
    gen.click();
    await m.rerender(<GenerateSheet currency="USD" room={12} onSave={onSave} onClose={vi.fn()} />);
    expect(onSave).toHaveBeenCalled();
    await m.unmount();
    for (const room of [5, 0]) {
      const r = await mount(
        <GenerateSheet currency="USD" room={room} onSave={onSave} onClose={vi.fn()} />,
      );
      expect(r.text().length).toBeGreaterThan(0);
      await r.unmount();
    }
  });

  it('PaySheet and SetAsideSheet save an amount and date', async () => {
    const onSave = vi.fn(async () => undefined);
    const p = await mount(
      <PaySheet
        title="Pay"
        currency="USD"
        initialAmount={null}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    await clickRe(p, /^nodate:/);
    await clickRe(p, /^date:/);
    await clickRe(p, /^amt:/);
    await p.press(/Mark paid/i);
    expect(onSave).toHaveBeenCalledWith(50000n, '2027-06-01');
    await p.unmount();
    const s = await mount(
      <SetAsideSheet currency="USD" suggested={100n} onSave={onSave} onClose={vi.fn()} />,
    );
    await clickRe(s, /^nodate:/);
    await clickRe(s, /^date:/);
    await s.press(/^Save$/);
    expect(onSave).toHaveBeenCalledWith(100n, '2027-06-01');
    await s.unmount();
  });

  it('PlanSheet: pick a term, shortcuts, cadence, nudge, save and remove', async () => {
    const tick = fakeClock();
    const onSave = vi.fn(async () => undefined);
    const onRemove = vi.fn(async () => undefined);
    const item = {
      id: 'i1',
      name: 'School',
      preset: null,
      terms: [
        {
          id: 't1',
          name: 'Term 1',
          dueDate: '2027-03-01',
          amount: 30000n,
          paidOn: null,
          txnId: null,
        },
        { id: 't2', name: null, dueDate: '2027-08-01', amount: null, paidOn: null, txnId: null },
        {
          id: 't3',
          name: 'Old',
          dueDate: '2026-01-01',
          amount: 100n,
          paidOn: '2026-01-01',
          txnId: null,
        },
      ],
      remindDaysBefore: 3,
      plan: null,
    };
    const m = await mount(
      <PlanSheet
        item={item as never}
        itemLabel="School"
        currency="USD"
        onSave={onSave}
        onRemove={onRemove}
        onClose={vi.fn()}
      />,
    );
    expect(m.text()).toContain('School');
    await m.press('chip:Term 1');
    await clickRe(m, /^chip:/);
    await clickRe(m, /^toggle:/);
    tick();
    await m.press(/^Save$/);
    expect(onSave).toHaveBeenCalled();
    tick();
    await m.press(/Remove/i);
    expect(onRemove).toHaveBeenCalled();
    await m.unmount();

    const withPlan = {
      ...item,
      terms: [item.terms[0]],
      plan: {
        target: 1000n,
        dueDate: '2027-03-01',
        startFrom: '2026-12-01',
        cadence: 'weekly',
        nudge: false,
        termId: 't1',
        setAside: [],
      },
    };
    const w = await mount(
      <PlanSheet
        item={withPlan as never}
        itemLabel="School"
        currency="USD"
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );
    await clickRe(w, /^nodate:/);
    expect(w.text()).toContain('School');
    await w.unmount();
    vi.useRealTimers();
  });

  it('ItemFormParts: name field, quick names, category tiles', async () => {
    const onChange = vi.fn();
    const onPick = vi.fn();
    const m = await mount(
      <>
        <ItemNameField
          value=""
          onChange={onChange}
          placeholder="Name it"
          label="Name"
          disabled={false}
        />
        <QuickNameChips
          selected={'school' as never}
          label={(p) => `q:${p}`}
          onPick={onPick}
          disabled={false}
        />
        <CategoryGrid value={null} label={(c) => `c:${c}`} onPick={onPick} disabled={false} />
      </>,
    );
    await m.type('Name it', 'Fees');
    expect(onChange).toHaveBeenCalledWith('Fees');
    const input = m.el.querySelector('input') as HTMLInputElement;
    input.dispatchEvent(new FocusEvent('focus'));
    input.dispatchEvent(new FocusEvent('blur'));
    await clickRe(m, /^q:/);
    await clickRe(m, /^c:/);
    expect(onPick).toHaveBeenCalled();
    await m.unmount();
  });

  it('KidsReport: full and empty', async () => {
    const m = await mount(
      <KidsReport kids={[{} as never]} txns={[]} currency="USD" today="2026-12-17" />,
    );
    expect(m.text()).toContain('USD1000');
    expect(m.text()).toContain('School');
    await m.unmount();
    const e = await mount(<KidsReport kids={[]} txns={[]} currency="USD" today="2026-12-17" />);
    expect(e.text()).not.toContain('School');
    await e.unmount();
  });
});
