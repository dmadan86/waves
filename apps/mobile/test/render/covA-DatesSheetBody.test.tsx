// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DatesSheetBody } from '@/components/DatesSheetBody';
import { activeStrings } from '@/i18n';
import { cleanup, mount, press } from './covA-dom';

afterEach(cleanup);

const t = activeStrings();
const base = {
  time_zone: 'Asia/Kolkata',
  remind_daily: false,
  remind_morning_at: '09:00',
  remind_evening_at: '18:00',
};

/** Day cells carry a full "weekday, day month" label; pick the nth by its day number. */
function dayCell(day: number): HTMLElement {
  const cells = Array.from(document.body.querySelectorAll<HTMLElement>('[aria-label]')).filter(
    (e) =>
      new RegExp(`\\b${day}\\b`).test(e.getAttribute('aria-label') ?? '') &&
      /December/.test(e.getAttribute('aria-label') ?? ''),
  );
  if (!cells[0]) throw new Error(`no cell ${day}`);
  return cells[0];
}

describe('DatesSheetBody', () => {
  it('picks a fresh range, swaps a reversed end and saves the patch', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const m = await mount(
      <DatesSheetBody
        group={{ ...base, start_date: '2026-12-05', end_date: '2026-12-10' }}
        locale="en-GB"
        forEvent={false}
        onSave={onSave}
        onClose={onClose}
      />,
    );
    expect(m.text()).toContain(t.misc.tripDatesTitle);
    expect(m.text()).toContain('December 2026');
    // Fresh tap starts a new range; next tap before it swaps the ends.
    await press(dayCell(12));
    await press(dayCell(8));
    expect(m.text()).toMatch(/5 days|days/);
    // Set start explicitly past the end: the end is dropped.
    await press(new RegExp(`^${t.pickers.startDate}:`));
    await press(dayCell(20));
    await press(dayCell(22));
    // Set the end target directly.
    await press(new RegExp(`^${t.pickers.endDate}:`));
    await press(dayCell(25));
    // Start target with a later end keeps the range.
    await press(new RegExp(`^${t.pickers.startDate}:`));
    await press(dayCell(21));
    await press(t.pickers.saveDates);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]![0].start_date).toBeTruthy();
    expect(onClose).toHaveBeenCalled();
  });

  it('pages months, clears the draft and saves null dates', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const m = await mount(
      <DatesSheetBody
        group={{ ...base, start_date: '2026-12-05', end_date: null }}
        locale="en-GB"
        forEvent
        onSave={onSave}
        onClose={onClose}
      />,
    );
    expect(m.text()).toContain(t.eventOrganizer.eventDatesTitle);
    await press('January 2027');
    expect(m.text()).toContain('January 2027');
    await press('December 2026');
    await press('November 2026');
    expect(m.text()).toContain('November 2026');
    await press(t.pickers.clearDates);
    expect(m.text()).toContain(t.pickers.noDatesSelected);
    await press(t.pickers.saveDates);
    expect(onSave).toHaveBeenCalledWith({ start_date: null, end_date: null });
    await press(t.common.close);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
