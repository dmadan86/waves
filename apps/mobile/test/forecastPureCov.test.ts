import { describe, expect, it } from 'vitest';
import {
  firstOfNextMonth,
  formFromStream,
  formValid,
  streamFromForm,
} from '../src/lib/forecast/incomeForm';
import { bandGeometry, thin } from '../src/lib/forecast/chartPath';
import { daysBetween, monthsUntil } from '../src/lib/forecast/goalChips';

describe('forecast pure calculations', () => {
  it('handles year rollover and validates each form shape', () => {
    expect(firstOfNextMonth('2026-12-31')).toBe('2027-01-01');
    const daily = {
      id: 'd',
      shape: 'daily' as const,
      name: ' Work ',
      amount: 100n,
      nextDate: null,
      everyMonths: 1,
      workDays: [4, 1],
      endDate: null,
    };
    expect(formValid(daily)).toBe(true);
    expect(streamFromForm(daily, 'INR')).toMatchObject({
      name: 'Work',
      workDays: [1, 4],
      amount: 100n,
    });
    expect(formValid({ ...daily, workDays: [] })).toBe(false);
    const irregular = streamFromForm({ ...daily, shape: 'irregular', workDays: [] }, 'INR');
    expect(irregular).toMatchObject({ amount: null, expected: 100n, low: 60n });
    expect(formFromStream(irregular).amount).toBe(100n);
  });
  it('thins points while preserving endpoints and returns geometry for a band', () => {
    expect(thin([0, 1, 2, 3, 4], 3)).toEqual([0, 2, 4]);
    expect(thin([1, 2], 4)).toEqual([1, 2]);
    const geometry = bandGeometry(
      [
        { date: '2026-01-01', low: -2, expected: 2 },
        { date: '2026-01-02', low: 0, expected: 4 },
      ],
      100,
      40,
      '2026-01-02',
    );
    expect(geometry).toMatchObject({ zeroY: expect.any(Number), lowest: { x: 94 } });
    expect(bandGeometry([], 100, 40, null)).toBeNull();
  });
  it('computes dates across month and year boundaries', () => {
    expect(daysBetween('2026-12-31', '2027-01-02')).toBe(2);
    expect(monthsUntil('2026-12-01', '2027-02-01')).toBe(2);
  });
});
