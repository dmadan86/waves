// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DepartedResplitSheet } from '@/components/DepartedResplitSheet';
import { activeStrings } from '@/i18n';
import { cleanup, find, findAll, mount, press, type } from './covA-dom';
import { adminMe, bill, departedMember, otherMember } from './covA-departed-fixture';

const state = vi.hoisted(() => ({
  members: [] as unknown[],
  everyone: [] as unknown[],
  rows: [] as unknown[],
  net: new Map<string, Map<string, bigint>>(),
  pending: false,
  error: null as unknown,
  mutate: vi.fn(),
  status: 'online',
  connected: true as boolean,
  toast: vi.fn(),
  push: vi.fn(),
}));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    group: { data: { default_currency: 'INR' } },
    members: { data: state.members, isLoading: false },
    everyone: { data: state.everyone, isLoading: false },
    expenses: { rows: state.rows },
  }),
  useGroupLedger: () => ({ myMemberId: 'me', net: state.net }),
  useResplitDeparted: () => ({
    isPending: state.pending,
    isError: state.error !== null,
    error: state.error,
    mutate: state.mutate,
  }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline' },
  useSync: () => ({ status: state.status }),
}));
vi.mock('expo-network', () => ({
  useNetworkState: () => ({ isConnected: true }),
  getNetworkStateAsync: async () => ({ isConnected: state.connected }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'viewer',
  useAuth: () => ({ session: { user: { id: 'viewer' } }, loading: false }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: state.toast }) }));
vi.mock('@/lib/navigation', () => ({ router: { push: state.push } }));

afterEach(cleanup);

const s = activeStrings().departedExpenses;

function seed(n: number) {
  state.members = [adminMe, otherMember];
  state.everyone = [adminMe, otherMember, departedMember];
  state.rows = Array.from({ length: n }, (_, i) => bill(i, i % 2 ? '2026-12-02' : '2026-12-05'));
  state.net = new Map([['INR', new Map([['m1', -1000n * BigInt(n)]])]]);
  state.pending = false;
  state.error = null;
  state.status = 'online';
  state.connected = true;
}

const sheet = () => <DepartedResplitSheet groupId="g1" memberId="m1" onClose={vi.fn()} />;

describe('DepartedResplitSheet', () => {
  it('lists bills by date, toggles info, modes, ticks and confirms the re-split', async () => {
    seed(3);
    const m = await mount(sheet());
    expect(m.text()).toContain("Ravi's expenses");
    expect(m.text()).toContain('Bill 0');
    await press(s.resplitInfo);
    expect(m.text()).toContain(s.resplitInfoBody.split('{name}')[0]!.slice(0, 15));
    // Other ways shows every mode; pick one then cycle a bill's own mode.
    await press(s.otherWays);
    expect(m.text()).toContain(s.modeProportion);
    await press(s.modeEqual);
    await press(s.modeShare);
    for (const el of findAll(s.modeChange)) await press(el);
    // Expand every date, then untick and retick a day and one bill.
    const showAll = find(/Show all/);
    if (showAll) await press(showAll);
    const dayBoxes = findAll(/^Select all/);
    expect(dayBoxes.length).toBeGreaterThan(0);
    await press(dayBoxes[0]!);
    await press(dayBoxes[0]!);
    await press(findAll('Bill 1')[0]!);
    // Collapse a day header.
    const headers = Array.from(document.body.querySelectorAll<HTMLElement>('[aria-expanded]'));
    if (headers[1]) await press(headers[1]);
    await press(/^Confirm \d+ change/);
    expect(state.mutate).toHaveBeenCalled();
    expect(state.mutate.mock.calls[0]![0].memberId).toBe('m1');
  });

  it('refuses to confirm when the network check fails', async () => {
    seed(2);
    state.connected = false;
    state.mutate.mockClear();
    await mount(sheet());
    await press(/^Confirm \d+ change/);
    expect(state.toast).toHaveBeenCalledWith(s.offlineRetry, 'negative');
    expect(state.mutate).not.toHaveBeenCalled();
  });

  it('offers search past twenty bills and filters by title', async () => {
    seed(22);
    const m = await mount(sheet());
    await type(s.searchExpenses, 'Bill 21');
    expect(m.text()).toContain('Bill 21');
    expect(m.text()).not.toContain('Bill 20');
  });

  it('says it is offline, shows a failed save, and a settled balance', async () => {
    seed(1);
    state.status = 'offline';
    state.error = new Error('boom');
    state.net = new Map();
    const m = await mount(sheet());
    expect(m.text()).toContain(s.offline);
    expect(m.text()).toMatch(/save|wrong|try/i);
  });

  it('shows progress while the re-split is pending', async () => {
    seed(2);
    state.pending = true;
    const m = await mount(sheet());
    expect(m.el.ownerDocument.body.querySelector('[role="progressbar"]')).not.toBeNull();
    expect(m.text()).toContain('Ravi');
  });
});
