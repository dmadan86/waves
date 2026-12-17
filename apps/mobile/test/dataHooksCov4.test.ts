import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MutationKind, SyncTable } from '@waves/core';
import {
  groupRow,
  mirrorOf,
  queueOf,
  render,
  resetHarness,
  resetSync,
  sync,
} from './support/hookHarness';

vi.mock('@/lib/events', () => ({ track: vi.fn(), trackFeature: vi.fn() }));
vi.mock('react', async () => {
  const h = await import('./support/hookHarness');
  return { ...h.fakeReact, default: h.fakeReact };
});
vi.mock(
  '@tanstack/react-query',
  async () => (await import('./support/hookHarness')).fakeReactQuery,
);
vi.mock('@/sync', async () => (await import('./support/hookHarness')).fakeSync);
vi.mock('@/lib/smsDraftStore', async () =>
  (await import('./support/memoryDraftStore')).memoryDraftStoreModule(),
);
vi.mock('@/lib/companiesEnabled', async () => ({
  COMPANIES_ENABLED: true,
  ...(await import('../src/lib/companiesGate')),
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'id-fixed' }));
vi.mock('@/i18n', () => ({ deviceCountry: () => 'IN' }));
const auth = vi.hoisted(() => ({
  value: { session: { user: { id: 'owner' } }, profile: { id: 'viewer', country_code: 'IN' } },
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => auth.value,
  useViewerId: () => auth.value.session?.user?.id ?? null,
}));
vi.mock('@/lib/observability', () => ({ reportHandled: vi.fn() }));
vi.mock('@/lib/backend', () => ({
  backend: { channel: vi.fn(), removeChannel: vi.fn(), rpc: vi.fn() },
}));
vi.mock('@/data/api', () => ({
  createGroup: vi.fn(),
  deleteGroup: vi.fn(),
  fetchBalances: vi.fn(async () => []),
  fetchExpenseVersions: vi.fn(async () => []),
  fetchItemClaims: vi.fn(async () => []),
  fetchOpenReceipts: vi.fn(async () => []),
  fetchReceipt: vi.fn(async () => null),
  fetchMemberClaims: vi.fn(async () => []),
  decideMemberClaim: vi.fn(),
  recordSettlement: vi.fn(),
  leaveGroup: vi.fn(),
  updateGroup: vi.fn(),
  updateMember: vi.fn(),
  setMemberRole: vi.fn(),
  removeExpenseReceipt: vi.fn(),
}));
vi.mock('@/lib/storage', () => ({ putImage: vi.fn(), removeRestrictedImage: vi.fn() }));
vi.mock('@/lib/image', () => ({ pickAlbumPhoto: vi.fn() }));

const hooks = await import('../src/data/hooks');

describe('group read hook branches', () => {
  beforeEach(() => {
    resetHarness();
    resetSync();
    sync.mirror = mirrorOf({
      [SyncTable.Groups]: [
        groupRow('live'),
        groupRow('archived', { archived_at: '2026-02-01' }),
        groupRow('deleted', { deleted_at: '2026-02-02' }),
      ],
    });
  });
  it('shows only live groups and keeps archived groups in their own read', () => {
    expect(render(() => hooks.useGroups()).data.map((g) => g.id)).toEqual(['live']);
    expect(render(() => hooks.useArchivedGroups()).data.map((g) => g.id)).toEqual(['archived']);
  });
  it('includes a group created offline from the pending mutation queue', () => {
    sync.queue = queueOf({
      id: 'new-group',
      kind: MutationKind.GroupCreate,
      scope: 'new-group',
      payload: { name: 'Goa', currency: 'INR' },
    });
    expect(render(() => hooks.useGroups()).data.map((g) => g.id)).toContain('new-group');
  });
});
