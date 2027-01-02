// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppGate, NoticeKind, NoticePhase } from '@waves/core';

import { StatusBanner, UpdateGate } from '@/components/AppStatus';
import { cleanup, mount, press } from './covA-dom';

const s = vi.hoisted(() => ({
  status: {} as Record<string, unknown>,
  clear: true,
  storePhase: 'none',
}));

vi.mock('@/lib/appStatus', () => ({ useAppStatus: () => s.status }));
vi.mock('@/lib/promptQueue', () => ({ usePromptQueueClear: () => s.clear }));
vi.mock('@/lib/storeUpdate', () => ({
  useStoreUpdate: () => ({ phase: { kind: s.storePhase } }),
}));

const NOW = Date.UTC(2026, 11, 21, 10, 0);
const base = () => ({
  gate: AppGate.None,
  gateText: null,
  installed: '1.2.0',
  latestVersion: null,
  openStore: vi.fn(),
  recheck: vi.fn(async () => undefined),
  banner: null,
  dismissNotice: vi.fn(),
  dismissUpdate: vi.fn(),
  now: NOW,
});

afterEach(async () => {
  await cleanup();
  s.clear = true;
  s.storePhase = 'none';
});

const notice = (over: Record<string, unknown>) => ({
  channel: 'notice',
  id: 'n1',
  kind: NoticeKind.Maintenance,
  phase: NoticePhase.Active,
  startsAt: null,
  endsAt: null,
  text: null,
  ...over,
});

describe('UpdateGate', () => {
  it('passes children through when no update is required', async () => {
    s.status = base();
    const m = await mount(
      <UpdateGate>
        <span>app body</span>
      </UpdateGate>,
    );
    expect(m.text()).toContain('app body');
  });

  it('blocks with the operator text and the store doors', async () => {
    const st = {
      ...base(),
      gate: AppGate.UpdateRequired,
      latestVersion: '2.0.0',
      gateText: { text: 'Veuillez mettre à jour', lang: 'fr', matchesReader: false },
    };
    s.status = st;
    const m = await mount(
      <UpdateGate>
        <span>app body</span>
      </UpdateGate>,
    );
    const t = m.text();
    expect(t).not.toContain('app body');
    expect(t).toContain('Waves needs updating');
    expect(t).toContain('Veuillez mettre à jour');
    expect(t).toContain('Written in fr.');
    expect(t).toContain('You have 1.2.0');
    await press('Update Waves');
    expect(st.openStore).toHaveBeenCalled();
    await press('I have already updated');
    expect(st.recheck).toHaveBeenCalled();
  });

  it('falls back to the default body and names a known language', async () => {
    s.status = {
      ...base(),
      gate: AppGate.UpdateRequired,
      gateText: { text: 'नया संस्करण', lang: 'hi', matchesReader: false },
    };
    const m = await mount(<UpdateGate>{null}</UpdateGate>);
    expect(m.text()).toContain('हिन्दी');
  });
});

describe('StatusBanner', () => {
  it('draws nothing with no banner or while a prompt holds the screen', async () => {
    s.status = base();
    const a = await mount(<StatusBanner />);
    expect(a.el.innerHTML).toBe('');
    s.status = { ...base(), banner: notice({}) };
    s.clear = false;
    const b = await mount(<StatusBanner />);
    expect(b.el.innerHTML).toBe('');
  });

  it('offers a suggested update card, hidden while a store update runs', async () => {
    const st = {
      ...base(),
      banner: { channel: 'update', latestVersion: '2.1.0', storeUrl: null, text: null },
    };
    s.status = st;
    const m = await mount(<StatusBanner />);
    expect(m.text()).toContain('Waves 2.1.0 is available');
    expect(m.text()).toContain('Update to get the latest');
    await press('Update now');
    expect(st.openStore).toHaveBeenCalled();
    await press('Not now');
    expect(st.dismissUpdate).toHaveBeenCalled();
    await cleanup();
    s.storePhase = 'downloading';
    const n = await mount(<StatusBanner />);
    expect(n.el.innerHTML).toBe('');
  });

  it('words maintenance under way with an end, and dismisses it', async () => {
    const st = { ...base(), banner: notice({ endsAt: NOW + 3600_000 }) };
    s.status = st;
    const m = await mount(<StatusBanner />);
    expect(m.text()).toContain('Maintenance under way');
    expect(m.text()).toContain('Waves servers are paused until');
    await press('Got it');
    expect(st.dismissNotice).toHaveBeenCalledWith('n1');
  });

  it('words planned maintenance with and without a start, and open-ended', async () => {
    s.status = {
      ...base(),
      banner: notice({
        phase: NoticePhase.Upcoming,
        startsAt: NOW + 86_400_000,
        endsAt: NOW + 90_000_000,
        text: { text: 'DB upgrade', lang: 'en', matchesReader: true },
      }),
    };
    const a = await mount(<StatusBanner />);
    expect(a.text()).toContain('Planned maintenance');
    expect(a.text()).toContain('DB upgrade');
    await cleanup();
    s.status = {
      ...base(),
      banner: notice({ phase: NoticePhase.Upcoming, endsAt: NOW + 3600_000 }),
    };
    const b = await mount(<StatusBanner />);
    expect(b.text()).toContain('Planned maintenance');
    await cleanup();
    s.status = { ...base(), banner: notice({}) };
    const c = await mount(<StatusBanner />);
    expect(c.text()).toContain('Maintenance under way');
  });

  it('words an incident and an announcement', async () => {
    s.status = { ...base(), banner: notice({ kind: NoticeKind.Incident }) };
    const a = await mount(<StatusBanner />);
    expect(a.text()).toContain('Syncing is having trouble');
    expect(a.text()).toContain('Syncing may be slow');
    await cleanup();
    s.status = {
      ...base(),
      banner: notice({
        kind: NoticeKind.Notice,
        text: { text: 'New feature!', lang: 'xx', matchesReader: false },
      }),
    };
    const b = await mount(<StatusBanner />);
    expect(b.text()).toContain('From Waves');
    expect(b.text()).toContain('New feature!');
    expect(b.text()).toContain('Written in xx.');
  });
});
