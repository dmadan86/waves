/**
 * The parts of dictation that are not the microphone.
 *
 * Kept free of React and of the native module so they can be tested without a
 * device: which language to recognise in, how a transcript joins whatever is
 * already in the field, and what to tell somebody when it fails. All three have
 * been quietly wrong in other apps — recognising English while somebody speaks
 * Tamil, replacing what they typed instead of adding to it, and showing
 * "error 7".
 */

import type { DictationErrorStrings, Language } from '@/i18n';

/**
 * The BCP-47 tag to recognise in.
 *
 * The device's own tag wins when it agrees with the language the app is showing
 * — somebody on `en-GB` should be recognised as `en-GB`, not corrected to
 * Indian English. When it disagrees, or carries no region, the fallback is the
 * app language's nearest supported default: India for ta/hi, the US for English (never India by assumption), and Saudi Arabia
 * for Arabic. `ar-IN` is not a real speech locale on Android, so using India for
 * every language made Arabic voice fail before the user
 * could do anything useful.
 */
const SPEECH_FALLBACK_REGION: Readonly<Record<Language, string>> = {
  en: 'US',
  ta: 'IN',
  hi: 'IN',
  ar: 'SA',
  de: 'DE',
  id: 'ID',
};

export function speechLocale(language: Language, deviceLocale: string): string {
  const parts = deviceLocale.trim().split(/[-_]/);
  const tag = parts[0];
  // Skip a script subtag (e.g. `zh-Hans-CN`): only a two-letter region or a
  // three-digit UN M.49 code is a real region the recogniser can match.
  const region = parts.slice(1).find((part) => /^([A-Za-z]{2}|\d{3})$/.test(part));
  if (tag?.toLowerCase() === language && region) return `${language}-${region.toUpperCase()}`;
  return `${language}-${SPEECH_FALLBACK_REGION[language]}`;
}

/**
 * The English tag to recognise in, keeping the device's region whatever the UI
 * language is.
 *
 * The capture flow always recognises English (its parser is English-only), so
 * the region must be taken from the device independently of the shown language:
 * a phone on `ar-AE` should hear `en-AE`, not be corrected to Indian English the
 * way {@link speechLocale} would (it keeps a region only when the tag already
 * matches the language). The US is the fallback only when the device carries no
 * region at all.
 */
export function englishSpeechLocale(deviceLocale: string): string {
  const parts = deviceLocale.trim().split(/[-_]/);
  // A two-letter region or a three-digit UN M.49 code — never a script subtag.
  const region = parts.slice(1).find((part) => /^([A-Za-z]{2}|\d{3})$/.test(part));
  return region ? `en-${region.toUpperCase()}` : 'en-US';
}

/** What the phone's recogniser says it can hear (`getSupportedLocales`). */
export interface RecogniserSupport {
  readonly locales: readonly string[];
  readonly installed: readonly string[];
}

/**
 * The tag the phone recogniser listens in: the app language when the phone can
 * hear it, else English (the parser reads every script, so only the listening
 * needs the language). Online, any supported locale will do; offline, only an
 * installed language pack will. Unknown support (old Android, a failed lookup)
 * keeps English, as before.
 */
export function recogniserLocale(
  language: Language,
  deviceLocale: string,
  support: RecogniserSupport | null,
  online: boolean,
): string {
  const english = englishSpeechLocale(deviceLocale);
  if ((language as string) === 'en' || !support) return english;
  const norm = (tag: string): string => tag.replace('_', '-').toLowerCase();
  const pool = online ? support.locales : support.installed;
  const same = pool.filter((tag) => norm(tag).split('-')[0] === language);
  const want = norm(speechLocale(language, deviceLocale));
  return same.find((tag) => norm(tag) === want) ?? same[0] ?? english;
}

/** The region to try first for a language when its exact tag is not supported. */
const COMMON_REGION: Readonly<Record<string, string>> = {
  en: 'US',
  ta: 'IN',
  hi: 'IN',
  bn: 'IN',
  te: 'IN',
  mr: 'IN',
  gu: 'IN',
  kn: 'IN',
  ml: 'IN',
  pa: 'IN',
  ur: 'PK',
  zh: 'CN',
  ar: 'SA',
  es: 'ES',
  fr: 'FR',
  de: 'DE',
  pt: 'BR',
  ja: 'JP',
  ko: 'KR',
  ms: 'MY',
  id: 'ID',
};

/**
 * The nearest tag the recogniser can take when it rejects `tag` (en-CN has no
 * recogniser): the same language with its common region, else the bare
 * language. With the phone's supported list the answer is one it really has;
 * without one it is a best guess from a small static map. Returns `tag`
 * unchanged when it is already supported.
 */
export function fallbackLocale(tag: string, supported?: readonly string[] | null): string {
  const norm = (t: string): string => t.replace('_', '-').toLowerCase();
  const [language = ''] = norm(tag).split('-');
  const region = COMMON_REGION[language];
  const guess = region ? `${language}-${region}` : language;
  if (!supported?.length) return guess.toLowerCase() === norm(tag) ? tag : guess;
  const exact = supported.find((t) => norm(t) === norm(tag));
  if (exact) return exact;
  const same = supported.filter((t) => norm(t).split('-')[0] === language);
  return (
    same.find((t) => norm(t) === norm(guess)) ??
    supported.find((t) => norm(t) === language) ??
    same[0] ??
    guess
  );
}

/**
 * The tag to retry with after a `language-not-supported` error, or null when
 * no retry is due: another error, a retry already spent, or no nearer tag.
 */
export function languageRetry(
  tag: string,
  error: string,
  alreadyRetried: boolean,
  supported?: readonly string[] | null,
): string | null {
  if (error !== 'language-not-supported' || alreadyRetried) return null;
  const next = fallbackLocale(tag, supported);
  return next.toLowerCase() === tag.toLowerCase() ? null : next;
}

/**
 * What the field should read while somebody is speaking.
 *
 * `before` is whatever was in the field when the mic was tapped, and it is
 * never thrown away: dictation adds to a note, it does not replace one. The
 * transcript is recomputed from `before` on every interim result rather than
 * appended, because interim results are re-issued in full — appending them
 * gives you "dinner dinner at dinner at the".
 */
export function mergeTranscript(before: string, transcript: string): string {
  const spoken = transcript.trim();
  if (!spoken) return before;
  const kept = before.trimEnd();
  return kept ? `${kept} ${spoken}` : spoken;
}

/**
 * Whether an error code is one the phone's settings can cure — the mic or the
 * speech service refused permission. Only these get the "Open settings" way
 * out; a dropped network or a silent room is not fixed in Settings.
 */
export function isPermissionError(code: string): boolean {
  return code === 'not-allowed' || code === 'service-not-allowed';
}

/**
 * Every error this can end on, in words.
 *
 * The codes are the Web Speech API's, which both native implementations are
 * mapped onto. Anything unrecognised gets a sentence that is still true, so a
 * new code in a future version is a vague message rather than a blank one.
 */
export function dictationError(code: string, messages: DictationErrorStrings): string {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return messages.notAllowed;
    case 'no-speech':
      return messages.noSpeech;
    case 'audio-capture':
      return messages.audioBusy;
    case 'network':
      return messages.network;
    case 'language-not-supported':
      return messages.languageNotSupported;
    // Not an error anybody needs telling about: it is what stopping produces.
    case 'aborted':
      return '';
    default:
      return messages.stopped;
  }
}
