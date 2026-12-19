/**
 * Light or dark, and the switch for it.
 *
 * Three states, not two: light, dark, and "whatever the phone says". The third
 * is the default and matters most — somebody who has told their phone to go
 * dark at sunset should not have to tell every app separately, and the design
 * ships a full dark palette (tokens.ts) precisely so following that setting
 * costs nothing.
 *
 * The chosen scheme is fed to `@waves/ui`'s `ThemeProvider` as `forceScheme`;
 * a null preference leaves `forceScheme` undefined, so the design system falls
 * back to the OS scheme on its own.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColorScheme } from 'react-native';

import { legacyKeysMigrated } from './legacyKeys';

const KEY = 'waves.theme_scheme';

/**
 * Appearance is back on the menu (Settings › Appearance): light, dark or
 * follow the phone. While this was `true` the app was light everywhere:
 *
 * Not a deletion. The dark palette, the picker screen and the stored
 * preference all stay exactly as they were — this masks the choice at the one
 * boundary every consumer reads it through, so nothing downstream needs to
 * know the feature is away. Somebody who had already chosen dark keeps that
 * choice on disk untouched, and gets it back the moment this is false.
 *
 * Setting it back to `true` hides it again (and the two settings rows that
 * link to `/settings/theme` would need their guards back).
 */
export const THEME_HIDDEN: boolean = false;

/** What the user picked. Null means "follow the phone". */
export enum SchemePreference {
  Light = 'light',
  Dark = 'dark',
}

interface ThemeValue {
  /** The user's choice, or null when following the phone. */
  preference: SchemePreference | null;
  /** The scheme actually in force once the phone's setting is resolved. */
  resolved: 'light' | 'dark';
  /** What the phone's own setting says, for explaining the default. */
  systemScheme: 'light' | 'dark';
  /** True while the stored preference is still being read. */
  loading: boolean;
  /** Null puts it back under the system setting's control. */
  setPreference: (value: SchemePreference | null) => Promise<void>;
  /** Whether the person has overridden the system setting. */
  overridden: boolean;
}

const ThemePrefContext = createContext<ThemeValue | null>(null);

export function ThemePreferenceProvider({ children }: { children: ReactNode }) {
  const systemRaw = useColorScheme();
  const systemScheme: 'light' | 'dark' = systemRaw === 'dark' ? 'dark' : 'light';

  const [stored, setStored] = useState<SchemePreference | null>(null);
  const [loading, setLoading] = useState(true);
  // A pick made while the stored value is still being read must not be overwritten by it.
  const picked = useRef(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      await legacyKeysMigrated;
      const saved = await AsyncStorage.getItem(KEY).catch(() => null);
      if (!active) return;
      if (!picked.current)
        setStored(
          saved === 'light'
            ? SchemePreference.Light
            : saved === 'dark'
              ? SchemePreference.Dark
              : null,
        );
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback(async (value: SchemePreference | null) => {
    picked.current = true;
    setStored(value);
    if (value === null) await AsyncStorage.removeItem(KEY).catch(() => undefined);
    else await AsyncStorage.setItem(KEY, value).catch(() => undefined);
  }, []);

  const value = useMemo<ThemeValue>(
    () => ({
      // Light, stated rather than implied. A null preference would mean "follow
      // the phone", which is a *different* answer that goes dark at sunset —
      // and the whole point of hiding this is that it does not.
      preference: THEME_HIDDEN ? SchemePreference.Light : stored,
      resolved: THEME_HIDDEN
        ? 'light'
        : stored === SchemePreference.Dark
          ? 'dark'
          : stored === SchemePreference.Light
            ? 'light'
            : systemScheme,
      systemScheme,
      loading,
      setPreference,
      // Nothing to report as an override while there is nothing to override.
      overridden: THEME_HIDDEN ? false : stored !== null,
    }),
    [stored, systemScheme, loading, setPreference],
  );

  return <ThemePrefContext.Provider value={value}>{children}</ThemePrefContext.Provider>;
}

export function useThemePreference(): ThemeValue {
  const value = useContext(ThemePrefContext);
  if (!value) throw new Error('useThemePreference must be used inside ThemePreferenceProvider');
  return value;
}
