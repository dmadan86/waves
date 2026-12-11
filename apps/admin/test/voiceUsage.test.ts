import { describe, expect, it } from 'vitest';

import {
  engineClasses,
  msLabel,
  pctLabel,
  rate,
  trendPoints,
  wordLabel,
} from '../src/lib/voiceUsage';

describe('rate', () => {
  it('is a one-decimal percent, null with nothing to divide by', () => {
    expect(rate(1, 3)).toBe(33.3);
    expect(rate('5', '20')).toBe(25);
    expect(rate(4, 0)).toBeNull();
    expect(pctLabel(rate(4, 0))).toBe('—');
    expect(pctLabel(rate(1, 8))).toBe('12.5%');
  });
});

describe('msLabel', () => {
  it('reads milliseconds under a second and seconds above', () => {
    expect(msLabel(640)).toBe('640 ms');
    expect(msLabel('1240')).toBe('1.2 s');
    expect(msLabel(null)).toBe('—');
  });
});

describe('engineClasses', () => {
  it('rolls engines into on the phone, network and other, always all three', () => {
    const out = engineClasses([
      { engine_class: 'on_device', clips: '6', errors: '1' },
      { engine_class: 'network', clips: 2, errors: 0 },
      { engine_class: 'network', clips: 1, errors: 1 },
      { engine_class: 'something_new', clips: 1, errors: 1 },
    ]);
    expect(out.map((r) => [r.cls, r.clips, r.errors, r.share])).toEqual([
      ['on_device', 6, 1, 60],
      ['network', 3, 1, 30],
      ['other', 1, 1, 10],
    ]);
  });

  it('is zeros with no rows', () => {
    expect(engineClasses([]).every((r) => r.clips === 0 && r.share === 0)).toBe(true);
  });
});

describe('trendPoints', () => {
  it('turns bigint strings into numbers and keeps the date only', () => {
    expect(
      trendPoints([
        { day: '2026-12-10T00:00:00.000Z', clips: '3', people: '2', voice_expenses: '1' },
      ]),
    ).toEqual([{ day: '2026-12-10', clips: 3, people: 2, expenses: 1 }]);
  });
});

describe('wordLabel', () => {
  it('spaces out a telemetry word', () => {
    expect(wordLabel('google_app')).toBe('google app');
    expect(wordLabel(null)).toBe('unknown');
  });
});
