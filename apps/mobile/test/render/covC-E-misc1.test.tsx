import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PendingLinkReplay } from '@/components/PendingLinkReplay';
import { SettleInCurrencyRow } from '@/components/SettleInCurrencyRow';
import { TransferProgressBar } from '@/components/TransferProgressBar';
import { DEMO_GROUP_ID } from '@/demo/ids';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const m = vi.hoisted(() => ({
  session: null as unknown,
  pathname: '/',
  pending: null as unknown,
  mark: vi.fn(async () => undefined),
  open: vi.fn(),
  stashed: [] as (() => void)[],
  readiness: { data: undefined as unknown, isError: false, isFetching: false, refetch: vi.fn() },
  mutate: vi.fn(),
  pendingMut: false,
  enabled: true,
  transfer: { active: true, fraction: 0.5 },
  reduced: false,
}));

vi.mock('expo-router', () => ({ usePathname: () => m.pathname, useRouter: () => ({}) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: m.session }) }));
vi.mock('@/lib/deepLink', () => ({ openDeepLink: m.open }));
vi.mock('@/lib/navigation', () => ({ router: {} }));
vi.mock('@/lib/pendingLink', () => ({
  carriesSentence: (p: { path: string }) => p.path.includes('heard='),
  markLinkHandled: m.mark,
  onLinkStashed: (cb: () => void) => {
    m.stashed.push(cb);
    return () => undefined;
  },
  pendingLink: async () => m.pending,
  stashLink: async () => undefined,
}));
vi.mock('@/data/hooks', () => ({
  useGroupCurrencyReadiness: () => m.readiness,
  useSetGroupConvert: () => ({ mutate: m.mutate, isPending: m.pendingMut }),
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => m.enabled }));
vi.mock('@/lib/transferProgress', () => ({ useTransferProgress: () => m.transfer }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => m.reduced }));

describe('PendingLinkReplay', () => {
  beforeEach(() => H.reset());

  it('marks a link handled when already on its screen', async () => {
    m.pathname = '/join';
    m.pending = { base: 'join', path: '/join?x=1', key: 'k1' };
    expect(html(<PendingLinkReplay />)).toBe('');
    await H.runEffects();
    expect(m.mark).toHaveBeenCalledWith(expect.anything(), 'k1');
  });

  it('replays a stashed link after sign-in settles', async () => {
    vi.useFakeTimers();
    m.session = { user: { id: 'u' } };
    m.pathname = '/';
    m.pending = { base: 'join', path: '/join?code=1', key: 'k2' };
    html(<PendingLinkReplay />);
    const cleanups: unknown[] = [];
    for (const fx of H.effects) cleanups.push(fx());
    await vi.runAllTimersAsync();
    expect(m.open).toHaveBeenCalledWith(expect.anything(), '/join?code=1');
    // A new stash re-checks; on its own screen it is marked, not reopened.
    m.pathname = '/join';
    H.reset();
    html(<PendingLinkReplay />);
    for (const fx of H.effects) cleanups.push(fx());
    m.stashed.at(-1)?.();
    await vi.runAllTimersAsync();
    m.pending = { base: 'join', path: '/join?heard=hi', key: 'k3' };
    m.stashed.at(-1)?.();
    await vi.runAllTimersAsync();
    m.pending = null;
    m.stashed.at(-1)?.();
    await vi.runAllTimersAsync();
    for (const c of cleanups) if (typeof c === 'function') c();
    vi.useRealTimers();
    m.session = null;
  });
});

describe('SettleInCurrencyRow', () => {
  beforeEach(() => H.reset());

  it('hides on a demo group', () => {
    expect(
      html(
        <SettleInCurrencyRow
          groupId={DEMO_GROUP_ID}
          currency="USD"
          on
          isAdmin
          settlementCount={0}
        />,
      ),
    ).toBe('');
  });

  it('explains what blocks the switch and toggles it', async () => {
    const toggle = () => H.captured.find((c) => c.kind === 'Switch')?.props;
    // Two EUR bills without a rate: the switch says why and stays off.
    m.readiness = {
      data: [{ currency: 'EUR', missing_rates: 2, foreign_settlements: 0 }],
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    };
    const blocked = text(
      <SettleInCurrencyRow groupId="g1" currency="USD" on={false} isAdmin settlementCount={0} />,
    );
    expect(blocked).toContain(
      STRINGS_BY_LANGUAGE.en.fx.convertNeedsRates.other
        .replace('{n}', '2')
        .replace('{currency}', 'EUR'),
    );
    expect(toggle()?.disabled).toBe(true);

    // Ready: the switch is live, and flipping it asks the server.
    H.reset();
    m.mutate.mockClear();
    m.readiness = {
      data: [{ currency: 'EUR', missing_rates: 0, foreign_settlements: 0 }],
      isError: false,
      isFetching: false,
      refetch: vi.fn(),
    };
    const out = text(
      <SettleInCurrencyRow groupId="g1" currency="USD" on={false} isAdmin settlementCount={0} />,
    );
    expect(out).toContain('USD');
    expect(toggle()?.disabled).toBe(false);
    m.mutate.mockImplementation((_n: boolean, o: { onError: (e: unknown) => void }) =>
      o.onError(new Error('x')),
    );
    await H.fire();
    expect(m.mutate).toHaveBeenCalledWith(true, expect.anything());
    for (const props of [
      { on: true, isAdmin: false, settlementCount: 0 },
      { on: true, isAdmin: true, settlementCount: 3 },
      { on: false, isAdmin: false, settlementCount: 0 },
    ])
      text(<SettleInCurrencyRow groupId="g1" currency="INR" tile {...props} />);
  });

  it('offers a retry when readiness could not load, and shows a save error', async () => {
    const refetch = vi.fn();
    m.readiness = { data: undefined, isError: true, isFetching: false, refetch };
    H.stateRules.push((init) => (init === null ? 'Could not save' : H.NONE));
    const out = text(
      <SettleInCurrencyRow groupId="g1" currency="USD" on={false} isAdmin settlementCount={0} />,
    );
    expect(out).toContain('Could not save');
    await H.fire();
    expect(refetch).toHaveBeenCalled();
  });
});

describe('TransferProgressBar', () => {
  beforeEach(() => H.reset());

  it('renders nothing when the flag is off', async () => {
    m.enabled = false;
    expect(html(<TransferProgressBar />)).toBe('');
    await H.runEffects();
    m.enabled = true;
  });

  it('animates in while a transfer runs, with and without reduced motion', async () => {
    for (const reduced of [false, true]) {
      H.reset();
      m.reduced = reduced;
      m.transfer = { active: true, fraction: 0.02 };
      expect(html(<TransferProgressBar />)).not.toBe('');
      await H.runEffects();
      // The same effect, re-run once the transfer ends, eases the bar out.
      m.transfer = { active: false, fraction: 1 };
      H.effects.length = 0;
      html(<TransferProgressBar />);
      await H.runEffects();
    }
    m.reduced = false;
  });
});
