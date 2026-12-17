import { beforeEach, describe, expect, it, vi } from 'vitest';

import { profileStore } from '../src/lib/voiceSpaceStore';

const storage = vi.hoisted(() => ({ getItem: vi.fn(), setItem: vi.fn() }));
vi.mock('@react-native-async-storage/async-storage', () => ({ default: storage }));
vi.mock('@waves/core', () => ({ rowsFor: () => [], SyncTable: {} }));
vi.mock('@/data/hooks', () => ({ useAllGroupMembers: () => [], useGroups: () => ({ data: [] }) }));
vi.mock('@/data/types', () => ({ isViewer: () => false }));
vi.mock('@/sync', () => ({ useSync: () => ({}) }));
vi.mock('@/lib/voiceSpace', () => ({ canAddInto: () => true }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => null }));
vi.mock('@/lib/uiPrefsStore', () => ({ patchUiPrefs: vi.fn(), readUiPrefs: vi.fn() }));
vi.mock('@/lib/voiceAdded', () => ({
  addVoice: vi.fn(),
  dropVoice: vi.fn(),
  EMPTY_VOICE_ADDED: { added: [], seen: [] },
  markSeen: vi.fn(),
  newVoiceIds: vi.fn(),
}));

describe('profileStore basic value semantics', () => {
  beforeEach(() => vi.clearAllMocks());
  it('returns the seed value and publishes local updates before a profile is loaded', () => {
    const store = profileStore('waves.test', { id: null, count: 0 });
    expect(store.get()).toEqual({ id: null, count: 0 });
    store.set({ id: 'space-1', count: 1 } as never);
    expect(store.get()).toEqual({ id: 'space-1', count: 1 });
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});
