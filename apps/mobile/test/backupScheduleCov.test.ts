import { describe, expect, it } from 'vitest';
import { BackupFrequency, isDue, nextDueAt, parseFrequency } from '../src/lib/backup/schedule';

describe('automatic backup schedule', () => {
  it('defaults unknown settings to off and handles daily and weekly periods', () => {
    const day = Date.UTC(2026, 0, 1);
    expect(parseFrequency(null)).toBe(BackupFrequency.Off);
    expect(parseFrequency('weekly')).toBe(BackupFrequency.Weekly);
    expect(nextDueAt(null, BackupFrequency.Daily)).toBe(0);
    expect(nextDueAt(day, BackupFrequency.Daily)).toBe(day + 86_400_000);
    expect(nextDueAt(day, BackupFrequency.Weekly)).toBe(day + 7 * 86_400_000);
    expect(isDue(day, BackupFrequency.Daily, day + 86_400_000)).toBe(true);
    expect(isDue(day, BackupFrequency.Off, day + 99_000_000)).toBe(false);
  });
  it('clamps monthly dates to the end of February', () => {
    const jan31 = Date.UTC(2026, 0, 31, 12);
    expect(new Date(nextDueAt(jan31, BackupFrequency.Monthly)!).toISOString()).toBe(
      '2026-02-28T12:00:00.000Z',
    );
  });
});
