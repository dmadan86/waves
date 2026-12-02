/**
 * "Languages I speak": kept on this phone. Two or more switches Pro listening
 * to multi-language mode with these as hints (see `multiLanguages`). Empty (the
 * default) leaves recognition exactly as it was.
 */

import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { SPOKEN_LANGUAGES } from '@/lib/voiceStreamPure';

const KEY = 'waves.voice_languages';

function parse(raw: string | null): string[] {
  try {
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? SPOKEN_LANGUAGES.filter((code) => list.includes(code)) : [];
  } catch {
    return [];
  }
}

/** The saved languages; [] when unset or unreadable (single-language mode). */
export async function readVoiceLanguages(): Promise<string[]> {
  try {
    return parse(await AsyncStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function useVoiceLanguages(): {
  ready: boolean;
  languages: readonly string[];
  toggle: (code: string) => void;
} {
  const [state, setState] = useState<{ ready: boolean; languages: string[] }>({
    ready: false,
    languages: [],
  });
  useEffect(() => {
    let live = true;
    void readVoiceLanguages().then((languages) => live && setState({ ready: true, languages }));
    return () => {
      live = false;
    };
  }, []);
  const toggle = useCallback((code: string) => {
    setState((prev) => {
      const next = SPOKEN_LANGUAGES.filter((c) =>
        c === code ? !prev.languages.includes(c) : prev.languages.includes(c),
      );
      void AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return { ready: true, languages: next };
    });
  }, []);
  return { ready: state.ready, languages: state.languages, toggle };
}
