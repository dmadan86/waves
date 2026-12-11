/**
 * Dictation, minus the microphone.
 *
 * The three things that can be wrong without anybody noticing on the device
 * they happen to be holding: recognising the wrong language, eating what was
 * already typed, and turning a platform error code into a blank screen.
 */

import { describe, expect, it, vi } from 'vitest';

import {
  dictationError,
  englishSpeechLocale,
  fallbackLocale,
  languageRetry,
  isPermissionError,
  mergeTranscript,
  speechLocale,
} from '@/lib/dictation';
import { Language, STRINGS_BY_LANGUAGE } from '@/i18n';

// The Language enum lives in the i18n module, which imports expo-localization
// (and through it react-native) at load. This test only needs the enum, so the
// native dependency is stubbed out — the same shim language.test.ts uses.
vi.mock('expo-localization', () => ({ getLocales: () => [] }));

describe('speechLocale', () => {
  it('keeps the phone’s own region when it agrees with the app language', () => {
    // Somebody in London is recognised as British English, not corrected to
    // Indian English because the app happens to be India-first.
    expect(speechLocale(Language.En, 'en-GB')).toBe('en-GB');
    expect(speechLocale(Language.Ta, 'ta-LK')).toBe('ta-LK');
  });

  it('falls back to a served default when the tag carries no region', () => {
    // Bare "ta" is a lottery on Android — some recognisers take it, some
    // return language-not-supported. Arabic cannot use the India fallback,
    // because `ar-IN` is not a recognizer-served locale.
    expect(speechLocale(Language.Ta, 'ta')).toBe('ta-IN');
    expect(speechLocale(Language.Hi, 'hi')).toBe('hi-IN');
    expect(speechLocale(Language.Ar, 'ar')).toBe('ar-SA');
  });

  it('follows the app language, not the phone, when they disagree', () => {
    // The app is showing Tamil, so Tamil is what the user is about to speak.
    expect(speechLocale(Language.Ta, 'en-US')).toBe('ta-IN');
    expect(speechLocale(Language.Ar, 'en-US')).toBe('ar-SA');
  });

  it('keeps an Arabic phone region when the app is Arabic', () => {
    expect(speechLocale(Language.Ar, 'ar-AE')).toBe('ar-AE');
  });

  it('survives the shapes a locale tag actually arrives in', () => {
    expect(speechLocale(Language.En, 'en_IN')).toBe('en-IN');
    expect(speechLocale(Language.En, 'en-in')).toBe('en-IN');
    expect(speechLocale(Language.En, '')).toBe('en-US');
  });
});

describe('englishSpeechLocale', () => {
  it('keeps the device region regardless of the UI language', () => {
    // The capture flow always recognises English, so an Arabic-UI phone in the
    // UAE should hear en-AE — not be forced to Indian English the way the
    // language-matching speechLocale would.
    expect(englishSpeechLocale('ar-AE')).toBe('en-AE');
    expect(englishSpeechLocale('ta-LK')).toBe('en-LK');
    expect(englishSpeechLocale('en-GB')).toBe('en-GB');
  });

  it('falls back to India only when there is no region', () => {
    expect(englishSpeechLocale('ar')).toBe('en-US');
    expect(englishSpeechLocale('en')).toBe('en-US');
    expect(englishSpeechLocale('')).toBe('en-US');
  });

  it('survives the shapes a locale tag actually arrives in', () => {
    expect(englishSpeechLocale('ar_AE')).toBe('en-AE');
    expect(englishSpeechLocale('en-in')).toBe('en-IN');
    // A script subtag is skipped; the real region still wins.
    expect(englishSpeechLocale('zh-Hans-CN')).toBe('en-CN');
  });
});

describe('mergeTranscript', () => {
  it('adds to what was already typed', () => {
    expect(mergeTranscript('Dinner', 'at the beach shack')).toBe('Dinner at the beach shack');
  });

  it('does not double the space at the join', () => {
    expect(mergeTranscript('Dinner ', 'at the shack')).toBe('Dinner at the shack');
    expect(mergeTranscript('Dinner', '  at the shack ')).toBe('Dinner at the shack');
  });

  it('is the transcript alone when the field was empty', () => {
    expect(mergeTranscript('', 'Auto to the airport')).toBe('Auto to the airport');
  });

  it('leaves the field alone when nothing was heard', () => {
    expect(mergeTranscript('Dinner', '')).toBe('Dinner');
    expect(mergeTranscript('Dinner', '   ')).toBe('Dinner');
  });

  it('is stable across interim results, which arrive in full each time', () => {
    // This is the property that matters: interim results are re-issued whole,
    // so merging must be recomputed from the same starting text rather than
    // appended, or the note reads "Dinner dinner at dinner at the".
    const before = 'Dinner';
    const interim = ['at', 'at the', 'at the beach shack'];
    const rendered = interim.map((text) => mergeTranscript(before, text));
    expect(rendered.at(-1)).toBe('Dinner at the beach shack');
    expect(new Set(rendered).size).toBe(interim.length);
  });
});

describe('dictationError', () => {
  // The messages are now in the catalogue and threaded in from the caller, so
  // this passes the English table the same way the mic screen passes the
  // reader's own language.
  const messages = STRINGS_BY_LANGUAGE.en.misc.dictationErrors;

  it('says what to do about a refused microphone', () => {
    expect(dictationError('not-allowed', messages)).toMatch(/Settings/);
    expect(dictationError('service-not-allowed', messages)).toMatch(/Settings/);
  });

  it('stays quiet when the user stopped it themselves', () => {
    // Stopping emits `aborted`. Telling somebody their own tap was an error is
    // how an app teaches people to ignore its messages.
    expect(dictationError('aborted', messages)).toBe('');
  });

  it('still says something useful for a code it has never seen', () => {
    expect(dictationError('some-future-code', messages)).not.toBe('');
  });

  it('never leaves somebody without a way forward', () => {
    const codes = ['no-speech', 'audio-capture', 'network', 'language-not-supported', 'client'];
    for (const code of codes) {
      expect(dictationError(code, messages)).toMatch(/try again|Type the note|speak again/i);
    }
  });
});

describe('isPermissionError', () => {
  it('is true only for the refusals Settings can cure', () => {
    expect(isPermissionError('not-allowed')).toBe(true);
    expect(isPermissionError('service-not-allowed')).toBe(true);
    for (const code of ['network', 'no-speech', 'audio-capture', 'aborted', 'whatever']) {
      expect(isPermissionError(code)).toBe(false);
    }
  });
});

describe('fallbackLocale', () => {
  it('keeps a tag the recogniser supports, whatever its case', () => {
    expect(fallbackLocale('en_GB', ['en-US', 'en-GB'])).toBe('en-GB');
  });
  it('moves an unsupported region to the language common one', () => {
    expect(fallbackLocale('en-CN', ['en-US', 'en-GB'])).toBe('en-US');
    expect(fallbackLocale('ta-SG', ['ta-IN', 'ta-LK'])).toBe('ta-IN');
    expect(fallbackLocale('zh-SG', ['zh-CN', 'zh-TW'])).toBe('zh-CN');
  });
  it('takes the bare language, then any same-language tag, when the common region is missing', () => {
    expect(fallbackLocale('en-CN', ['en'])).toBe('en');
    expect(fallbackLocale('en-CN', ['en-GB', 'fr-FR'])).toBe('en-GB');
  });
  it('guesses from the static map when the phone gives no list', () => {
    expect(fallbackLocale('en-CN')).toBe('en-US');
    expect(fallbackLocale('ta-SG', [])).toBe('ta-IN');
    expect(fallbackLocale('xx-YY')).toBe('xx');
  });
});

describe('languageRetry', () => {
  it('retries once, on language-not-supported only', () => {
    expect(languageRetry('en-CN', 'language-not-supported', false)).toBe('en-US');
    expect(languageRetry('en-CN', 'language-not-supported', true)).toBeNull();
    expect(languageRetry('en-CN', 'no-speech', false)).toBeNull();
  });
  it('does not retry with the tag that just failed', () => {
    expect(languageRetry('en-US', 'language-not-supported', false)).toBeNull();
  });
});
