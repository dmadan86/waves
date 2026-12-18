/**
 * The appearance preference: what is stored wins, and with nothing stored the
 * app follows the phone.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SchemePreference,
  THEME_HIDDEN,
  ThemePreferenceProvider,
  useThemePreference,
} from '../src/lib/theme';
import { firstProvider, flush, renderHook } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());

const env = vi.hoisted(() => ({ scheme: 'dark' as string | null }));
vi.mock('react-native', () => ({ useColorScheme: () => env.scheme }));
vi.mock('../src/lib/legacyKeys', () => ({ legacyKeysMigrated: Promise.resolve() }));

type Theme = ReturnType<typeof useThemePreference>;

async function mount() {
  const view = renderHook(() => ThemePreferenceProvider({ children: null }));
  const value = () => firstProvider(view.result.current)!.value as Theme;
  return { view, value };
}

beforeEach(async () => {
  env.scheme = 'dark';
  await AsyncStorage.clear();
});

describe('the theme preference', () => {
  it('is shown, so a stored choice wins over the phone', async () => {
    expect(THEME_HIDDEN).toBe(false);
    env.scheme = 'light';
    await AsyncStorage.setItem('waves.theme_scheme', 'dark');
    const { value } = await mount();
    expect(value().loading).toBe(true);
    await flush();
    expect(value()).toMatchObject({
      preference: SchemePreference.Dark,
      resolved: 'dark',
      systemScheme: 'light',
      loading: false,
      overridden: true,
    });
  });

  it('follows the phone when nothing is stored', async () => {
    const { value } = await mount();
    await flush();
    expect(value()).toMatchObject({ preference: null, resolved: 'dark', overridden: false });
  });

  it('reports the phone’s own scheme, reading anything but dark as light', async () => {
    env.scheme = null;
    const { value } = await mount();
    expect(value().systemScheme).toBe('light');
  });

  it('still writes the choice through, and clears it for "follow the phone"', async () => {
    await AsyncStorage.setItem('waves.theme_scheme', 'light');
    const { value } = await mount();
    await flush();

    await value().setPreference(SchemePreference.Dark);
    await expect(AsyncStorage.getItem('waves.theme_scheme')).resolves.toBe('dark');

    await value().setPreference(null);
    await expect(AsyncStorage.getItem('waves.theme_scheme')).resolves.toBeNull();
  });

  it('drops a load that lands after unmount', async () => {
    const { view, value } = await mount();
    view.unmount();
    await flush();
    expect(value().loading).toBe(true);
  });

  it('refuses to be read outside its provider', () => {
    expect(() => renderHook(() => useThemePreference())).toThrow(/inside ThemePreferenceProvider/);
  });
});
