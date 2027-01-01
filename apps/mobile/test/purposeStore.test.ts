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
  gate: Promise.resolve() as Promise<void>,
  foreground: [] as ((state: string) => void)[],
}));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_: string, fn: (state: string) => void) => {
      s.foreground.push(fn);
      return { remove: () => undefined };
    },
  },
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
vi.mock('@/lib/useCompanyTab', () => ({ useViewerInCompany: () => s.companies.length > 0 }));
vi.mock('@/lib/uiPrefsStore', () => ({
  readUiPrefs: async () => {
    await s.gate;
    return s.remote;
  },
  patchUiPrefs: (_id: string, change: (p: Record<string, unknown>) => Record<string, unknown>) => {
    s.remote = change(s.remote);
    s.writes.push(s.remote);
  },
}));

const { PurposeSync, usePurposes, useShowBusiness } = await import('../src/lib/purposeStore');

const probe = {} as {
  seen: { picks: readonly string[]; answered: boolean; business: boolean };
  setPicks: ReturnType<typeof usePurposes>['setPicks'];
  skip: () => void;
  ready: boolean;
};
function Probe() {
  const p = usePurposes();
  const business = useShowBusiness();
  Object.assign(probe, {
    setPicks: p.setPicks,
    skip: p.skip,
    ready: p.ready,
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
    s.gate = Promise.resolve();
    s.foreground = [];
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

  it('is not ready to edit, and a skip replaces nothing, until the account was read', async () => {
    let release = (): void => undefined;
    s.gate = new Promise((r) => (release = r));
    s.remote = { intent: ['work', 'trip'], intentAt: 50 };
    const root = await open('e');
    expect(probe.ready).toBe(false);
    await act(async () => probe.skip());
    await act(async () => {
      release();
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(probe.ready).toBe(true);
    expect(probe.seen.picks).toEqual(['work', 'trip']);
    expect(s.remote).toMatchObject({ intent: ['work', 'trip'], intentAt: 50 });
    await act(async () => root.unmount());
  });

  it('sends an unsent answer when the app comes back to the front', async () => {
    const root = await open('f');
    await act(async () => probe.setPicks(['own']));
    s.remote = {};
    await act(async () => {
      s.foreground.forEach((fn) => fn('active'));
      await new Promise((r) => setTimeout(r, 5));
    });
    expect(s.remote).toMatchObject({ intent: ['own'] });
    await act(async () => root.unmount());
  });

  it('keeps a newer answer another device saved', async () => {
    const root = await open('g');
    s.remote = { intent: ['flat'], intentAt: Date.now() + 60_000 };
    await act(async () => probe.setPicks(['own']));
    expect(s.remote).toMatchObject({ intent: ['flat'] });
    await act(async () => root.unmount());
  });
});
