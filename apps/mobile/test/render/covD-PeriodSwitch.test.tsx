// @vitest-environment happy-dom
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PeriodSwitch } from '@/components/personal/PeriodSwitch';
import { activeStrings, fill } from '@/i18n';
import { periodOf, type Period } from '@/lib/period';

import { mountB } from './covD-F3-util';

const t = activeStrings();
const p = t.period;
const TODAY = '2026-06-15';

function Host({ start, spy }: { start: Period; spy: (x: Period) => void }) {
  const [period, setPeriod] = useState(start);
  return (
    <PeriodSwitch
      period={period}
      today={TODAY}
      weekStart={1}
      onChange={(x) => {
        spy(x);
        setPeriod(x);
      }}
    />
  );
}

describe('PeriodSwitch', () => {
  it('steps back and forward, never past today', async () => {
    const spy = vi.fn();
    const m = await mountB(<Host start={periodOf('month', TODAY, 1)} spy={spy} />);
    const next = fill(p.next, { unit: p.unitMonth });
    const prev = fill(p.prev, { unit: p.unitMonth });
    await m.press(next); // disabled at the current month
    expect(spy).not.toHaveBeenCalled();
    await m.press(prev);
    expect(spy).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'month', from: '2026-05-01' }),
    );
    await m.press(next);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-06-01' }));
    await m.unmount();
  });

  it('switches kind and picks a month, a year and a day', async () => {
    const spy = vi.fn();
    const m = await mountB(<Host start={periodOf('month', '2026-03-01', 1)} spy={spy} />);
    // Month grid
    await m.press(new RegExp(`^Mar`), 0);
    expect(m.text()).toContain(p.pickMonth);
    await m.press('2025');
    await m.press('Nov');
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2025-11-01' }));
    await m.press('2026');
    await m.press(p.thisMonth);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2026-06-01' }));
    await m.press(p.done);
    // Year kind
    await m.press(p.year);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'year' }));
    await m.press(/2026/, 0);
    await m.press('2020');
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ from: '2020-01-01' }));
    await m.press(p.thisYear);
    await m.press(p.done);
    // Week then day
    await m.press(p.week);
    await m.press(p.day);
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ kind: 'day' }));
    expect(m.text()).toContain(p.today);
    await m.unmount();
  });

  it('a past day opens the calendar picker', async () => {
    const spy = vi.fn();
    const m = await mountB(<Host start={periodOf('day', '2026-06-10', 1)} spy={spy} />);
    await m.press(fill(p.next, { unit: p.unitDay }));
    expect(spy).toHaveBeenCalled();
    await m.unmount();
  });
});
