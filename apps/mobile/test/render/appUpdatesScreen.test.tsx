// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import AppUpdatesScreen from '@/app/settings/app-updates';
import { cleanup, mount, press } from './covA-dom';

const s = vi.hoisted(() => ({
  storePhase: { kind: 'none' } as Record<string, unknown>,
  latestVersion: '1.6.0' as string | null,
  update: vi.fn(),
  restart: vi.fn(),
  openStore: vi.fn(),
}));

vi.mock('expo-router', () => ({
  usePathname: () => '/settings/app-updates',
  useLocalSearchParams: () => ({}),
}));
vi.mock('@/lib/navigation', () => ({ router: { push: vi.fn() }, useGoBack: () => vi.fn() }));
vi.mock('@/lib/restart', () => ({ loadUpdates: () => null }));
vi.mock('@/lib/otaUpdate', () => ({ markOtaPending: vi.fn(), restartIntoUpdate: vi.fn() }));
vi.mock('@/components/standard', () => ({
  PlainHeader: () => null,
  RowTile: () => null,
  StandardCard: (p: { children: React.ReactNode }) => <div>{p.children}</div>,
  ListRow: (p: { title: string; subtitle?: string; trailing?: React.ReactNode }) => (
    <div>
      {p.title} {p.subtitle} {p.trailing}
    </div>
  ),
}));
vi.mock('@/components/standard/CollapsingTitle', () => ({
  LargeTitle: () => null,
  useCollapsingTitle: () => [{ current: null }, null],
}));
vi.mock('@/components/UpdateRing', () => ({ UpdateRing: () => <span>ring</span> }));
vi.mock('@/lib/appStatus', () => ({
  useAppStatus: () => ({
    installed: '1.5.0',
    latestVersion: s.latestVersion,
    openStore: s.openStore,
  }),
}));
vi.mock('@/lib/storeUpdate', () => ({
  useStoreUpdate: () => ({ storePhase: s.storePhase, update: s.update, restart: s.restart }),
}));

afterEach(async () => {
  await cleanup();
  vi.clearAllMocks();
  s.storePhase = { kind: 'none' };
  s.latestVersion = '1.6.0';
});

describe('Settings > App updates, the store row', () => {
  it('starts the update inside the app when the store offers one', async () => {
    s.storePhase = { kind: 'available', version: '9' };
    await mount(<AppUpdatesScreen />);
    await press('Update');
    expect(s.update).toHaveBeenCalledOnce();
    expect(s.openStore).not.toHaveBeenCalled();
  });

  it('opens the store page when the store itself has nothing to offer', async () => {
    await mount(<AppUpdatesScreen />);
    await press('Update');
    expect(s.openStore).toHaveBeenCalledOnce();
    expect(s.update).not.toHaveBeenCalled();
  });

  it('shows the download, then offers the restart', async () => {
    s.latestVersion = null;
    s.storePhase = { kind: 'downloading', version: '9', progress: 0.42 };
    const down = await mount(<AppUpdatesScreen />);
    expect(down.text()).toContain('42%');
    expect(down.text()).toContain('ring');
    await cleanup();
    s.storePhase = { kind: 'ready', version: '9' };
    const ready = await mount(<AppUpdatesScreen />);
    expect(ready.text()).toContain('Update downloaded');
    await press('Restart');
    expect(s.restart).toHaveBeenCalledOnce();
  });
});
