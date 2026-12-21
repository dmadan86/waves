// @vitest-environment happy-dom
import { AppState } from 'react-native';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useBackupReminder } from '@/components/BackupReminder';
import { cleanup, flush, mount, press } from './covA-dom';

const DAY = 86_400_000;
const s = vi.hoisted(() => ({
  session: null as null | { user: { id: string; created_at: string } },
  isGuest: false,
  records: [] as unknown[],
  sync: { hydrated: true, status: 'idle', hasSynced: true },
  settings: null as null | { last: { at: number } | null; frequency: string },
  answered: null as string | null,
  fail: false,
  saved: vi.fn(async (_o: string, _d: string) => undefined),
}));

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: s.session, isGuest: s.isGuest }) }));
vi.mock('@/lib/backup/engine', () => ({ PRIMARY_PROVIDER: 'gdrive' }));
vi.mock('@/lib/cloud/providers', () => ({ providerFor: () => ({ isConfigured: () => true }) }));
vi.mock('@/lib/backup/settings', () => ({
  loadBackupSettings: async () => {
    if (s.fail) throw new Error('x');
    return s.settings;
  },
  loadBackupReminderDay: async () => {
    if (s.fail) throw new Error('x');
    return s.answered;
  },
  saveBackupReminderDay: s.saved,
}));
vi.mock('@/data/personal', () => ({ usePersonalRecords: () => s.records }));
vi.mock('@/sync', () => ({ useSync: () => s.sync }));

function Probe() {
  const { wants, answer } = useBackupReminder();
  return (
    <button onClick={answer} aria-label="answer">
      {wants ? 'WANTS' : 'QUIET'}
    </button>
  );
}

afterEach(async () => {
  await cleanup();
  s.session = null;
  s.isGuest = false;
  s.records = [];
  s.sync = { hydrated: true, status: 'idle', hasSynced: true };
  s.settings = null;
  s.answered = null;
  s.fail = false;
  s.saved.mockClear();
});

const many = Array.from({ length: 200 }, (_, i) => ({ id: `r${i}` }));
const signedIn = () => {
  s.session = { user: { id: 'u1', created_at: new Date(Date.now() - 90 * DAY).toISOString() } };
  s.records = many;
};

describe('useBackupReminder', () => {
  it('stays quiet signed out', async () => {
    const m = await mount(<Probe />);
    await flush(5);
    expect(m.text()).toContain('QUIET');
  });

  it('asks a long-time user who never backed up, and answering silences it for today', async () => {
    signedIn();
    const m = await mount(<Probe />);
    await flush(5);
    expect(m.text()).toContain('WANTS');
    await press('answer');
    await flush(5);
    expect(m.text()).toContain('QUIET');
    expect(s.saved).toHaveBeenCalledWith('u1', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
  });

  it('stays quiet while the first sync is still running', async () => {
    signedIn();
    s.sync = { hydrated: true, status: 'syncing', hasSynced: false };
    const m = await mount(<Probe />);
    await flush(5);
    expect(m.text()).toContain('QUIET');
  });

  it('stays quiet after a recent backup, and reads again on resume', async () => {
    signedIn();
    s.settings = { last: { at: Date.now() - 1000 }, frequency: 'weekly' };
    const spy = vi.spyOn(AppState, 'addEventListener');
    const m = await mount(<Probe />);
    await flush(5);
    expect(m.text()).toContain('QUIET');
    const onChange = spy.mock.calls[0]?.[1] as ((st: string) => void) | undefined;
    s.settings = null;
    onChange?.('background');
    onChange?.('active');
    await flush(5);
    expect(m.text()).toContain('WANTS');
    spy.mockRestore();
  });

  it('treats unreadable settings as never backed up', async () => {
    signedIn();
    s.fail = true;
    const m = await mount(<Probe />);
    await flush(5);
    expect(m.text()).toContain('WANTS');
  });
});
