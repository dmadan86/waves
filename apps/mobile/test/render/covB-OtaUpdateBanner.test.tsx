// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { STRINGS_BY_LANGUAGE } from '@/i18n';
import { mount, flushAll } from './covB-dom';

const env = vi.hoisted(() => ({
  ready: true,
  pending: true,
  dismissed: false,
  show: true,
  reduce: false,
  tabRoot: false,
  session: { user: { id: 'me' } } as unknown,
  initial: null as string | null,
  resume: '/groups/g1' as string | null,
  restartOk: false,
  check: vi.fn(async () => undefined),
  watch: vi.fn(),
  dismiss: vi.fn(),
  restart: vi.fn(),
  push: vi.fn(),
  switchTab: vi.fn(),
  appListener: null as ((s: string) => void) | null,
}));

vi.mock('@/lib/launchReady', () => ({ useLaunchReady: () => env.ready }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: env.session, loading: false }) }));
vi.mock('@/lib/clearance', () => ({ useBottomClearance: () => 0 }));
vi.mock('@/lib/initialUrl', () => ({
  readInitialUrl: async () => env.initial,
  knownInitialUrl: () => env.initial,
}));
vi.mock('@/lib/navigation', () => ({
  router: { push: env.push },
  switchTab: env.switchTab,
}));
vi.mock('@/lib/afterInteractions', () => ({
  InteractionManager: {
    runAfterInteractions: (fn: () => void) => {
      fn();
      return { cancel: () => undefined };
    },
  },
}));
vi.mock('@/lib/otaUpdate', () => ({
  checkForOtaUpdate: env.check,
  dismissOtaBanner: env.dismiss,
  restartIntoUpdate: (...a: unknown[]) => {
    env.restart(...a);
    return Promise.resolve(env.restartOk);
  },
  takeOtaResume: async () => env.resume,
  useOtaUpdate: () => ({ pending: env.pending, dismissed: env.dismissed }),
  watchOtaState: env.watch,
}));
vi.mock('@/lib/otaUpdatePolicy', () => ({
  isTabRoot: () => env.tabRoot,
  shouldShowOtaBanner: () => env.show,
}));
vi.mock('@/lib/promptQueue', () => ({ usePromptQueueClear: () => true }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));
vi.mock('@/lib/storeUpdate', () => ({ useStoreUpdate: () => ({ phase: { kind: 'none' } }) }));

const en = STRINGS_BY_LANGUAGE.en;

beforeEach(() => {
  env.show = true;
  env.reduce = false;
  env.restartOk = false;
  vi.clearAllMocks();
});

describe('OtaUpdateBanner', () => {
  it('shows the restart card, resumes the saved screen once and checks on launch', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { OtaUpdateBanner } = await import('@/components/OtaUpdateBanner');
    const m = await mount(<OtaUpdateBanner />);
    expect(m.text()).toContain(en.otaUpdates.bannerTitle);
    expect(m.text()).toContain(en.otaUpdates.bannerBody);
    expect(env.watch).toHaveBeenCalled();
    vi.advanceTimersByTime(4000);
    expect(env.check).toHaveBeenCalledWith('launch');
    vi.useRealTimers();
    await flushAll();
    expect(env.push).toHaveBeenCalledWith('/groups/g1');

    // Restart refused: the card stays and can be tried again.
    await m.press(en.otaUpdates.bannerRestartA11y);
    expect(env.restart).toHaveBeenCalledTimes(1);
    await m.press(en.otaUpdates.bannerRestartA11y);
    expect(env.restart).toHaveBeenCalledTimes(2);

    await m.press(en.otaUpdates.bannerDismiss);
    expect(env.dismiss).toHaveBeenCalled();
    await m.unmount();
  });

  it('a successful restart keeps the button busy; reduced motion; hidden when not showing', async () => {
    env.restartOk = true;
    env.reduce = true;
    const { OtaUpdateBanner } = await import('@/components/OtaUpdateBanner');
    const m = await mount(<OtaUpdateBanner />);
    await m.press(en.otaUpdates.bannerRestartA11y);
    await m.press(en.otaUpdates.bannerRestartA11y);
    expect(env.restart).toHaveBeenCalledTimes(1);
    expect(m.byLabel(en.otaUpdates.bannerRestartA11y)?.getAttribute('aria-disabled')).toBe('true');
    await m.unmount();

    env.show = false;
    const hidden = await mount(<OtaUpdateBanner />);
    expect(hidden.text()).toBe('');
    await hidden.unmount();
  });
});

describe('OtaUpdateBanner resume to a tab', () => {
  it('switches to a tab root instead of pushing', async () => {
    vi.resetModules();
    env.tabRoot = true;
    env.resume = '/(tabs)/friends';
    const { OtaUpdateBanner } = await import('@/components/OtaUpdateBanner');
    const m = await mount(<OtaUpdateBanner />);
    await flushAll();
    expect(env.switchTab).toHaveBeenCalledWith('/(tabs)/friends');
    await m.unmount();
  });

  it('a launch link wins over the saved screen', async () => {
    vi.resetModules();
    env.initial = 'waves://join/x';
    const { OtaUpdateBanner } = await import('@/components/OtaUpdateBanner');
    const m = await mount(<OtaUpdateBanner />);
    await flushAll();
    expect(env.switchTab).not.toHaveBeenCalled();
    expect(env.push).not.toHaveBeenCalled();
    await m.unmount();
  });
});
