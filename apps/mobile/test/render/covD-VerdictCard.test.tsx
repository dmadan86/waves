// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';

import { VerdictCard, VerdictNudge } from '@/components/personal/VerdictCard';
import { activeStrings, fill, plural } from '@/i18n';

import { mountB } from './covD-F3-util';

const t = activeStrings();
const s = t.verdict;

const base = {
  status: 'onTrack',
  spent: 300000n,
  pool: 1000000n,
  paceLine: 500000n,
  safeToday: 20000n,
  projection: 150000n,
  left: 700000n,
  monthEnd: '2026-06-30',
  groups: [
    { groupId: 'g1', groupName: 'Goa trip', share: 5000n },
    { groupId: 'g2', groupName: '', share: 7000n },
  ],
  entries: 4,
};
const actions = () => ({
  addIncome: vi.fn(),
  addExpense: vi.fn(),
  statement: vi.fn(),
  group: vi.fn(),
});

describe('VerdictCard', () => {
  it('on track: headline, safe today, pace bar, groups, breakdown toggle', async () => {
    const a = actions();
    const toggle = vi.fn();
    const m = await mountB(
      <VerdictCard
        verdict={base as never}
        currency="INR"
        actions={a}
        breakdown={{ open: false, onToggle: toggle }}
      />,
    );
    expect(m.text()).toContain(s.onTrack);
    expect(m.text()).toContain(s.safeToday);
    expect(m.text()).toContain('Goa trip');
    await m.press(s.seeBreakdown);
    expect(toggle).toHaveBeenCalled();
    await m.press(new RegExp('Goa trip'));
    expect(a.group).toHaveBeenCalledWith('g1');
    await m.rerender(
      <VerdictCard
        verdict={base as never}
        currency="INR"
        actions={a}
        breakdown={{ open: true, onToggle: toggle }}
        hideSafeToday
      />,
    );
    expect(m.text()).toContain(s.hideBreakdown);
    await m.unmount();
  });

  it('heading and over read their own headlines', async () => {
    const a = actions();
    const m = await mountB(
      <VerdictCard
        verdict={{ ...base, status: 'heading', projection: -50000n } as never}
        currency="INR"
        actions={a}
      />,
    );
    expect(m.text()).toContain(s.heading.split('{')[0]!.trim());
    await m.rerender(
      <VerdictCard
        verdict={{ ...base, status: 'over', left: -20000n, projection: null } as never}
        currency="INR"
        actions={a}
      />,
    );
    expect(m.text()).toContain(fill(s.over, { amount: '₹200' }).slice(0, 5));
    await m.unmount();
  });

  it('no income offers to add income and shows the usual pace', async () => {
    const a = actions();
    const m = await mountB(
      <VerdictCard
        verdict={{ ...base, status: 'noIncome', safeToday: null } as never}
        currency="INR"
        actions={a}
      />,
    );
    expect(m.text()).toContain(s.noIncome);
    await m.press(s.addIncome);
    expect(a.addIncome).toHaveBeenCalled();
    await m.unmount();
  });

  it('low data: so far, statement line, upload and add buttons, based-on count', async () => {
    const a = actions();
    const m = await mountB(
      <VerdictCard
        verdict={
          {
            ...base,
            status: 'low',
            pool: null,
            paceLine: null,
            projection: null,
            groups: [],
          } as never
        }
        currency="INR"
        actions={a}
      />,
    );
    expect(m.text()).toContain(s.statementLine);
    expect(m.text()).toContain(plural('en', 4, s.basedOn));
    await m.press(s.uploadShort);
    await m.press(s.addExpenseShort);
    expect(a.statement).toHaveBeenCalled();
    expect(a.addExpense).toHaveBeenCalled();
    await m.unmount();
  });
});

describe('VerdictNudge', () => {
  it('dismisses', async () => {
    const d = vi.fn();
    const m = await mountB(<VerdictNudge text="Spending is up" onDismiss={d} />);
    await m.press(`${s.notNow}, Spending is up`);
    expect(d).toHaveBeenCalled();
    await m.unmount();
  });
});
