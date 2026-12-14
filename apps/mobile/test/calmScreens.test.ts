/**
 * The one switch behind every calm screen: the tester flag AND the person's own preference,
 * on by default, off the moment they turn it off, with nothing but a re-render in between.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CALM_FLAG,
  CALM_PREF_KEY,
  calmActive,
  preferenceFrom,
  resetCalmPreferenceForTests,
  useCalmScreens,
  useCalmScreensSwitch,
} from '../src/lib/calmScreens';

const env = vi.hoisted(() => ({ flag: false }));

// Hooks run outside a renderer: the store read is `get()`, effects fire at once.
vi.mock('react', () => ({
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
  useEffect: (fn: () => void) => fn(),
  useCallback: (fn: unknown) => fn,
}));
vi.mock('../src/lib/flags', () => ({ useFlagEnabled: () => env.flag }));

beforeEach(async () => {
  env.flag = false;
  resetCalmPreferenceForTests();
  await AsyncStorage.removeItem(CALM_PREF_KEY);
});

describe('the rule', () => {
  it('is the flag name the console seeds', () => {
    expect(CALM_FLAG).toBe('calm_screens');
  });

  it('defaults to on, and only an explicit off turns it off', () => {
    expect(preferenceFrom(null)).toBe(true);
    expect(preferenceFrom('1')).toBe(true);
    expect(preferenceFrom('0')).toBe(false);
  });

  it('needs both the flag and the preference', () => {
    expect(calmActive(true, true)).toBe(true);
    expect(calmActive(true, false)).toBe(false);
    expect(calmActive(false, true)).toBe(false);
    expect(calmActive(false, false)).toBe(false);
  });
});

describe('useCalmScreens', () => {
  it('is off for everyone the flag is not on for, whatever they preferred', () => {
    expect(useCalmScreens()).toBe(false);
  });

  it('is on as soon as a tester is assigned, with no choice made', () => {
    env.flag = true;
    expect(useCalmScreens()).toBe(true);
  });

  it('goes back to today’s screens the moment the switch is turned off, and returns when on', async () => {
    env.flag = true;
    const sw = useCalmScreensSwitch();
    expect(sw.available).toBe(true);
    expect(sw.enabled).toBe(true);

    sw.set(false);
    expect(useCalmScreens()).toBe(false);
    expect(await AsyncStorage.getItem(CALM_PREF_KEY)).toBe('0');

    useCalmScreensSwitch().set(true);
    expect(useCalmScreens()).toBe(true);
    expect(await AsyncStorage.getItem(CALM_PREF_KEY)).toBe('1');
  });

  it('shows the Settings row only to assigned testers', () => {
    expect(useCalmScreensSwitch().available).toBe(false);
    env.flag = true;
    expect(useCalmScreensSwitch().available).toBe(true);
  });

  it('reads a stored off from a previous launch', async () => {
    await AsyncStorage.setItem(CALM_PREF_KEY, '0');
    env.flag = true;
    expect(useCalmScreens()).toBe(true); // first render, before storage answers
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useCalmScreens()).toBe(false);
  });
});
