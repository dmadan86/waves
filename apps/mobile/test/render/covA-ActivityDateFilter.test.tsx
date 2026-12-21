// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ActivityDateFilter } from '@/components/ActivityDateFilter';
import { cleanup, find, mount, press } from './covA-dom';

// The calendar is its own component; here it is two doors that pick a range.
vi.mock('@/components/RangeCalendar', () => ({
  RangeCalendar: (p: { onSelect: (s: Date, e: Date | null) => void }) => (
    <>
      <button onClick={() => p.onSelect(new Date(2026, 11, 20, 12), new Date(2026, 11, 10, 12))}>
        pick-reversed
      </button>
      <button onClick={() => p.onSelect(new Date(2026, 11, 5, 12), null)}>pick-one</button>
    </>
  ),
}));

afterEach(cleanup);

const earliest = new Date(2020, 0, 1);
const latest = new Date(2030, 0, 1);

function props() {
  return {
    earliest,
    latest,
    locale: 'en-IN',
    onApply: vi.fn(),
    onClear: vi.fn(),
    onClose: vi.fn(),
  };
}

describe('ActivityDateFilter', () => {
  it('starts empty: no clear door and apply is disabled', async () => {
    const p = props();
    const m = await mount(<ActivityDateFilter {...p} initial={null} />);
    expect(m.text()).toContain('Filter by date');
    expect(m.text()).toContain('From · Not set');
    expect(find('Clear')).toBeNull();
    await press('Show results');
    expect(p.onApply).not.toHaveBeenCalled();
  });

  it('applies a preset immediately and closes', async () => {
    const p = props();
    await mount(<ActivityDateFilter {...p} initial={null} />);
    await press('Last 7 days');
    expect(p.onApply).toHaveBeenCalledTimes(1);
    const r = p.onApply.mock.calls[0]![0] as { start: Date; end: Date };
    expect(Math.round((r.end.getTime() - r.start.getTime()) / 86_400_000)).toBe(6);
    expect(p.onClose).toHaveBeenCalled();
  });

  it('orders a reversed calendar range before applying', async () => {
    const p = props();
    await mount(<ActivityDateFilter {...p} initial={null} />);
    await press('pick-reversed');
    await press('Show results');
    const r = p.onApply.mock.calls[0]![0] as { start: Date; end: Date };
    expect(r.start.getDate()).toBe(10);
    expect(r.end.getDate()).toBe(20);
  });

  it('a single day applies as a one-day range', async () => {
    const p = props();
    await mount(<ActivityDateFilter {...p} initial={null} />);
    await press('pick-one');
    await press('Show results');
    const r = p.onApply.mock.calls[0]![0] as { start: Date; end: Date };
    expect(r.start.getTime()).toBe(r.end.getTime());
  });

  it('marks the active preset, and clear wipes an initial range', async () => {
    const p = props();
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    const m = await mount(<ActivityDateFilter {...p} initial={{ start: today, end: today }} />);
    expect(m.text()).not.toContain('Not set');
    const bg = (l: string) =>
      (find(l)!.closest('[role="button"]') as HTMLElement).style.backgroundColor;
    expect(bg('Today')).not.toBe(bg('Last 30 days'));
    await press('Clear');
    expect(p.onClear).toHaveBeenCalled();
    expect(p.onClose).toHaveBeenCalled();
  });

  it('clamps presets into the allowed window', async () => {
    const p = props();
    const lo = new Date(2021, 5, 1);
    await mount(<ActivityDateFilter {...p} earliest={lo} latest={lo} initial={null} />);
    await press('This month');
    const r = p.onApply.mock.calls[0]![0] as { start: Date; end: Date };
    expect(r.start.getFullYear()).toBe(2021);
    expect(r.end.getFullYear()).toBe(2021);
  });
});
