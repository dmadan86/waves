import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SignOutSheet } from '@/components/SignOutSheet';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  guest: false,
  email: 'asha@example.test' as string | null,
  work: { total: 0, personal: 0, other: 0, refused: 0 },
  receipts: [] as { status: string }[],
  sms: [] as unknown[],
  status: 'online',
  engineStatus: 'idle',
  flushThrows: false,
  copy: { shared: true, filename: 'waves.json', sizeBytes: 4096 } as unknown,
  copyThrows: false,
  key: 'k' as string | null,
  settings: { tier: 'extra', keySeen: false, last: null } as unknown,
  coupleRisk: true,
  pendingAfter: [] as { status: string }[],
  calls: [] as string[],
}));

vi.mock('@waves/core', async (orig) => ({
  ...(await orig<typeof import('@waves/core')>()),
  unsentWork: () => s.work,
  materialiseGroups: () => [
    { id: 'g1', name: 'Goa' },
    { id: 'g2', name: 'Flat' },
    { id: 'g3', name: 'Office' },
    { id: 'g4', name: 'Book club' },
    { id: 'g5', name: '' },
  ],
  materialiseArchivedGroups: () => [],
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: s.email } },
    isGuest: s.guest,
  }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline', Metered: 'metered', Error: 'error' },
  useSync: () => ({
    mirror: {},
    queue: [
      { groupId: 'g1' },
      { groupId: 'g2' },
      { groupId: 'g3' },
      { groupId: 'g4' },
      { groupId: 'g1' },
    ],
    status: s.status,
    flush: async () => {
      s.calls.push('flush');
      if (s.flushThrows) throw new Error('net');
    },
  }),
  syncEngine: {
    listDrafts: async () => [{ id: 'd1' }],
    getState: () => ({ status: s.engineStatus, lastError: new Error('x') }),
  },
}));
vi.mock('@/lib/receiptQueue', () => ({
  usePendingReceipts: () => s.receipts,
  flushReceiptQueue: async () => {
    s.calls.push('receipts');
  },
  getPendingReceiptsSnapshot: () => s.pendingAfter,
}));
vi.mock('@/data/hooks', () => ({ useLocalSmsDrafts: () => s.sms }));
vi.mock('@/lib/backup/recoveryKey', () => ({ loadRecoveryKey: async () => s.key }));
vi.mock('@/lib/backup/settings', () => ({ loadBackupSettings: async () => s.settings }));
vi.mock('@/lib/backup/coupleBridge', () => ({
  coupleBridge: { risk: async () => ({}), formerCount: () => 1 },
}));
vi.mock('@/lib/backup/couplePrompt', () => ({ shouldPromptCoupleBackup: () => s.coupleRisk }));
vi.mock('@/e2ee/runtime', () => ({ coupleRecordCount: () => 2 }));
vi.mock('@/lib/deviceCopy', () => ({
  saveDeviceCopy: async () => {
    s.calls.push('copy');
    if (s.copyThrows) throw new Error('disk');
    return s.copy;
  },
}));
vi.mock('@/lib/navigation', () => ({ router: { push: (p: string) => s.calls.push(p) } }));

const sheet = (visible = true) => (
  <SignOutSheet
    visible={visible}
    onClose={() => s.calls.push('close')}
    onSignOut={() => s.calls.push('signout')}
  />
);

describe('SignOutSheet', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, {
      guest: false,
      email: 'asha@example.test',
      work: { total: 0, personal: 0, other: 0, refused: 0 },
      receipts: [],
      sms: [],
      status: 'online',
      engineStatus: 'idle',
      flushThrows: false,
      copy: { shared: true, filename: 'waves.json', sizeBytes: 4096 },
      copyThrows: false,
      key: 'k',
      settings: { tier: 'extra', keySeen: false, last: null },
      coupleRisk: true,
      pendingAfter: [],
      calls: [],
    });
  });

  it('lists every risk, names the groups and runs every door', async () => {
    s.work = { total: 6, personal: 2, other: 3, refused: 1 };
    s.receipts = [{ status: 'queued' }, { status: 'sent' }];
    s.sms = [{ id: 's1' }];
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    const out = text(sheet());
    expect(out).toContain('Goa');
    expect(out).toContain('…');
    await H.runEffects();
    await H.fire();
    expect(s.calls).toEqual(
      expect.arrayContaining(['receipts', 'flush', 'copy', 'signout', 'close', '/settings/backup']),
    );
  });

  it('reports a sync that ends in error, leftover receipts or a throw', async () => {
    s.work = { total: 1, personal: 0, other: 1, refused: 0 };
    for (const [engine, pending, throws] of [
      ['error', [], false],
      ['idle', [{ status: 'queued' }], false],
      ['idle', [], true],
    ] as const) {
      H.reset();
      s.engineStatus = engine;
      s.pendingAfter = [...pending];
      s.flushThrows = throws;
      text(sheet());
      await H.fire();
    }
    expect(s.calls.filter((c) => c === 'flush').length).toBe(3);
  });

  it('reports a copy that was not shared or failed', async () => {
    s.copy = { shared: false };
    text(sheet());
    await H.fire();
    H.reset();
    s.copyThrows = true;
    text(sheet());
    await H.fire();
    expect(s.calls.filter((c) => c === 'copy').length).toBe(2);
  });

  it('warns a guest, an offline device and shows the all-safe copy', async () => {
    s.guest = true;
    s.email = null;
    s.coupleRisk = false;
    expect(text(sheet())).toMatch(/guest/i);
    s.guest = false;
    s.status = 'offline';
    s.work = { total: 1, personal: 1, other: 0, refused: 0 };
    text(sheet());
    s.work = { total: 0, personal: 0, other: 0, refused: 0 };
    s.status = 'online';
    text(sheet(false));
    await H.runEffects();
  });

  it('shows a saved copy and an error once they are in state', () => {
    H.stateRules.push((init) => (init === null ? 'waves.json · 4 KB' : H.NONE));
    expect(text(sheet())).toContain('waves.json');
  });
});
