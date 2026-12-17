import { createRequire } from 'node:module';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findOne, renderHook } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());
const state = vi.hoisted(() => ({
  viewer: 'p1' as string | null,
  paid: false,
  status: {
    enabled: true,
    credits: 0,
    costs: { group: 6 },
    groupsCreated: 9,
    groupGate: 1,
    freeGroups: 0,
  },
  online: true,
  decision: 'allow',
  release: vi.fn(),
  readStatus: vi.fn(),
  update: vi.fn(),
  watchGate: vi.fn(),
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  Pressable: 'Pressable',
  View: 'View',
}));
vi.mock('expo-network', () => ({ addNetworkStateListener: vi.fn(() => ({ remove: vi.fn() })) }));
vi.mock('@expo/vector-icons/Ionicons', () => ({ default: 'Ionicons' }));
vi.mock('@waves/ui', () => ({
  Button: 'Button',
  IconButton: 'IconButton',
  Sheet: 'Sheet',
  Text: 'Text',
  iconSize: { lg: 20, md: 16 },
  useTheme: () => ({ spacing: { xs: 4 }, color: { text: '#000', brand: '#00f', onBrand: '#fff' } }),
}));
vi.mock('@/i18n', () => ({
  fill: (v: string) => v,
  plural: (_l: string, n: number, v: string) => `${n} ${v}`,
  useStrings: () => ({
    locale: 'en',
    t: {
      common: { close: 'Close', ok: 'OK' },
      credits: { balance: 'credits', offer: 'offer', usedOne: 'used', used: 'used' },
      adGates: {
        offlineCappedGroup: 'Offline group',
        offlineCappedExport: 'Offline export',
        blockedTitle: 'Blocked',
        blockedBody: 'blocked',
        failedTitle: 'Failed',
        failedBody: 'failed',
        creditOfferTitle: 'Credit offer',
        title: 'Watch ad',
        groupBody: 'Group body',
        exportBody: 'Export body',
        watchBtn: 'Watch',
        groupRetryBtn: 'Retry',
        exportRetryBtn: 'Retry',
        proLink: 'Upgrade',
      },
    },
  }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => state.viewer }));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPaid: state.paid }) }));
vi.mock('@/lib/adCredits', () => ({
  readCredits: vi.fn(async () => null),
  spendCredits: vi.fn(async () => ({ ok: true, spent: 0 })),
}));
vi.mock('@/lib/watchCreditAd', () => ({ watchCreditAd: vi.fn() }));
vi.mock('@/lib/adGates', () => ({
  gatesBusy: () => false,
  readGateStatus: (...a: unknown[]) => state.readStatus(...a),
  watchGate: (...a: unknown[]) => state.watchGate(...a),
  readLedger: vi.fn(async () => ({})),
  updateLedger: (...a: unknown[]) => state.update(...a),
  localGroupCount: () => 0,
  readGroupGate: vi.fn(async () => ({ groupGate: 1, freeGroups: 0 })),
}));
vi.mock('@/lib/adPacingPure', () => ({ gateRequired: () => true }));
vi.mock('@/lib/adEvents', () => ({
  clearAdFailure: vi.fn(),
  lastFailureText: () => null,
  logAdEvent: vi.fn(),
}));
vi.mock('@/lib/adsSdk', () => ({
  defaultRewardedAdDeps: () => ({ isOnline: async () => state.online }),
  probeAdHost: vi.fn(),
}));
vi.mock('@/lib/adGateEngine', () => ({
  decideGate: () => state.decision,
  classifyFailure: vi.fn(),
  isNoFill: vi.fn(),
  shouldProbeAdHost: vi.fn(),
  shouldOfferCredit: vi.fn(),
  touch: (v: object) => v,
  declineOffer: (v: object) => v,
}));
vi.mock('@/lib/adGateCoordinator', () => ({
  setProfile: vi.fn(),
  acquire: () => ({ valid: () => true, release: state.release }),
  resetNoFill: vi.fn(),
  bumpNoFill: vi.fn(),
  wasOffered: vi.fn(),
  isBusy: vi.fn(),
  markOffered: vi.fn(),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));
vi.mock('@/lib/navigation', () => ({ router: { push: vi.fn() } }));

let useAdGate: typeof import('../src/lib/useAdGate').useAdGate;
beforeAll(async () => {
  const req = createRequire(import.meta.url);
  req.extensions['.png'] = (mod: NodeJS.Module) => {
    mod.exports = 1;
  };
  ({ useAdGate } = await import('../src/lib/useAdGate'));
});

describe('useAdGate request transitions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.viewer = 'p1';
    state.paid = false;
    state.online = true;
    state.decision = 'allow';
    state.readStatus.mockResolvedValue(state.status);
    state.update.mockImplementation(async (_id, update) => update({}));
    state.watchGate.mockResolvedValue('completed');
  });
  it('bypasses account checks for guests and paid members', async () => {
    state.viewer = null;
    const guest = renderHook(() => useAdGate());
    await expect(guest.result.current.requireAd('group_create_rewarded')).resolves.toBe(true);
    guest.unmount();
    state.viewer = 'p1';
    state.paid = true;
    const paid = renderHook(() => useAdGate());
    await expect(paid.result.current.requireAd('group_create_rewarded')).resolves.toBe(true);
    expect(state.readStatus).not.toHaveBeenCalled();
    paid.unmount();
  });
  it('reads the gate, updates its ledger and releases its lease after allow', async () => {
    const hook = renderHook(() => useAdGate());
    await expect(hook.result.current.requireAd('group_create_rewarded')).resolves.toBe(true);
    expect(state.readStatus).toHaveBeenCalledWith('p1');
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.release).toHaveBeenCalled();
    hook.unmount();
  });
  it('shows the gate sheet for a required ad and resolves false on close', async () => {
    state.decision = 'show';
    const hook = renderHook(() => useAdGate());
    const result = hook.result.current.requireAd('export_rewarded');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const sheet = findOne(hook.result.current.sheet, (node) => node.type === 'Sheet');
    expect(sheet.props.visible).toBe(true);
    (sheet.props.onClose as () => void)();
    await expect(result).resolves.toBe(false);
    hook.unmount();
  });
  it('watches a gate ad and allows the request after completion', async () => {
    state.decision = 'show';
    const hook = renderHook(() => useAdGate());
    const result = hook.result.current.requireAd('group_create_rewarded');
    for (let i = 0; i < 6; i++) await Promise.resolve();
    const button = findOne(hook.result.current.sheet, (node) => node.type === 'Button');
    (button.props.onPress as () => void)();
    await expect(result).resolves.toBe(true);
    expect(state.watchGate).toHaveBeenCalled();
    hook.unmount();
  });
  it('fails open and releases its lease when local ledger persistence throws', async () => {
    state.update.mockRejectedValueOnce(new Error('storage failed'));
    const hook = renderHook(() => useAdGate());
    await expect(hook.result.current.requireAd('group_create_rewarded')).resolves.toBe(true);
    expect(state.release).toHaveBeenCalled();
    hook.unmount();
  });
});
