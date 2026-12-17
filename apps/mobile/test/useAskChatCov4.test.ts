import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './support/fakeReact';

import { useAskChat } from '../src/lib/ask/useAskChat';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
const state = vi.hoisted(() => ({
  viewer: 'p1' as string | null,
  open: vi.fn(),
  toast: vi.fn(),
  route: { source: 'local' as string },
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
}));
vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.3.9' } } }));
vi.mock('expo-crypto', () => ({ randomUUID: vi.fn(() => 'uuid-fixed') }));
vi.mock('expo-router', async () => {
  const r = await import('./support/fakeReact');
  return { useFocusEffect: (fn: () => unknown) => r.useEffect(fn as () => void, []) };
});
vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: null }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock('@waves/core', () => ({ loanOutstanding: () => 0n, parseStatementDigest: vi.fn() }));
vi.mock('@waves/ui', () => ({ isRtlLayout: () => false }));
vi.mock('@/data/hooks', () => ({
  useGroups: () => ({ data: [] }),
  useOwedByGroup: () => ({ data: { rows: [] } }),
  usePeopleBalances: () => ({ data: [] }),
}));
vi.mock('@/lib/events', () => ({ trackFeature: vi.fn() }));
vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-17',
  usePersonalLedger: () => ({ txns: [], loans: [], recurrings: [] }),
}));
vi.mock('@/data/personalDates', () => ({ usePersonalDates: () => [] }));
vi.mock('@/data/personalWealth', () => ({ useRentalStore: () => ({ records: [] }) }));
vi.mock('@/data/vehicles', () => ({ usePersonalVehicles: () => ({ vehicles: [], licences: [] }) }));
vi.mock('@/i18n', () => ({
  fill: (v: string) => v,
  useStrings: () => {
    const empty = new Proxy({}, { get: (_o, k) => String(k) });
    return {
      locale: 'en',
      t: {
        askChat: empty,
        askV2: empty,
        categories: empty,
        dates: { kinds: empty },
        vehicles: { renewalKinds: empty },
        spendingAsk: empty,
        spacePrivacy: { aiDeclined: 'declined' },
      },
    };
  },
}));
vi.mock('@/lib/adCreditsPure', () => ({ askCost: vi.fn() }));
vi.mock('@/lib/adCredits', () => ({ queryCredits: vi.fn() }));
vi.mock('@/lib/aiConsent', () => ({ ensureAiConsent: vi.fn() }));
vi.mock('@/lib/askChips', () => ({ chooseChatChips: () => [] }));
vi.mock('@/lib/askLog/client', () => ({ logAskExchange: vi.fn(), logAskFeedback: vi.fn() }));
vi.mock('@/lib/assistantAnswers', () => ({ compactMoney: vi.fn(), shortDate: vi.fn() }));
vi.mock('@/lib/auth', () => ({ useViewerId: () => state.viewer }));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/dates/day', () => ({ localDayKey: () => '2026-12-17' }));
vi.mock('@/lib/errors', () => ({ friendlyError: (e: unknown) => String(e) }));
vi.mock('@/lib/navigation', () => ({ router: { push: vi.fn() } }));
vi.mock('@/lib/personalUpcoming', () => ({ billRows: () => [] }));
vi.mock('@/lib/spendingAsk/client', () => ({ callSpendingAsk: vi.fn() }));
vi.mock('@/lib/spendingAsk/useSpendingAsk', () => ({ defaultAskRange: vi.fn() }));
vi.mock('@/lib/subscriptionDismissed', () => ({ useDismissedSubscriptions: () => new Set() }));
vi.mock('@/lib/subscriptions', () => ({ subscriptionRows: () => [] }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: state.toast }) }));
vi.mock('@/lib/useAdGate', () => ({
  useAdGate: () => ({ sheet: null, requireAd: vi.fn(async () => true) }),
}));
vi.mock('@/lib/useAssistantAnswerer', () => ({
  useAssistantAnswerer: () => ({ context: () => ({ today: '2026-12-17', data: { groups: [] } }) }),
}));
vi.mock('@/lib/useEntitlement', () => ({ useEntitlement: () => ({ isPaid: false }) }));
vi.mock('@/lib/useRewardedAdOffer', () => ({
  useRewardedAdOffer: () => ({ offer: vi.fn(), sheet: null }),
}));
vi.mock('@/lib/watchCreditAd', () => ({ watchCreditAd: vi.fn() }));
vi.mock('@/lib/ask/answer', () => ({
  actionCard: vi.fn(() => ({ kind: 'action', text: 'Action' })),
  answerRequest: vi.fn(() => ({ kind: 'text', text: 'Phone answer' })),
}));
vi.mock('@/lib/ask/attachmentHandoff', () => ({
  onAttachment: () => () => undefined,
  takeAttachment: () => null,
}));
vi.mock('@/lib/ask/chips', () => ({ followUpsFor: () => [], topChips: () => [] }));
vi.mock('@/lib/ask/credits', () => ({
  costLine: () => 'cost',
  atZeroCredits: vi.fn(),
  creditLevel: vi.fn(),
  nudgeFor: vi.fn(),
  rerunSettled: vi.fn(),
  shouldRerun: vi.fn(),
  topupCard: vi.fn(),
  topupNext: vi.fn(),
  usageFrom: vi.fn(),
}));
vi.mock('@/lib/ask/exportAsk', () => ({
  exportFileName: vi.fn(),
  exportHasTotal: vi.fn(),
  exportHtml: vi.fn(),
  exportRows: vi.fn(),
  exportWhen: vi.fn(),
  exportWorkbook: vi.fn(),
  previousExport: vi.fn(),
}));
vi.mock('@/lib/ask/exportShare', () => ({
  canShare: vi.fn(),
  discardFile: vi.fn(),
  preparePdf: vi.fn(),
  prepareXlsx: vi.fn(),
  shareFile: vi.fn(),
}));
vi.mock('@/lib/ask/history', () => ({
  capMessages: (v: unknown[]) => v,
  mergeLoaded: (loaded: unknown) => loaded,
  nextTurn: vi.fn(),
  updateTopup: vi.fn(),
  withAttachment: vi.fn(),
}));
vi.mock('@/lib/ask/records', () => ({ readChildRecord: vi.fn() }));
vi.mock('@/lib/ask/route', () => ({
  baseQuery: vi.fn(),
  intentOf: vi.fn(),
  nearestChips: vi.fn(() => []),
  routeAsk: () => state.route,
}));
vi.mock('@/lib/ask/scope', () => ({ scopeGroups: (_s: unknown, groups: unknown[]) => groups }));
vi.mock('@/lib/ask/sessionStore', () => ({
  openAskToday: (...a: unknown[]) => state.open(...a),
  saveAskDay: vi.fn(),
}));
vi.mock('@/lib/ask/sessions', () => ({ shouldTurnDay: () => false }));

describe('useAskChat session lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.viewer = 'p1';
    state.route = { source: 'local' };
  });
  it('is idle without a viewer and reports an empty draft cost', () => {
    state.viewer = null;
    const hook = renderHook(() => useAskChat());
    expect(hook.result.current).toMatchObject({
      ready: false,
      day: null,
      messages: [],
      busy: false,
    });
    expect(hook.result.current.costFor('   ')).toBeNull();
    expect(hook.result.current.costFor('how much?')).toBe('cost');
    hook.result.current.newChat();
    expect(hook.result.current.ready).toBe(true);
    hook.unmount();
    expect(state.open).not.toHaveBeenCalled();
  });
  it('moves from loading to a new ready chat after the local day is read', async () => {
    let resolve!: (v: null) => void;
    state.open.mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const hook = renderHook(() => useAskChat());
    expect(hook.result.current.ready).toBe(false);
    expect(state.open).toHaveBeenCalledWith('p1', '2026-12-17', expect.any(Function), undefined);
    resolve(null);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(hook.result.current).toMatchObject({ ready: true, day: '2026-12-17', messages: [] });
    expect(hook.result.current.newChat).toBeTypeOf('function');
    hook.unmount();
  });
  it('answers locally and routes action questions into action cards', async () => {
    const hook = renderHook(() => useAskChat());
    for (let i = 0; i < 5; i++) await Promise.resolve();
    await hook.result.current.ask('How much did I spend?');
    expect(hook.result.current.messages.map((m: any) => m.role)).toEqual(['question', 'answer']);
    expect((hook.result.current.messages[1] as any).source).toBe('phone');
    state.route = {
      source: 'action',
      action: { kind: 'addExpense' },
      intent: 'add_expense',
    } as never;
    await hook.result.current.ask('Add an expense');
    expect((hook.result.current.messages[3] as any).source).toBe('action');
    hook.unmount();
  });
});
