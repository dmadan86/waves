import { describe, expect, it } from 'vitest';

import { segmentFit } from '@/components/standard/segmentFit';

const long = ['Overview', 'Attendance', 'Expenses', 'Details'];

describe('segmentFit at 360dp', () => {
  it('keeps icons when four short labels fit', () => {
    expect(
      segmentFit({
        trackWidth: 328,
        labels: ['Expenses', 'Balances', 'Map', 'Time'],
        hasIcons: true,
      }).showIcons,
    ).toBe(true);
  });
  it('drops icons first, then shrinks, then wraps: never clips', () => {
    const a = segmentFit({ trackWidth: 328, labels: long, hasIcons: true });
    expect(a.showIcons).toBe(false);
    const b = segmentFit({ trackWidth: 328, labels: long, hasIcons: true, fontScale: 1.3 });
    expect(b).toEqual({ showIcons: false, textScale: 0.85, lines: 1 });
    const c = segmentFit({
      trackWidth: 328,
      labels: ['Overview', 'Attendance record', 'Expenses', 'Details'],
      hasIcons: true,
      fontScale: 1.6,
    });
    expect(c.lines).toBe(2);
  });
});
