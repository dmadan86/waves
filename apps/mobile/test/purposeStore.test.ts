// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const s = vi.hoisted(() => ({
  companies: [] as string[],
  remote: {} as Record<string, unknown>,
  writes: [] as Record<string, unknown>[],
  viewer: 'u1',
  disk: new Map<string, string>(),
}));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => s.disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void s.disk.set(k, v),
  },
}));
vi.mock('@/data/hooks', () => ({ useAllGroupMembers: () => [], useGroups: () => ({ data: [] }) }));
vi.mock('@/data/types', () => ({ isViewer: () => false }));
vi.mock('@/sync', () => ({ useSync: () => ({}) }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => s.viewer }));
vi.mock('@/lib/useCompanyTab', () => ({ useViewerCompanyIds: () => s.companies }));
vi.mock('@/lib/uiPrefsStore', () => ({
  readUiPrefs: async () => s.remote,
  patchUiPrefs: (_id: string, change: (p: Record<string, unknown>) => Record<string, unknown>) => {
    s.remote = change(s.remote);
    s.writes.push(s.remote);
  },
}));

const { PurposeSync, usePurposes, useShowBusiness } = await import('../src/lib/purposeStore');

const probe = {} as {
  seen: { picks: readonly string[]; answered: boolean; business: boolean };
  setPicks: ReturnType<typeof usePurposes>['setPicks'];
};
function Probe() {
  const p = usePurposes();
  const business = useShowBusiness();
  Object.assign(probe, {
    setPicks: p.setPicks,
    seen: { picks: p.picks, answered: p.answered, business },
  });
  return null;
}
async function open(viewer: string) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  s.viewer = viewer;
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(createElement('div', null, createElement(PurposeSync), createElement(Probe)));
  });
  await act(async () => new Promise((r) => setTimeout(r, 5)));
  return root;
}

describe('purposeStore', () => {
  beforeEach(() => {
    s.companies = [];
    s.remote = {};
    s.writes = [];
    s.disk.clear();
  });

  it('hides business until the person picks work, and saves the pick to the account', async () => {
    const root = await open('a');
    expect(probe.seen).toEqual({ picks: [], answered: false, business: false });
    await act(async () => probe.setPicks(['trip', 'work']));
    expect(probe.seen).toEqual({ picks: ['trip', 'work'], answered: true, business: true });
    expect(s.remote).toMatchObject({ intent: ['trip', 'work'] });
    await act(async () => probe.setPicks(['trip']));
    expect(probe.seen.business).toBe(false);
    await act(async () => root.unmount());
  });

  it('always shows business to somebody already in one', async () => {
    s.companies = ['co'];
    const root = await open('b');
    expect(probe.seen.business).toBe(true);
    await act(async () => root.unmount());
  });

  it('takes a newer answer from the account, kept beside other preferences', async () => {
    s.remote = { dollarMeans: 'USD', intent: ['work'], intentAt: 50 };
    const root = await open('c');
    expect(probe.seen).toEqual({ picks: ['work'], answered: true, business: true });
    expect(s.writes).toEqual([]);
    await act(async () => root.unmount());
  });

  it('sends an answer that was saved offline', async () => {
    s.disk.set('waves.purposes:d', JSON.stringify({ picks: ['own'], at: 90 }));
    s.remote = { intent: ['work'], intentAt: 50 };
    const root = await open('d');
    expect(probe.seen.picks).toEqual(['own']);
    expect(s.remote).toMatchObject({ intent: ['own'], intentAt: 90 });
    await act(async () => root.unmount());
  });
});
