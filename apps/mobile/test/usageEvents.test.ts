/**
 * Usage analytics (`screen_viewed`, `feature_used`): exactly which event and
 * props leave the phone, and that nothing else (an id, amount or text) does.
 *
 * `trackFeature` is exercised through the real `events.send` with only the
 * network (`backend.rpc`) mocked, so the assertion is on the RPC payload. The
 * screen rules run through `screenViewTracker` on fake timers. The call sites
 * are pinned by source: each one calls `trackFeature('<word>')` once, with a
 * literal word and no other argument, so no record data can be passed in.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { track, trackFeature } from '../src/lib/events';
import { FEATURES, MIN_VIEW_MS, screenViewTracker } from '../src/lib/eventsCore';

const h = vi.hoisted(() => ({ rpc: vi.fn(async () => ({ error: null })) }));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async () => '3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60',
    setItem: async () => {},
  },
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => '3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60' }));
vi.mock('@/lib/backend', () => ({ backend: { rpc: h.rpc }, backendConfigured: true }));
vi.mock('@/lib/buildIdentity', () => ({ buildIdentity: () => ({ version: '1.4.0' }) }));
vi.mock('@/lib/installReferrer', () => ({ installCampaign: async () => ({}) }));

const ID = '3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60';
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('feature_used on the wire', () => {
  beforeEach(() => h.rpc.mockClear());

  it.each(FEATURES)('%s sends feature_used with only { what }', async (what) => {
    trackFeature(what);
    await flush();
    expect(h.rpc).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledWith('waves_track_event', {
      p_install_id: ID,
      p_name: 'feature_used',
      p_platform: 'android',
      p_app_version: '1.4.0',
      p_props: { what },
    });
  });

  it('strips anything else a caller smuggles in', async () => {
    track('feature_used', {
      what: 'settle_up',
      amount: '500',
      name: 'Priya',
      screen: 'group/3f2b8c1e-5d4a-4e7b-9c6a-1b2c3d4e5f60',
    } as never);
    await flush();
    expect((h.rpc.mock.calls[0] as unknown[])[1]).toMatchObject({ p_props: { what: 'settle_up' } });
  });

  it('screen_viewed sends a template and the previous one, nothing more', async () => {
    track('screen_viewed', { screen: 'group/[id]/settings', from: 'friends' });
    await flush();
    expect(h.rpc).toHaveBeenCalledWith('waves_track_event', {
      p_install_id: ID,
      p_name: 'screen_viewed',
      p_platform: 'android',
      p_app_version: '1.4.0',
      p_props: { screen: 'group/[id]/settings', from: 'friends' },
    });
  });
});

describe('screen_viewed rules', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup() {
    const emit = vi.fn();
    const show = screenViewTracker(emit, (fn, ms) => {
      const t = setTimeout(fn, ms);
      return () => clearTimeout(t);
    });
    return { emit, show };
  }

  it('sends the first screen with no from, then the next with from', () => {
    const { emit, show } = setup();
    show('index');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    show('friends');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    expect(emit.mock.calls).toEqual([
      [{ screen: 'index' }],
      [{ screen: 'friends', from: 'index' }],
    ]);
  });

  it('drops a view shorter than a second', () => {
    const { emit, show } = setup();
    show('index');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    const cancel = show('redirect');
    vi.advanceTimersByTime(MIN_VIEW_MS - 1);
    cancel();
    show('friends');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    expect(emit.mock.calls.map((c) => c[0])).toEqual([
      { screen: 'index' },
      { screen: 'friends', from: 'index' },
    ]);
  });

  it('skips a duplicate of the last counted screen and a null screen', () => {
    const { emit, show } = setup();
    show('index');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    show('index');
    show(null);
    vi.advanceTimersByTime(MIN_VIEW_MS * 2);
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('only ever emits the keys screen and from', () => {
    const { emit, show } = setup();
    show('group/[id]');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    show('group/[id]/settings');
    vi.advanceTimersByTime(MIN_VIEW_MS);
    for (const [props] of emit.mock.calls) {
      expect(Object.keys(props).every((key) => key === 'screen' || key === 'from')).toBe(true);
    }
  });
});

describe('feature_used call sites', () => {
  const SRC = join(__dirname, '..', 'src');
  const SITES: Record<string, string> = {
    group_created: 'data/hooks.ts',
    expense_group: 'data/hooks.ts',
    settle_up: 'data/hooks.ts',
    budget_set: 'data/hooks.ts',
    expense_personal: 'app/personal/entry.tsx',
    expense_voice: 'app/voice-assistant.tsx',
    receipt_scan: 'data/api.ts',
    statement_import: 'app/captures/statement.tsx',
    ask_question: 'lib/ask/useAskChat.ts',
    export: 'lib/shareCsv.ts',
    space_switched: 'lib/useSpaces.ts',
  };

  /** Words sent through their own helper rather than `trackFeature`. */
  const OTHER_SITES: Record<string, [file: string, call: string]> = {
    watch_paired: ['lib/watch/bridge.tsx', "trackFeatureDaily('watch_paired')"],
    widget_tap: ['app/+native-intent.ts', 'm.trackWidgetTap(kind)'],
    review_prompt_shown: ['components/ReviewPromptHost.tsx', "trackFeature('review_prompt_shown')"],
    review_prompt_yes: ['components/ReviewPromptHost.tsx', "'review_prompt_yes'"],
    review_prompt_not_really: ['components/ReviewPromptHost.tsx', "'review_prompt_not_really'"],
    review_prompt_not_now: ['components/ReviewPromptHost.tsx', "'review_prompt_not_now'"],
  };

  it('every feature word has a site, and every site a word', () => {
    expect([...Object.keys(SITES), ...Object.keys(OTHER_SITES)].sort()).toEqual(
      [...FEATURES].sort(),
    );
  });

  it.each(Object.entries(OTHER_SITES))('%s is sent from its helper', (_what, [file, call]) => {
    expect(readFileSync(join(SRC, file), 'utf8')).toContain(call);
  });

  it.each(Object.entries(SITES))(
    '%s is sent from %s with a literal word and no data',
    (what, file) => {
      const source = readFileSync(join(SRC, file), 'utf8');
      expect(source).toContain("import { trackFeature } from '@/lib/events';");
      expect(source.match(new RegExp(`trackFeature\\('${what}'\\)`, 'g'))).not.toBeNull();
      // Every call in the file passes a plain quoted word: no variable, no record field.
      for (const call of source.match(/trackFeature\([^)]*\)/g) ?? []) {
        expect(call).toMatch(/^trackFeature\('[a-z_]+'\)$/);
      }
    },
  );

  it('nothing sends feature_used or screen_viewed except trackFeature and the hook', () => {
    const files = [
      'data/hooks.ts',
      'app/voice-assistant.tsx',
      'lib/ask/useAskChat.ts',
      'app/_layout.tsx',
    ];
    for (const file of files) {
      expect(readFileSync(join(SRC, file), 'utf8')).not.toMatch(
        /track\('(feature_used|screen_viewed)'/,
      );
    }
  });
});
