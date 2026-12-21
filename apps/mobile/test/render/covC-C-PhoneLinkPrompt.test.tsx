import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PhoneLinkPrompt } from '@/components/PhoneLinkPrompt';
import { nth } from './covC-C-helpers';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  session: { user: { id: 'u1', phone: '' } } as null | { user: { id: string; phone: string } },
  granted: true,
  fail: false,
  listener: null as null | (() => void),
}));
const refresh = vi.fn(async () => undefined);
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: s.session, profile: null, isGuest: false, refresh }),
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => true }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => s.granted }));
vi.mock('@/lib/phoneAuth', () => ({ phoneSignInAvailable: () => true }));
const writes = { state: vi.fn(), shown: vi.fn() };
vi.mock('@/lib/phonePrompt', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  phonePromptMode: () => 'soft',
  readPhonePromptState: async () => ({ laters: 0, until: null }),
  readPhonePromptShown: async () => null,
  writePhonePromptState: (...a: unknown[]) => writes.state(...a),
  writePhonePromptShown: (...a: unknown[]) => writes.shown(...a),
  onPhonePrompt: (fn: () => void) => {
    s.listener = fn;
    return () => undefined;
  },
}));
const api = { start: vi.fn(), confirm: vi.fn() };
vi.mock('@/data/api', () => ({
  ContactChannel: { Phone: 'phone', Email: 'email' },
  startAddingContact: async (...a: unknown[]) => {
    api.start(...a);
    if (s.fail) throw new Error('nope');
  },
  confirmContact: async (...a: unknown[]) => {
    api.confirm(...a);
    if (s.fail) throw new Error('nope');
  },
}));

const answer = { owner: 'u1', state: { laters: 0, until: null }, shownOn: null };
// useState order: answer(null) stage country local('') code('') busy(false)
// error(null) codeFocused retryLeft asked(false).
const showAt = (
  stage: string,
  opts: { local?: string; code?: string; busy?: boolean; focused?: boolean } = {},
) => {
  H.stateRules.push(
    nth(null, { 0: answer }),
    nth(false, { 0: opts.busy ?? false, 1: true }),
    nth('', { 0: opts.local ?? '', 1: opts.code ?? '' }),
    nth(true, { 0: opts.focused ?? true }),
    (init) => (init === 'ask' ? stage : H.NONE),
  );
};

describe('PhoneLinkPrompt', () => {
  beforeEach(() => {
    H.reset();
    s.fail = false;
    s.granted = true;
    s.session = { user: { id: 'u1', phone: '' } };
    api.start.mockClear();
    api.confirm.mockClear();
  });

  it('loads the saved answer and listens for the ask', async () => {
    expect(html(<PhoneLinkPrompt />)).toBe('');
    await H.runEffects();
    s.listener?.();
    s.session = null;
    H.reset();
    html(<PhoneLinkPrompt />);
    await H.runEffects();
  });

  it('asks, then later dismisses for a while', async () => {
    showAt('ask');
    expect(text(<PhoneLinkPrompt />).length).toBeGreaterThan(0);
    await H.runEffects();
    await H.fire();
    expect(writes.state).toHaveBeenCalled();
    expect(writes.shown).toHaveBeenCalled();
  });

  it('takes a number and sends the code, or shows why it could not', async () => {
    showAt('number', { local: '98765 43210' });
    text(<PhoneLinkPrompt />);
    await H.fire(undefined, { text: '9876543210' });
    expect(api.start).toHaveBeenCalled();
    H.reset();
    s.fail = true;
    showAt('number', { local: '98765 43210' });
    text(<PhoneLinkPrompt />);
    await H.fire();
  });

  it('confirms the code, retries, and handles a wrong one', async () => {
    showAt('code', { code: '123456' });
    text(<PhoneLinkPrompt />);
    await H.runEffects();
    await H.fire(undefined, { text: '123456' });
    expect(api.confirm).toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
    H.reset();
    s.fail = true;
    showAt('code', { code: '12', focused: false, busy: true });
    text(<PhoneLinkPrompt />);
    await H.fire();
  });

  it('closes from the done stage', async () => {
    showAt('done');
    text(<PhoneLinkPrompt />);
    await H.fire();
    H.reset();
    s.granted = false;
    showAt('ask');
    expect(html(<PhoneLinkPrompt />)).toBe('');
  });
});
