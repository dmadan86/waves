import { describe, expect, it } from 'vitest';

import {
  breakdownEmpty,
  byVersionDesc,
  platformLabel,
  sourceTrendPoints,
  WIDGET_KIND_LABEL,
} from '../src/lib/sourceUsage';

describe('sourceTrendPoints', () => {
  it('puts entries in the area, senders and signal people in the lines, as numbers', () => {
    expect(
      sourceTrendPoints([
        {
          day: '2026-12-10T00:00:00.000Z',
          signal_people: '2',
          senders: '1',
          entries: '4',
        },
      ]),
    ).toEqual([{ day: '2026-12-10', clips: 4, people: 1, expenses: 2 }]);
  });
});

describe('platformLabel', () => {
  it('names the watch by the phone it pairs with', () => {
    expect(platformLabel('watch', 'ios')).toBe('Apple Watch (iPhone)');
    expect(platformLabel('watch', 'android')).toBe('Wear OS (Android)');
    expect(platformLabel('widget', 'ios')).toBe('iPhone');
    expect(platformLabel('widget', 'unknown')).toBe('Unknown');
  });
});

describe('WIDGET_KIND_LABEL', () => {
  it('has a label for every kind the phone sends', () => {
    for (const kind of ['speak', 'scan', 'gallery', 'capture', 'other']) {
      expect(WIDGET_KIND_LABEL[kind]).toBeTruthy();
    }
  });
});

describe('breakdownEmpty', () => {
  it('is true for no rows or rows of zeros only', () => {
    expect(breakdownEmpty([])).toBe(true);
    const zero = { value: 'ios', signal_people: '0', signal_events: '0', senders: 0, entries: 0 };
    expect(breakdownEmpty([zero])).toBe(true);
    expect(breakdownEmpty([{ ...zero, entries: '1' }])).toBe(false);
  });
});

describe('byVersionDesc', () => {
  it('sorts versions newest first by number, unknown last', () => {
    const rows = ['1.9.0', 'unknown', '1.10.2', '1.10', '2.0.0'].map((value) => ({ value }));
    expect(byVersionDesc(rows).map((r) => r.value)).toEqual([
      '2.0.0',
      '1.10.2',
      '1.10',
      '1.9.0',
      'unknown',
    ]);
  });
});
