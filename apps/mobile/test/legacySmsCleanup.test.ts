/**
 * The bank-message reader is gone; its leftovers are cleared. Only drafts made
 * from a bank message are dismissed — statement and typed drafts stay.
 */

import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { removeItem: vi.fn(async () => {}) },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@/lib/smsDraftStore', async () =>
  (await import('./support/memoryDraftStore')).memoryDraftStoreModule(),
);

const { dropLegacySmsDrafts } = await import('@/lib/legacySmsCleanup');
const { smsDrafts } = await import('@/lib/smsDraftStore');

const OWNER = 'user-1';
const row = (id: string, parsed: unknown) =>
  ({ id, owner_user_id: OWNER, created_at: '2026-12-01T00:00:00.000Z', parsed }) as never;

describe('dropLegacySmsDrafts', () => {
  it('dismisses open bank-message drafts and keeps statement drafts', async () => {
    await smsDrafts.put(OWNER, row('a', { source: 'sms' }));
    await smsDrafts.put(OWNER, row('b', { source: 'statement' }));

    await dropLegacySmsDrafts(OWNER);

    expect(smsDrafts.openDrafts(OWNER).map((r) => r.id)).toEqual(['b']);
  });
});
