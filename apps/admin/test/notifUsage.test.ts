import { describe, expect, it } from 'vitest';

import {
  barPct,
  deviceLabel,
  devicesLine,
  modelLabel,
  notifTrendPoints,
} from '../src/lib/notifUsage';

describe('modelLabel', () => {
  it('keeps the model and drops an owner name', () => {
    expect(modelLabel("Raj's iPhone")).toBe('iPhone');
    expect(modelLabel('Raj’s Pixel 7')).toBe('Pixel 7');
    expect(modelLabel('iPhone de Juan')).toBe('iPhone');
    expect(modelLabel('Galaxy S23 Ultra (5G)')).toBe('Galaxy S23 Ultra (5G)');
    expect(modelLabel('SM-S918B')).toBe('SM-S918B');
  });

  it('is "unknown" for nothing left', () => {
    expect(modelLabel(null)).toBe('unknown');
    expect(modelLabel('')).toBe('unknown');
    expect(modelLabel("Raj's")).toBe('unknown');
  });

  it('is capped at 40 characters', () => {
    expect(modelLabel('x'.repeat(90))).toHaveLength(40);
  });
});

describe('deviceLabel', () => {
  it('keeps the platform word and cuts the model', () => {
    expect(deviceLabel("ios · Raj's iPhone")).toBe('ios · iPhone');
    expect(deviceLabel('android · Pixel 7')).toBe('android · Pixel 7');
    expect(deviceLabel("Raj's iPhone")).toBe('iPhone');
  });
});

describe('notifTrendPoints', () => {
  it('turns bigint strings into numbers and trims the day', () => {
    expect(
      notifTrendPoints([
        {
          day: '2026-12-01T00:00:00.000Z',
          created: '9',
          delivered: '4',
          failed_with_token: '1',
          no_token: '3',
        },
      ]),
    ).toEqual([{ day: '2026-12-01', delivered: 4, failed: 1, noToken: 3 }]);
  });
});

describe('devicesLine', () => {
  it('names platform and model, never a person', () => {
    expect(
      devicesLine([
        { platform: 'android', model: 'Pixel 7', last_seen_at: '' },
        { platform: 'ios', model: "Raj's iPhone", last_seen_at: '' },
      ]),
    ).toBe('on, 2 devices (Android Pixel 7, iOS iPhone)');
    expect(devicesLine([{ platform: 'ios', model: 'iPhone', last_seen_at: '' }])).toBe(
      'on, 1 device (iOS iPhone)',
    );
    expect(devicesLine([])).toBe('off (no device with a live token)');
  });
});

describe('barPct', () => {
  it('is a whole percent, 0 with nothing to divide by', () => {
    expect(barPct(1, 3)).toBe(33);
    expect(barPct('5', '0')).toBe(0);
  });
});
