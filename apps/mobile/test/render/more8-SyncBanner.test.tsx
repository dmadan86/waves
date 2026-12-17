import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SyncStatusIcon } from '@/components/SyncBanner';
import { html } from './render';

const sync = vi.hoisted(() => ({
  status: 'offline',
  queue: [] as unknown[],
  rejected: [] as unknown[],
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline', Error: 'error', Metered: 'metered', Syncing: 'syncing' },
  useSync: () => ({ ...sync, twoStepRequired: [] }),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => true }));

describe('SyncStatusIcon', () => {
  beforeEach(() => {
    sync.status = 'offline';
    sync.queue = [];
    sync.rejected = [];
  });

  it('shows the offline saved state', () => {
    expect(html(<SyncStatusIcon />)).toContain('Offline — everything here is saved on this phone');
  });

  it('stays quiet when online with an empty queue', () => {
    sync.status = 'idle';
    expect(html(<SyncStatusIcon />)).toBe('');
  });
});
