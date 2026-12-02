/**
 * The Android speech service to hand `ExpoSpeechRecognitionModule.start` as
 * `androidRecognitionServicePackage` (undefined on iOS). Read once, cached.
 * The native module is required lazily, as every other caller does.
 */

import { Platform } from 'react-native';

import type { Language } from '@/i18n';
import { englishSpeechLocale, recogniserLocale, type RecogniserSupport } from '@/lib/dictation';
import { pickRecognitionService } from '@/lib/speechServicePure';

let cached: string | undefined | null = null;

export function androidSpeechService(): string | undefined {
  if (Platform.OS !== 'android') return undefined;
  if (cached !== null) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ExpoSpeechRecognitionModule: speech } = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
    };
    cached = pickRecognitionService(
      speech.getSpeechRecognitionServices(),
      speech.getDefaultRecognitionService().packageName,
    );
  } catch {
    cached = undefined;
  }
  return cached;
}

let support: Promise<RecogniserSupport | null> | null = null;

/** The recogniser's supported and installed locales, read once; null when it cannot say. */
function recogniserSupport(): Promise<RecogniserSupport | null> {
  support ??= (async () => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { ExpoSpeechRecognitionModule: speech } = require('expo-speech-recognition') as {
        ExpoSpeechRecognitionModule: typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;
      };
      const got = await speech.getSupportedLocales({
        androidRecognitionServicePackage: androidSpeechService(),
      });
      return got.locales.length ? { locales: got.locales, installed: got.installedLocales } : null;
    } catch {
      return null;
    }
  })();
  return support;
}

/** The phone recogniser's tag for the app language, English when it lacks it. Waits at most `waitMs` so the mic never stalls. */
export async function listenLocale(
  language: Language,
  deviceLocale: string,
  online: boolean,
  waitMs = 800,
): Promise<string> {
  if ((language as string) === 'en') return englishSpeechLocale(deviceLocale);
  const known = await Promise.race([
    recogniserSupport(),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), waitMs)),
  ]);
  return recogniserLocale(language, deviceLocale, known, online);
}
