import { describe, expect, it, vi } from 'vitest';

import { AppTabBar } from '@/components/AppTabBar';
import { html } from './render';

const route = vi.hoisted(() => ({
  segments: ['sign-in'] as string[],
  session: null as null | { user: { id: string } },
}));
vi.mock('expo-router', () => ({
  useSegments: () => route.segments,
  useGlobalSearchParams: () => ({}),
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: route.session }),
  useViewerId: () => route.session?.user.id ?? null,
}));
vi.mock('@/data/hooks', () => ({
  useCaptures: () => ({ data: [] }),
  useVoiceAgentStatus: () => ({}),
}));
vi.mock('@/data/companyEntries', () => ({ useCompanySuspended: () => false }));
vi.mock('@/lib/companyPending', () => ({ usePendingCount: () => 0 }));
vi.mock('@/lib/useCompanyTab', () => ({
  useViewerCompanyIds: () => [],
  useViewerRole: () => null,
}));
vi.mock('@/lib/useHouseholdMode', () => ({ useHouseholdMode: () => false }));
vi.mock('@/lib/tabBarSuppress', () => ({ useTabBarSuppressed: () => false }));
vi.mock('@/lib/fabOverride', () => ({ useFabOverride: () => null }));
vi.mock('@/lib/useSpaces', () => ({ useFollowSpace: () => {} }));
vi.mock('@/lib/voiceWarmup', () => ({ useVoiceWarmup: () => {} }));
vi.mock('@/lib/voiceConsentStore', () => ({ useVoiceConsent: () => true }));
vi.mock('@/lib/calmScreens', () => ({ useCalmScreens: () => false }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));
vi.mock('@/lib/voice/mantaModel', () => ({
  preloadMantaModel: async () => undefined,
  warmMantaModel: () => undefined,
}));
vi.mock('@/components/voice/HoldVoiceHost', () => ({ HoldVoiceHost: () => null }));
vi.mock('@/lib/navigation', () => ({
  router: { push: vi.fn() },
  backOrHome: vi.fn(),
  runBarMove: vi.fn(),
  setBackOverride: vi.fn(),
  setSettingsSpace: vi.fn(),
  switchTab: vi.fn(),
}));

describe('AppTabBar', () => {
  it('stays off signed-out routes', () => {
    route.segments = ['sign-in'];
    route.session = null;
    expect(html(<AppTabBar />)).toBe('');
  });

  it('shows navigation destinations on the signed-in home route', () => {
    route.segments = ['(tabs)', 'index'];
    route.session = { user: { id: 'u1' } };
    const out = html(<AppTabBar />);
    expect(out).toMatch(/Home|Groups|Friends|Review/);
  });
});
