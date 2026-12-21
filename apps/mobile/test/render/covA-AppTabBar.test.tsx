// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppTabBar } from '@/components/AppTabBar';
import { cleanup, mount, press } from './covA-dom';

const s = vi.hoisted(() => ({
  segments: ['(tabs)', 'index'] as string[],
  params: {} as Record<string, string>,
  session: { user: { id: 'u1' } } as null | { user: { id: string } },
  companyIds: [] as string[],
  role: null as string | null,
  household: false,
  suspended: false,
  captures: [] as unknown[],
  fab: null as null | { label: string; run: () => void },
  // Stands in for COMPANY_FAB_ENABLED (shipped false), so the FAB tests can turn it on.
  fabEnabled: false,
  mic: { recognition: true, micGranted: true },
  release: 'send' as string,
  nav: {
    push: vi.fn(),
    replace: vi.fn(),
    dismissTo: vi.fn(),
    switchTab: vi.fn(),
    runBarMove: vi.fn(),
    backOrHome: vi.fn(),
    setBackOverride: vi.fn(),
    setSettingsSpace: vi.fn(),
  },
  ptt: { begin: vi.fn(), release: vi.fn(), cancel: vi.fn() },
}));

vi.mock('@/lib/tabBar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/tabBar')>();
  return {
    ...actual,
    // Off: the real showFab (COMPANY_FAB_ENABLED as shipped). On: the flag flipped to true.
    showFab: (segments: readonly string[], company: boolean) =>
      s.fabEnabled ? actual.resolveFab(segments) : actual.showFab(segments, company),
  };
});
vi.mock('expo-router', () => ({
  useSegments: () => s.segments,
  useGlobalSearchParams: () => s.params,
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: s.session }),
  useViewerId: () => s.session?.user.id ?? null,
}));
vi.mock('@/data/hooks', () => ({
  useCaptures: () => ({ data: s.captures }),
  useVoiceAgentStatus: () => ({ enabled: false, ready: true }),
}));
vi.mock('@/data/companyEntries', () => ({ useCompanySuspended: () => s.suspended }));
vi.mock('@/lib/companyPending', () => ({ usePendingCount: () => 2 }));
vi.mock('@/lib/useCompanyTab', () => ({
  useViewerCompanyIds: () => s.companyIds,
  useViewerRole: () => s.role,
}));
vi.mock('@/lib/useHouseholdMode', () => ({ useHouseholdMode: () => s.household }));
vi.mock('@/lib/tabBarSuppress', () => ({ useTabBarSuppressed: () => false }));
vi.mock('@/lib/fabOverride', () => ({ useFabOverride: () => s.fab }));
vi.mock('@/lib/useSpaces', () => ({ useFollowSpace: () => {} }));
vi.mock('@/lib/voiceWarmup', () => ({ useVoiceWarmup: () => {} }));
vi.mock('@/lib/voiceConsentStore', () => ({
  useVoiceConsent: () => ({ ready: true, state: 'granted' }),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('@/components/voice/HoldVoiceHost', () => ({
  HoldVoiceHost: (p: { mode: string; onFinished: () => void }) => (
    <button aria-label="hold-host" onClick={p.onFinished}>
      {`hold:${p.mode}`}
    </button>
  ),
}));
vi.mock('@/components/UpdateBar', () => ({ UpdateBar: () => null }));
vi.mock('@/lib/holdMic', () => ({
  holdMicState: () => s.mic,
  refreshHoldMic: async () => undefined,
}));
vi.mock('@/lib/pushToTalk', () => ({
  pushToTalk: {
    begin: s.ptt.begin,
    release: () => s.ptt.release() ?? s.release,
    cancel: s.ptt.cancel,
  },
}));
vi.mock('@/lib/navigation', () => ({
  router: { push: s.nav.push, replace: s.nav.replace, dismissTo: s.nav.dismissTo },
  backOrHome: s.nav.backOrHome,
  runBarMove: s.nav.runBarMove,
  setBackOverride: s.nav.setBackOverride,
  setSettingsSpace: s.nav.setSettingsSpace,
  switchTab: s.nav.switchTab,
}));

afterEach(async () => {
  await cleanup();
  s.segments = ['(tabs)', 'index'];
  s.params = {};
  s.session = { user: { id: 'u1' } };
  s.companyIds = [];
  s.role = null;
  s.household = false;
  s.suspended = false;
  s.captures = [];
  s.fab = null;
  s.fabEnabled = false;
  s.mic = { recognition: true, micGranted: true };
  s.release = 'send';
  for (const f of Object.values(s.nav)) f.mockReset();
  for (const f of Object.values(s.ptt)) f.mockReset();
});

/** The tab with this label in the frame that is on show (the other is aria-hidden). */
function tab(label: string): HTMLElement {
  const all = Array.from(document.body.querySelectorAll<HTMLElement>(`[aria-label]`)).filter(
    (e) => e.getAttribute('aria-label') === label && !e.closest('[aria-hidden="true"]'),
  );
  if (!all[0]) throw new Error(`no visible tab ${label}`);
  return all[0];
}

/** The props React holds for the nearest component above `el` that has `key`. */
function propsWith(el: Element, key: string): Record<string, unknown> {
  const fiberKey = Object.keys(el).find((k) => k.startsWith('__reactFiber$'))!;
  let f = (
    el as unknown as Record<string, { memoizedProps?: Record<string, unknown>; return?: unknown }>
  )[fiberKey] as { memoizedProps?: Record<string, unknown>; return?: unknown } | undefined;
  while (f) {
    if (f.memoizedProps && key in f.memoizedProps) return f.memoizedProps;
    f = f.return as typeof f;
  }
  throw new Error(`no props with ${key}`);
}

describe('AppTabBar', () => {
  it('draws nothing for a signed-out route', async () => {
    s.segments = ['sign-in'];
    s.session = null;
    const m = await mount(<AppTabBar />);
    expect(m.el.innerHTML).toBe('');
  });

  it('shared bar: switches tabs and labels the review badge', async () => {
    s.captures = [{ id: 'c1', created_at: '2026-12-01', batch_id: null }];
    const m = await mount(<AppTabBar />);
    expect(m.text()).toContain('Groups');
    expect(m.text()).toContain('hold:off');
    await press(tab('Groups'));
    expect(s.nav.switchTab).toHaveBeenCalledWith('/groups');
    const review = Array.from(document.body.querySelectorAll('[aria-label]')).find((e) =>
      e.getAttribute('aria-label')!.startsWith('Review'),
    );
    expect(review).toBeTruthy();
    // Tapping the tab you're on, at its root, goes nowhere.
    s.nav.switchTab.mockReset();
    await press(tab('Home'));
    expect(s.nav.switchTab).not.toHaveBeenCalled();
  });

  it('mic tap opens voice; a hold in place records and sends', async () => {
    await mount(<AppTabBar />);
    const mic = tab('Speak an expense');
    await press(mic);
    expect(s.nav.push).toHaveBeenCalledWith('/voice');
    const action = propsWith(mic, 'action').action as Record<string, () => void>;
    await act(async () => action.onPressIn!());
    expect(s.ptt.begin).toHaveBeenCalled();
    expect(document.body.textContent).toContain('hold:down');
    await act(async () => action.onPressOut!());
    expect(document.body.textContent).toContain('hold:send');
    await press('hold-host');
    expect(document.body.textContent).toContain('hold:off');
  });

  it('a hold released without speech opens the voice screen; sliding away cancels', async () => {
    s.release = 'open';
    await mount(<AppTabBar />);
    const action = propsWith(tab('Speak an expense'), 'action').action as Record<
      string,
      (a?: unknown) => void
    >;
    await act(async () => action.onPressIn!());
    await act(async () => action.onPressOut!());
    expect(s.nav.push).toHaveBeenCalledWith('/voice');

    await act(async () => action.onPressIn!());
    await act(async () => action.onHoldMove!({ dx: -10, dy: 0 }));
    expect(s.ptt.cancel).not.toHaveBeenCalled();
    await act(async () => action.onHoldMove!({ dx: -100, dy: 0 }));
    expect(s.ptt.cancel).toHaveBeenCalled();
    await act(async () => action.onHoldMove!({ dx: -200, dy: 0 }));
    await act(async () => action.onPressOut!());
    expect(s.ptt.cancel).toHaveBeenCalledTimes(1);
  });

  it('without the mic permission a hold opens the voice screen for the group', async () => {
    s.mic = { recognition: true, micGranted: false };
    s.segments = ['group', '[id]'];
    s.params = { id: 'g1' };
    await mount(<AppTabBar />);
    const action = propsWith(tab('Speak an expense'), 'action').action as Record<
      string,
      () => void
    >;
    await act(async () => action.onPressIn!());
    expect(s.nav.push).toHaveBeenCalledWith({ pathname: '/voice', params: { group: 'g1' } });
    await act(async () => action.onPressOut!());
  });

  it('personal bar: moves between personal destinations and installs a back', async () => {
    s.segments = ['personal', 'transactions'];
    const m = await mount(<AppTabBar />);
    expect(m.text()).toContain('Plan');
    await press(tab('Plan'));
    await press(tab('Reports'));
    await press(tab('Money'));
    await press(tab('Home'));
    const calls = [
      ...s.nav.switchTab.mock.calls,
      ...s.nav.replace.mock.calls,
      ...s.nav.dismissTo.mock.calls,
    ].map((c) => c[0]);
    expect(calls).toEqual(
      expect.arrayContaining(['/personal/recurring', '/personal/spending', '/personal/accounts']),
    );
    expect(s.nav.setBackOverride).toHaveBeenCalled();
    // The hardware back the bar installed walks back to Home.
    const handler = s.nav.setBackOverride.mock.calls.map((c) => c[0]).find(Boolean) as
      (() => void) | undefined;
    handler?.();
  });

  it('personal voice opens in the personal scope', async () => {
    s.segments = ['(tabs)', 'me'];
    s.mic = { recognition: false, micGranted: false };
    await mount(<AppTabBar />);
    await m_pressPersonalMic();
    expect(s.nav.push).toHaveBeenCalledWith({ pathname: '/voice', params: { scope: 'personal' } });
  });

  it('settings opened from Personal keep the personal space', async () => {
    s.segments = ['settings', 'index'];
    s.params = { space: 'personal' };
    await mount(<AppTabBar />);
    expect(s.nav.setSettingsSpace).toHaveBeenCalledWith('personal');
  });

  it('household bar: routes by bar move, and installs the household back', async () => {
    s.household = true;
    s.segments = ['group', '[id]'];
    s.params = { id: 'g1', view: 'ledger' };
    const m = await mount(<AppTabBar />);
    expect(m.text()).toContain('Money');
    await press(tab('Plan'));
    await press(tab('Money'));
    expect(s.nav.runBarMove).toHaveBeenCalledWith(expect.any(String), '/group/g1/money?nav=tab');
    const handlers = s.nav.setBackOverride.mock.calls
      .map((c) => c[0])
      .filter(Boolean) as (() => void)[];
    for (const h of handlers) h();
    expect(s.nav.runBarMove).toHaveBeenCalledWith(expect.any(String), '/group/g1?nav=back');
  });

  it('household home hands back to the default back', async () => {
    s.household = true;
    s.segments = ['group', '[id]'];
    s.params = { id: 'g1' };
    await mount(<AppTabBar />);
    const handlers = s.nav.setBackOverride.mock.calls.map((c) => c[0]).filter(Boolean);
    expect(handlers).toContain(s.nav.backOrHome);
  });

  it('company bar: team/payments tabs and the pending badge; no add FAB while the flag is off', async () => {
    s.companyIds = ['c1'];
    s.role = 'admin';
    s.segments = ['group', '[id]', 'team'];
    s.params = { id: 'c1' };
    const m = await mount(<AppTabBar />);
    expect(m.text()).toContain('Team');
    expect(m.text()).toContain('Payments');
    await press(tab('Payments'));
    await press(tab('Home'));
    expect(s.nav.runBarMove).toHaveBeenCalled();
    const handlers = s.nav.setBackOverride.mock.calls
      .map((c) => c[0])
      .filter(Boolean) as (() => void)[];
    for (const h of handlers) h();
    // COMPANY_FAB_ENABLED ships false: the company bar draws no add button.
    expect(document.body.querySelector('[aria-label="Add entry"]')).toBeNull();
  });

  it('company add FAB (flag on) opens the entry form', async () => {
    s.fabEnabled = true;
    s.companyIds = ['c1'];
    s.role = 'admin';
    s.segments = ['group', '[id]'];
    s.params = { id: 'c1' };
    await mount(<AppTabBar />);
    const add = document.body.querySelector<HTMLElement>('[aria-label="Add entry"]');
    expect(add).not.toBeNull();
    await press(add!);
    expect(s.nav.push).toHaveBeenCalledWith('/group/c1/company-entry');
  });

  it('company FAB (flag on) runs a screen override; a suspended company or a vendor gets no add', async () => {
    s.fabEnabled = true;
    const run = vi.fn();
    s.fab = { label: 'Log hours', run };
    s.companyIds = ['c1'];
    s.role = 'manager';
    s.segments = ['group', '[id]'];
    s.params = { id: 'c1' };
    await mount(<AppTabBar />);
    const add = document.body.querySelector<HTMLElement>('[aria-label="Log hours"]');
    expect(add).not.toBeNull();
    await press(add!);
    expect(run).toHaveBeenCalledTimes(1);
    expect(s.nav.push).not.toHaveBeenCalled();
    await cleanup();
    s.suspended = true;
    await mount(<AppTabBar />);
    expect(document.body.querySelector('[aria-label="Log hours"]')).toBeNull();
    await cleanup();
    s.suspended = false;
    s.role = 'vendor';
    await mount(<AppTabBar />);
    expect(document.body.querySelector('[aria-label="Log hours"]')).toBeNull();
  });
});

async function m_pressPersonalMic() {
  const mic = Array.from(document.body.querySelectorAll<HTMLElement>('[aria-label]')).find(
    (e) =>
      e.getAttribute('aria-label') === 'Add personal expense by voice' ||
      e.getAttribute('aria-label') === 'Speak an expense',
  );
  if (!mic) throw new Error('no mic');
  const action = propsWith(mic, 'action').action as Record<string, () => void>;
  await act(async () => action.onPressIn!());
  await act(async () => action.onPressOut!());
}
