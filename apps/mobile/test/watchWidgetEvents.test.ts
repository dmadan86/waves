/**
 * Watch and widget usage events: `watch_paired` leaves the phone at most once a
 * local day per install, and a widget tap is counted once with only its kind.
 *
 * Storage is a stateful in-memory mock and only the network (`backend.rpc`) is
 * faked, so the assertions are on what actually reaches the server.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WIDGET_TAP_REPEAT_MS, widgetTapGate, widgetTapKind } from '../src/lib/captureSource';

const h = vi.hoisted(() => ({
  rpc: vi.fn(async (..._args: unknown[]) => ({ error: null as unknown })),
  store: new Map<string, string>(),
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => h.store.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      h.store.set(key, value);
    },
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => '3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60' }));
vi.mock('@/lib/backend', () => ({ backend: { rpc: h.rpc }, backendConfigured: true }));
vi.mock('@/lib/buildIdentity', () => ({ buildIdentity: () => ({ version: '1.4.0' }) }));
vi.mock('@/lib/installReferrer', () => ({ installCampaign: async () => ({}) }));

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
const DAY1 = new Date(2026, 11, 10, 9, 0).getTime();
const DAY1_LATE = new Date(2026, 11, 10, 23, 30).getTime();
const DAY2 = new Date(2026, 11, 11, 0, 30).getTime();

/** A fresh copy of the events module, so its in-process memory starts empty. */
async function events() {
  vi.resetModules();
  return import('../src/lib/events');
}

const pairedCalls = () =>
  h.rpc.mock.calls.filter(
    (c) => (c[1] as { p_props?: { what?: string } }).p_props?.what === 'watch_paired',
  );

describe('watch_paired once a day', () => {
  beforeEach(() => {
    h.rpc.mockReset();
    h.rpc.mockImplementation(async () => ({ error: null }));
    h.store.clear();
  });

  it('sends one event however often the watch speaks in a day', async () => {
    const { trackFeatureDaily } = await events();
    trackFeatureDaily('watch_paired', DAY1);
    trackFeatureDaily('watch_paired', DAY1);
    await flush();
    trackFeatureDaily('watch_paired', DAY1_LATE);
    await flush();
    expect(pairedCalls()).toHaveLength(1);
    expect(h.rpc).toHaveBeenCalledWith('waves_track_event', {
      p_install_id: '3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60',
      p_name: 'feature_used',
      p_platform: 'ios',
      p_app_version: '1.4.0',
      p_props: { what: 'watch_paired' },
    });
  });

  it('remembers the day across app restarts, and sends again the next day', async () => {
    (await events()).trackFeatureDaily('watch_paired', DAY1);
    await flush();
    // A new process: memory is empty, the stored day marker is not.
    (await events()).trackFeatureDaily('watch_paired', DAY1_LATE);
    await flush();
    expect(pairedCalls()).toHaveLength(1);
    (await events()).trackFeatureDaily('watch_paired', DAY2);
    await flush();
    expect(pairedCalls()).toHaveLength(2);
  });

  it('tries again the same day when the server did not take it', async () => {
    const { trackFeatureDaily } = await events();
    h.rpc.mockImplementationOnce(async () => ({ error: { message: 'offline' } }));
    trackFeatureDaily('watch_paired', DAY1);
    await flush();
    trackFeatureDaily('watch_paired', DAY1);
    await flush();
    expect(pairedCalls()).toHaveLength(2);
    trackFeatureDaily('watch_paired', DAY1);
    await flush();
    expect(pairedCalls()).toHaveLength(2);
  });
});

describe('widget_tap', () => {
  beforeEach(() => h.rpc.mockClear());

  it('sends the kind and nothing else', async () => {
    (await events()).trackWidgetTap('speak');
    await flush();
    expect((h.rpc.mock.calls[0] as unknown[])[1]).toMatchObject({
      p_name: 'feature_used',
      p_props: { what: 'widget_tap', kind: 'speak' },
    });
  });

  it('reads the kind from a widget link, and ignores any other link', () => {
    const kind = (link: string) => widgetTapKind(new URL(link, 'waves://app'));
    expect(kind('waves:///voice?src=widget')).toBe('speak');
    expect(kind('waves://voice?src=widget')).toBe('speak');
    expect(kind('waves:///capture?scan=1765400000000&src=widget')).toBe('scan');
    expect(kind('https://app.wavs.co.in/capture?scan=abc&src=widget')).toBe('scan');
    expect(kind('waves:///capture?gallery=1&src=widget')).toBe('gallery');
    expect(kind('waves:///capture?src=widget')).toBe('capture');
    expect(kind('waves:///somewhere?src=widget')).toBe('other');
    expect(kind('waves:///voice')).toBeNull();
    expect(kind('waves:///voice?src=web')).toBeNull();
  });

  it("counts Android's camera-return echo of a scan once, but every Speak tap", () => {
    const isNew = widgetTapGate();
    const scan = 'waves:///capture?scan=1&src=widget';
    expect(isNew(scan, 'scan', 0)).toBe(true);
    expect(isNew(scan, 'scan', 60_000)).toBe(false);
    expect(isNew(scan, 'scan', WIDGET_TAP_REPEAT_MS + 1)).toBe(true);
    const speak = 'waves:///voice?src=widget';
    expect(isNew(speak, 'speak', 0)).toBe(true);
    expect(isNew(speak, 'speak', 1)).toBe(true);
  });
});
