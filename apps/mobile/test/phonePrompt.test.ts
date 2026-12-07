import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  EMPTY_PHONE_PROMPT_STATE,
  localDay,
  onPhonePrompt,
  PhonePromptMode,
  phonePromptMode,
  readPhonePromptShown,
  readPhonePromptState,
  requestPhonePrompt,
  writePhonePromptShown,
  withLater,
  writePhonePromptState,
} from '@/lib/phonePrompt';

const TODAY = '2026-10-01';
const YESTERDAY = '2026-09-30';

/** Somebody the ask is for: signed in, no number, on a build that can verify one. */
const ASKABLE = { hasPhone: false, isGuest: false, canVerify: true, enabled: true };

describe('who is asked for a phone number', () => {
  it('asks a signed-in account with no number', () => {
    expect(phonePromptMode(ASKABLE, EMPTY_PHONE_PROMPT_STATE, TODAY)).toBe(PhonePromptMode.Soft);
  });

  it('never asks an account that already has one', () => {
    expect(phonePromptMode({ ...ASKABLE, hasPhone: true }, EMPTY_PHONE_PROMPT_STATE, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
  });

  it('leaves guests to their own card', () => {
    expect(phonePromptMode({ ...ASKABLE, isGuest: true }, EMPTY_PHONE_PROMPT_STATE, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
  });

  it('never offers a door this build cannot open', () => {
    expect(phonePromptMode({ ...ASKABLE, canVerify: false }, EMPTY_PHONE_PROMPT_STATE, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
  });

  it('stays off while the remote switch is off', () => {
    expect(phonePromptMode({ ...ASKABLE, enabled: false }, EMPTY_PHONE_PROMPT_STATE, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
  });

  it('does not wall in somebody with a number, however often they said later', () => {
    const tired = { laterCount: 10, lastLaterOn: YESTERDAY };
    expect(phonePromptMode({ ...ASKABLE, hasPhone: true }, tired, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
  });
});

describe('"Later"', () => {
  it('puts the ask off for a week', () => {
    const once = withLater(EMPTY_PHONE_PROMPT_STATE, TODAY);
    expect(phonePromptMode(ASKABLE, once, TODAY)).toBe(PhonePromptMode.Hidden);
    expect(phonePromptMode(ASKABLE, once, '2026-10-07')).toBe(PhonePromptMode.Hidden);
    expect(phonePromptMode(ASKABLE, once, '2026-10-08')).toBe(PhonePromptMode.Soft);
  });

  it('waits 30 days after the second, then never asks unprompted again', () => {
    const twice = withLater(withLater(EMPTY_PHONE_PROMPT_STATE, TODAY), TODAY);
    expect(phonePromptMode(ASKABLE, twice, '2026-10-30')).toBe(PhonePromptMode.Hidden);
    expect(phonePromptMode(ASKABLE, twice, '2026-10-31')).toBe(PhonePromptMode.Soft);
    const thrice = withLater(twice, TODAY);
    expect(phonePromptMode(ASKABLE, thrice, '2030-01-01')).toBe(PhonePromptMode.Hidden);
  });
});

describe('the ask comes from a social action only', () => {
  it('tells every listener, and stops once unsubscribed', () => {
    const heard = vi.fn();
    const off = onPhonePrompt(heard);
    requestPhonePrompt();
    off();
    requestPhonePrompt();
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('the count on the device', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('starts fresh for an account it has never seen', async () => {
    expect(await readPhonePromptState('alice')).toEqual(EMPTY_PHONE_PROMPT_STATE);
  });

  it('is kept per account, so a second account on the phone starts its own', async () => {
    await writePhonePromptState('alice', { laterCount: 2, lastLaterOn: TODAY });

    expect(await readPhonePromptState('alice')).toEqual({ laterCount: 2, lastLaterOn: TODAY });
    expect(await readPhonePromptState('bob')).toEqual(EMPTY_PHONE_PROMPT_STATE);
  });

  it('reads anything unparseable as a fresh start, never as a wall', async () => {
    await AsyncStorage.setItem('waves.phone_prompt.alice', '{not json');
    expect(await readPhonePromptState('alice')).toEqual(EMPTY_PHONE_PROMPT_STATE);

    await AsyncStorage.setItem('waves.phone_prompt.alice', '{"laterCount":-4,"lastLaterOn":7}');
    expect(await readPhonePromptState('alice')).toEqual(EMPTY_PHONE_PROMPT_STATE);
  });
});

describe('"Later" holds on every runtime', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the day as YYYY-MM-DD even when Intl formats it another way', () => {
    // Hermes with an India locale answered d/m/y here, which parsed to NaN and
    // made "Later" never hide the ask.
    vi.stubGlobal('Intl', {
      DateTimeFormat: class {
        format = () => '28/11/2026';
      },
    });
    expect(localDay(new Date(2026, 10, 28, 12))).toBe('2026-11-28');
  });

  it('keeps hiding the ask for today when the stored day is unreadable', () => {
    const state = { laterCount: 1, lastLaterOn: '28/11/2026' };
    expect(phonePromptMode(ASKABLE, state, '2026-11-28')).toBe(PhonePromptMode.Hidden);
  });

  it('rewrites an unreadable stored day once, so the cooldown can end', async () => {
    await AsyncStorage.setItem(
      'waves.phone_prompt.u1',
      JSON.stringify({ laterCount: 1, lastLaterOn: '11/28/2026' }),
    );
    const state = await readPhonePromptState('u1');
    expect(state.lastLaterOn).toBe(localDay());
    expect(phonePromptMode(ASKABLE, state, localDay())).toBe(PhonePromptMode.Hidden);
    const later = new Date();
    later.setDate(later.getDate() + 7);
    expect(phonePromptMode(ASKABLE, state, localDay(later))).toBe(PhonePromptMode.Soft);
    expect(await readPhonePromptState('u1')).toEqual(state);
  });
});

describe('shown today', () => {
  beforeEach(async () => AsyncStorage.clear());

  it('stays quiet for the rest of the day once shown, even if never answered', () => {
    expect(phonePromptMode(ASKABLE, EMPTY_PHONE_PROMPT_STATE, TODAY, TODAY)).toBe(
      PhonePromptMode.Hidden,
    );
    expect(phonePromptMode(ASKABLE, EMPTY_PHONE_PROMPT_STATE, TODAY, YESTERDAY)).toBe(
      PhonePromptMode.Soft,
    );
  });

  it('remembers the day per account and ignores junk', async () => {
    expect(await readPhonePromptShown('alice')).toBeNull();
    await writePhonePromptShown('alice', TODAY);
    expect(await readPhonePromptShown('alice')).toBe(TODAY);
    expect(await readPhonePromptShown('bob')).toBeNull();
    await AsyncStorage.setItem('waves.phone_prompt_shown.alice', 'garbage');
    expect(await readPhonePromptShown('alice')).toBeNull();
  });
});
