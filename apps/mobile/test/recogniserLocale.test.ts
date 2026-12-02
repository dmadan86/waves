import { describe, expect, it } from 'vitest';

import { recogniserLocale } from '@/lib/dictation';
import { relayStreamUrl, multiLanguages } from '@/lib/voiceStreamPure';
import { Language } from '@/i18n';

describe('recogniserLocale', () => {
  const support = {
    locales: ['en-US', 'ta-IN', 'hi-IN', 'ar-SA'],
    installed: ['en-US', 'hi-IN'],
  };
  it('listens in the app language when the phone supports it online', () => {
    expect(recogniserLocale(Language.Ta, 'ta-IN', support, true)).toBe('ta-IN');
    expect(recogniserLocale(Language.Ar, 'ar-AE', support, true)).toBe('ar-SA');
  });
  it('offline needs an installed pack, else falls back to English', () => {
    expect(recogniserLocale(Language.Hi, 'hi-IN', support, false)).toBe('hi-IN');
    expect(recogniserLocale(Language.Ta, 'ta-IN', support, false)).toBe('en-IN');
  });
  it('keeps English when unsure, and for English', () => {
    expect(recogniserLocale(Language.Ta, 'ta-IN', null, true)).toBe('en-IN');
    expect(recogniserLocale(Language.En, 'en-GB', support, true)).toBe('en-GB');
  });
});

describe('languages I speak', () => {
  const base = 'https://proj.supabase.co/functions/v1';
  it('adds langs only for two or more known languages', () => {
    expect(relayStreamUrl(base, { locale: 'en', languages: ['hi', 'en'] })).toBe(
      'wss://proj.supabase.co/functions/v1/voice-stream?locale=en&langs=en%2Chi',
    );
    for (const languages of [undefined, [], ['ta'], ['xx', 'yy']]) {
      expect(relayStreamUrl(base, { locale: 'en', languages })).not.toContain('langs');
    }
    expect(multiLanguages(['ar', 'ta'])).toEqual(['ta', 'ar']);
  });
});
