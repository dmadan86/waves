import { describe, expect, it } from 'vitest';

import {
  DatesCheck,
  EMPTY_EXTRAS,
  budgetMinor,
  checkTripDates,
  clonePeople,
  createPatch,
  firstGrapheme,
  minorToTyped,
  normaliseGroupDescription,
  normaliseGroupTag,
} from '../src/lib/groupSetup';

describe('group setup', () => {
  it('trims and caps the description and tag', () => {
    expect(normaliseGroupDescription('   ')).toBeNull();
    expect(normaliseGroupDescription('x'.repeat(400))?.length).toBe(280);
    expect(normaliseGroupTag('  Goa   2027  ')).toBe('Goa 2027');
    expect(normaliseGroupTag('y'.repeat(40))?.length).toBe(24);
  });

  it('keeps a whole emoji together', () => {
    expect(firstGrapheme('👨‍👩‍👧 family')).toBe('👨‍👩‍👧');
    expect(firstGrapheme('   ')).toBeNull();
  });

  it('accepts only a complete, ordered pair of dates', () => {
    expect(checkTripDates('', '')).toBe(DatesCheck.Empty);
    expect(checkTripDates('2027-01-02', '')).toBe(DatesCheck.Incomplete);
    expect(checkTripDates('2027-01-05', '2027-01-02')).toBe(DatesCheck.Order);
    expect(checkTripDates('2027-01-02', '2027-01-02')).toBe(DatesCheck.Ok);
  });

  it('reads a budget in exact minor units', () => {
    expect(budgetMinor('', 'INR')).toBeNull();
    expect(budgetMinor('0', 'INR')).toBeNull();
    expect(budgetMinor('12,500.50', 'INR')).toBe(1250050n);
    expect(budgetMinor('9007199254740993', 'JPY')).toBe(9007199254740993n);
    expect(minorToTyped(1250050n, 'INR')).toBe('12500.5');
    expect(minorToTyped(9007199254740993n, 'JPY')).toBe('9007199254740993');
  });

  it('writes only what was filled in', () => {
    expect(createPatch('trip', EMPTY_EXTRAS, 'Asia/Kolkata')).toEqual({});
    const patch = createPatch(
      'trip',
      {
        ...EMPTY_EXTRAS,
        description: ' Goa ',
        startDate: '2027-01-02',
        endDate: '2027-01-09',
        color: 'sky',
      },
      'Asia/Kolkata',
    );
    expect(patch).toEqual({
      description: 'Goa',
      cover_color: 'sky',
      start_date: '2027-01-02',
      end_date: '2027-01-09',
      time_zone: 'Asia/Kolkata',
    });
  });

  it('only pools household types and only dates trips and events', () => {
    expect(createPatch('trip', { ...EMPTY_EXTRAS, mode: 'pool' }, 'UTC')).toEqual({});
    expect(createPatch('couple', { ...EMPTY_EXTRAS, mode: 'pool' }, 'UTC')).toEqual({
      ledger_mode: 'pool',
    });
    expect(
      createPatch(
        'home',
        { ...EMPTY_EXTRAS, startDate: '2027-01-01', endDate: '2027-01-02' },
        'UTC',
      ),
    ).toEqual({});
  });

  it('clones the people still here, not me', () => {
    expect(
      clonePeople(
        [
          { profile_id: 'me', ghost_name: null, left_at: null, profile: { display_name: 'Me' } },
          { profile_id: 'a', ghost_name: null, left_at: null, profile: { display_name: 'Asha' } },
          { profile_id: null, ghost_name: 'Ravi', left_at: null },
          { profile_id: null, ghost_name: 'Gone', left_at: '2026-01-01' },
        ],
        'me',
      ),
    ).toEqual(['Asha', 'Ravi']);
  });
});
