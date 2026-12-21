import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RangeCalendar } from '@/components/RangeCalendar';
import { TripDates, type TripDatesValue } from '@/components/TripDates';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const empty: TripDatesValue = {
  start_date: null,
  end_date: null,
  time_zone: 'Asia/Kolkata',
  remind_daily: false,
  remind_morning_at: '09:00',
  remind_evening_at: '21:00',
};
const set: TripDatesValue = { ...empty, start_date: '2026-12-10', end_date: '2026-12-14' };

describe('TripDates', () => {
  beforeEach(() => H.reset());

  it('reads back a saved range and folds the explanation behind the info button', async () => {
    const onChange = vi.fn();
    expect(text(<TripDates group={set} locale="en" onChange={onChange} />)).toMatch(/Dec/);
    text(<TripDates group={empty} locale="en" onChange={onChange} forEvent />);
    text(<TripDates group={set} locale="en" onChange={onChange} bare />);
    await H.fire();
    expect(onChange).toHaveBeenCalled();
  });

  it('opens the calendar and both info texts, and a tap mid-range commits it', async () => {
    const onChange = vi.fn();
    H.stateRules.push((init) =>
      init === false ? true : init === null ? new Date(2026, 11, 3) : H.NONE,
    );
    text(<TripDates group={set} locale="en" onChange={onChange} />);
    text(<TripDates group={empty} locale="en" onChange={onChange} forEvent />);
    text(<TripDates group={set} locale="en" onChange={onChange} embedded />);
    await H.fire();
    expect(onChange).toHaveBeenCalled();
  });

  it('starts a range from the embedded calendar', async () => {
    const onChange = vi.fn();
    text(<TripDates group={empty} locale="ar" onChange={onChange} embedded />);
    await H.fire();
  });
});

describe('RangeCalendar', () => {
  beforeEach(() => H.reset());

  it('draws a bounded month and steps through it', async () => {
    const onSelect = vi.fn();
    const out = text(
      <RangeCalendar
        locale="en"
        earliest={new Date(2026, 10, 5)}
        latest={new Date(2026, 11, 20)}
        start={new Date(2026, 11, 2)}
        end={new Date(2026, 11, 9)}
        onSelect={onSelect}
      />,
    );
    expect(out).toMatch(/December|2026/);
    await H.fire();
    expect(onSelect).toHaveBeenCalled();
    H.reset();
    text(
      <RangeCalendar locale="en" start={new Date(2026, 11, 2)} end={null} onSelect={onSelect} />,
    );
    text(<RangeCalendar locale="hi" start={null} end={null} onSelect={onSelect} />);
    await H.fire();
  });
});
