import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { SignOutSheet } from '@/components/SignOutSheet';
import { personalScope } from '@waves/core';
import { html } from './render';

const auth = vi.hoisted(() => ({ guest: false }));
const syncState = vi.hoisted(() => ({ queue: [] as any[] }));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: 'asha@example.test' } },
    isGuest: auth.guest,
  }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline', Metered: 'metered' },
  useSync: () => ({ mirror: {}, queue: syncState.queue, status: 'online', flush: vi.fn() }),
}));
vi.mock('@/lib/receiptQueue', () => ({ usePendingReceipts: () => [] }));
vi.mock('@/data/hooks', () => ({ useLocalSmsDrafts: () => [] }));

describe('SignOutSheet', () => {
  it('shows the low risk copy when there is nothing unsent', () => {
    auth.guest = false;
    syncState.queue = [];
    const out = html(<SignOutSheet visible onClose={() => {}} onSignOut={() => {}} />);
    expect(out).toContain('asha@example.test');
    expect(out).toContain('Sign out?');
    expect(out).toContain('Every change on this device has reached your account.');
  });

  it('warns a guest that this account has no sign-in recovery', () => {
    auth.guest = true;
    const out = html(<SignOutSheet visible onClose={() => {}} onSignOut={() => {}} />);
    expect(out).toMatch(/guest|sign.in|account/i);
  });

  it('names personal changes that have not left the phone', () => {
    auth.guest = false;
    syncState.queue = [{ groupId: personalScope('u1'), seq: 1 }];
    const out = html(<SignOutSheet visible onClose={() => {}} onSignOut={() => {}} />);
    expect(out).toMatch(/personal|change/i);
    expect(out).toContain('not reached your account');
  });
});
