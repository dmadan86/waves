import { describe, expect, it } from 'vitest';
import { clipProps, langWord, word } from '../src/lib/voiceTelemetryPure';

describe('voice telemetry normalization', () => {
  it('normalizes words and language tags while rejecting invalid values', () => {
    expect(word(' cloud ')).toBe('cloud');
    expect(word(null)).toBe('');
    expect(langWord('en-IN')).toBe('en-in');
    expect(langWord('')).toBe('');
  });
  it('keeps clip event properties bounded to the defined facts', () => {
    const result = clipProps({
      engine: 'phone',
      platform: 'android',
      lang: 'en-IN',
      firstWordMs: 1250,
    });
    expect(result).toMatchObject({ engine: 'phone', lang: 'en-in', ms: '1250' });
    expect(Object.keys(result).sort()).toEqual(['engine', 'lang', 'ms', 'service']);
  });
});
