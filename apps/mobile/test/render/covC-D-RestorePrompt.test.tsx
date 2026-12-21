import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useRestoreOffer } from '@/components/RestorePrompt';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));

const s = vi.hoisted(() => ({
  session: { user: { id: 'u1' } } as unknown,
  guest: false,
  records: [] as unknown[],
  exists: true as unknown,
  pending: false,
  tokens: { a: 1 } as unknown,
  calls: [] as string[],
  dismissFails: false,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: s.session, isGuest: s.guest }) }));
vi.mock('@/lib/backup/settings', () => ({
  armRestorePending: async () => {
    s.calls.push('arm');
    return true;
  },
  loadRestorePending: async () => s.pending,
  loadRestorePromptDismissed: async () => false,
  markRestorePromptDismissed: async () => {
    s.calls.push('dismiss');
    if (s.dismissFails) throw new Error('x');
  },
}));
vi.mock('@/lib/backup/coupleBridge', () => ({
  coupleBridge: { count: () => 0, formerCount: () => 0 },
}));
vi.mock('@/lib/backup/engine', () => ({
  PRIMARY_PROVIDER: 'drive',
  backupExists: async () => {
    s.calls.push('exists');
    if (s.exists instanceof Error) throw s.exists;
    return s.exists;
  },
}));
vi.mock('@/lib/cloud/providers', () => ({
  providerFor: () => ({ isConfigured: () => true, ambient: () => null }),
}));
vi.mock('@/lib/cloud/tokens', () => ({ loadTokens: async () => s.tokens }));
vi.mock('@/data/personal', () => ({ usePersonalRecords: () => s.records }));
vi.mock('@/sync', () => ({
  useSync: () => ({ hydrated: true, status: 'idle', hasSynced: true }),
}));
vi.mock('@/e2ee/runtime', () => ({ useE2eeReady: () => true }));

const seen: { last: ReturnType<typeof useRestoreOffer> | null } = { last: null };
function Probe({ onOffer = (o: ReturnType<typeof useRestoreOffer>) => (seen.last = o) }) {
  const offer = useRestoreOffer();
  onOffer(offer);
  return <>{offer.wants ? 'wants' : 'quiet'}</>;
}

describe('useRestoreOffer', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, {
      session: { user: { id: 'u1' } },
      guest: false,
      records: [],
      exists: true,
      pending: false,
      tokens: { a: 1 },
      calls: [],
      dismissFails: false,
    });
  });

  it('stays quiet before the account reads land', async () => {
    expect(text(<Probe />)).toBe('quiet');
    await H.runEffects();
    seen.last!.dismiss();
  });

  it('offers a restore once a backup is found for a fresh account', async () => {
    let nulls = 0;
    H.stateRules.push((init) =>
      init === null
        ? ++nulls === 1
          ? { owner: 'u1', dismissed: false, linked: true, restorePending: false }
          : 'u1'
        : H.NONE,
    );
    expect(text(<Probe />)).toBe('wants');
    await H.runEffects();
    expect(s.calls).toContain('arm');
    s.dismissFails = true;
    seen.last!.dismiss();
  });

  it('looks for a backup and tolerates a failing lookup', async () => {
    H.stateRules.push((init) =>
      init === null
        ? { owner: 'u1', dismissed: false, linked: true, restorePending: true }
        : H.NONE,
    );
    expect(text(<Probe />)).toBe('quiet');
    await H.runEffects();
    expect(s.calls).toContain('exists');
    H.reset();
    s.exists = new Error('net');
    s.tokens = null;
    H.stateRules.push((init) =>
      init === null
        ? { owner: 'u1', dismissed: false, linked: true, restorePending: true }
        : H.NONE,
    );
    text(<Probe />);
    await H.runEffects();
  });
});
