import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { StalledSyncBanner, SyncBanner, SyncStatusIcon } from '@/components/SyncBanner';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as H from './covC-harness';
import { html, text } from './render';

const en = STRINGS_BY_LANGUAGE.en;
/** Markup with the entities `renderToString` writes for quotes turned back. */
const markup = (node: ReactElement) =>
  html(node)
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  status: 'idle',
  queue: [] as { groupId: string; clientMutationId: string }[],
  rejected: [] as { groupId: string; code: string; clientMutationId: string }[],
  twoStep: [] as string[],
  confirm: true,
  calls: [] as string[],
  pref: 'wifi',
  reduce: false,
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  pendingMutations: (q: unknown[]) => q,
}));
vi.mock('@/sync', () => ({
  SyncStatus: {
    Idle: 'idle',
    Syncing: 'syncing',
    Offline: 'offline',
    Error: 'error',
    Metered: 'metered',
  },
  useSync: () => ({
    status: s.status,
    queue: s.queue,
    rejected: s.rejected,
    twoStepRequired: s.twoStep,
    retry: async (id: string) => s.calls.push(`retry:${id}`),
    discard: async (id: string) => s.calls.push(`discard:${id}`),
    mirror: { tables: { groups: { g1: { name: 'Acme' } } } },
  }),
}));
vi.mock('@/lib/syncNetwork', () => ({
  SyncNetworkPreference: { Cellular: 'cellular', Wifi: 'wifi' },
  useSyncNetwork: () => ({ preference: s.pref }),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => s.reduce }));
vi.mock('@/lib/dialog', () => ({ useDialog: () => ({ confirm: async () => s.confirm }) }));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: string) => s.calls.push(p) } }));

const q = (groupId: string) => ({ groupId, clientMutationId: `c-${groupId}` });

describe('SyncBanner', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, {
      status: 'idle',
      queue: [],
      rejected: [],
      twoStep: [],
      confirm: true,
      calls: [],
      pref: 'wifi',
      reduce: false,
    });
  });

  it('renders nothing when all is sent', () => {
    expect(text(<SyncBanner />)).toBe('');
    expect(html(<SyncStatusIcon />)).toBe('');
    expect(text(<StalledSyncBanner groupId="g1" />)).toBe('');
  });

  it('asks for two-step verification by company name or generically', async () => {
    s.twoStep = ['g1'];
    expect(text(<SyncBanner groupId="g1" />)).toContain('Acme');
    await H.fire();
    expect(s.calls).toContain('/settings/two-step');
    s.twoStep = ['g9'];
    expect(text(<SyncBanner />).length).toBeGreaterThan(0);
    expect(text(<StalledSyncBanner groupId="g9" />).length).toBeGreaterThan(0);
  });

  it('shows a refused change with retry and discard', async () => {
    for (const code of ['CONFLICT', 'ADMIN_ONLY', 'PHONE_COUNTRY_CODE', 'WHATEVER']) {
      H.reset();
      s.rejected = [{ groupId: 'g1', code, clientMutationId: 'm1' }];
      expect(text(<SyncBanner groupId="g1" />).length).toBeGreaterThan(0);
      await H.fire();
    }
    expect(s.calls).toContain('discard:m1');
    s.confirm = false;
    H.reset();
    text(<SyncBanner />);
    await H.fire();
  });

  it('shows the plain offline, error, metered and syncing lines', () => {
    for (const status of ['offline', 'error', 'metered', 'idle']) {
      s.status = status;
      s.queue = [q('g1')];
      expect(text(<SyncBanner groupId="g1" />).length).toBeGreaterThan(0);
      s.queue = [];
      text(<SyncBanner />);
    }
    s.status = 'metered';
    s.queue = [q('g1')];
    s.pref = 'cellular';
    expect(text(<SyncBanner />).length).toBeGreaterThan(0);
  });

  it('picks the status icon for each state and opens the detail sheet', async () => {
    const expected: Record<string, string> = {
      offline: en.misc.offlineSaved,
      error: en.misc.cantReachServerIdle,
      metered: en.sync.waitingWifi,
      syncing: en.misc.syncingCount.other.replace('{n}', '0'),
    };
    for (const [status, label] of Object.entries(expected)) {
      H.reset();
      s.status = status;
      // The header glyph is an icon with no text: its label is what says which.
      expect(markup(<SyncStatusIcon onBrand />)).toContain(`aria-label="${label}"`);
      await H.runEffects();
    }
    s.status = 'idle';
    s.queue = [q('g1')];
    // Queued in another group only: this group's glyph has nothing to report.
    expect(html(<SyncStatusIcon groupId="g2" ink="#000" />)).toBe('');
    s.rejected = [{ groupId: 'g1', code: 'X', clientMutationId: 'm' }];
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    text(<SyncStatusIcon groupId="g1" />);
    await H.fire();
  });
});
