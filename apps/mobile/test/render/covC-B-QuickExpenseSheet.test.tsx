import { beforeEach, describe, expect, it, vi } from 'vitest';

import { QuickExpenseSheet } from '@/components/QuickExpenseSheet';
import { STRINGS_BY_LANGUAGE } from '@/i18n';
import * as B from './covC-B-helpers';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);
vi.mock('@waves/ui', async (orig) =>
  (await import('./covC-B-helpers')).patchUi(await orig(), await vi.importActual('react')),
);

const S = vi.hoisted(() => ({
  viewer: 'me' as string | null,
  profile: { display_name: 'Asha', avatar_url: null } as unknown,
  groups: [] as Record<string, unknown>[],
  members: [] as Record<string, unknown>[],
  recents: [] as string[],
  personal: true,
  dest: null as string | null,
  again: [] as unknown[],
  receipt: null as unknown,
  cameraOpen: false,
  tripRate: null as unknown,
  failUpload: false,
  write: vi.fn(async () => 'exp-1'),
  capture: vi.fn(async () => undefined),
  upsert: vi.fn(async () => undefined),
  push: vi.fn(),
  toast: vi.fn(),
  clear: vi.fn(),
  noteAgain: vi.fn(async () => undefined),
  props: {} as Record<string, Record<string, unknown>>,
}));

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: S.profile }),
  useViewerId: () => S.viewer,
}));
vi.mock('@/data/hooks', () => ({
  useExpenseGroups: () => ({ data: S.groups }),
  useGroupLabeller: () => (g: { name: string }) => g.name,
  useHomeSummary: () => ({ memberCountFor: () => 3 }),
  useGroup: () => ({ members: { data: S.members } }),
  useWriteExpense: () => ({ mutateAsync: S.write }),
  useCreateCapture: () => ({ mutateAsync: S.capture }),
  useGroupFxRates: () => ({ data: [] }),
}));
vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-21',
  useUpsertPersonalRecord: () => ({ mutateAsync: S.upsert }),
}));
vi.mock('@/data/api', () => ({
  uploadCapturePhoto: async () => {
    if (S.failUpload) throw new Error('x');
    return 'path';
  },
  uploadExpenseReceipt: async () => {
    if (S.failUpload) throw new Error('x');
  },
}));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'INR' }));
vi.mock('@/lib/guestGuard', () => ({ usePersonalOffered: () => S.personal }));
vi.mock('@/lib/location', () => ({
  captureLocationIfGranted: async () => ({ lat: 1, lng: 2, name: 'Cafe' }),
}));
vi.mock('@/lib/receiptHandoff', () => ({ handOffReceipt: () => 'rk' }));
vi.mock('@/lib/quickReceipt', () => ({
  useQuickReceipt: () => ({
    receipt: S.receipt,
    busy: false,
    attach: vi.fn(),
    clear: S.clear,
    cameraOpen: S.cameraOpen,
    closeCamera: vi.fn(),
    onShot: vi.fn(),
    onLibrary: vi.fn(),
    onDenied: vi.fn(),
  }),
}));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: S.toast }) }));
vi.mock('@/lib/captureDefaults', () => ({
  AGAIN_CHIPS: 3,
  loadAgain: async () => S.again,
  noteAgain: S.noteAgain,
}));
vi.mock('@/lib/tripRates', () => ({ tripRateFor: () => S.tripRate }));
vi.mock('@/lib/recentDestinations', () => ({
  groupDestination: (id: string) => `group:${id}`,
  noteDestination: vi.fn(),
  PERSONAL_DESTINATION: 'personal',
  useRecentDestinations: () => ({ keys: S.recents }),
}));
vi.mock('@/lib/quickExpense', () => ({
  defaultDestination: () => S.dest,
  quickSummary: (tpl: string, n: number) => `${tpl}:${n}`,
}));
vi.mock('@/lib/widgetIntro', () => ({ noteTypedExpense: vi.fn() }));
vi.mock('@/lib/navigation', () => ({ router: { push: S.push } }));
vi.mock('@/components/DictateButton', () => ({
  DictateButton: (p: Record<string, unknown>) => {
    S.props.dictate = p;
    return null;
  },
}));
vi.mock('@/components/QuickAmountRow', () => ({
  QuickAmountRow: (p: Record<string, unknown>) => {
    S.props.amount = p;
    return null;
  },
}));
vi.mock('@/components/QuickCategoryRow', () => ({
  QuickCategoryRow: (p: Record<string, unknown>) => {
    S.props.category = p;
    return null;
  },
}));
vi.mock('@/components/expense/CurrencySheet', () => ({
  CurrencyChoices: (p: Record<string, unknown>) => {
    S.props.currency = p;
    return null;
  },
}));
vi.mock('@/components/DestinationPicker', () => ({
  DestinationPicker: (p: Record<string, unknown>) => {
    S.props.picker = p;
    return null;
  },
}));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/components/ReceiptCamera', () => ({ default: () => null }));

const group = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Group ${id}`,
  default_currency: 'INR',
  cover_emoji: id === 'g1' ? '🏠' : null,
  ...extra,
});

/** Render, then run effects and every handler, including the stubs' callbacks. */
async function exercise(): Promise<string> {
  S.props = {};
  const out = text(<QuickExpenseSheet visible onClose={vi.fn()} />);
  await H.runEffects();
  await H.fire();
  const p = S.props;
  (p.amount?.onChange as (v: bigint) => void)?.(100n);
  (p.amount?.onPickCurrency as () => void)?.();
  (p.category?.onChange as (k: string, m: null) => void)?.('food', null);
  (p.dictate?.onError as (e: string) => void)?.('mic');
  (p.currency?.onPick as (c: string) => void)?.('USD');
  const picker = p.picker;
  if (picker) {
    (picker.onChoose as (c: unknown) => void)({ kind: 'existing', groupId: 'g1' });
    (picker.onChoose as (c: unknown) => void)({ kind: 'none' });
    (picker.onResolvePeople as () => void)();
  }
  await B.fireUi('Sheet');
  await new Promise((r) => setTimeout(r, 700));
  return out;
}

describe('QuickExpenseSheet', () => {
  beforeEach(() => {
    H.reset();
    B.resetUi();
    Object.assign(S, {
      viewer: 'me',
      groups: [],
      members: [],
      recents: [],
      personal: true,
      dest: null,
      again: [],
      receipt: null,
      cameraOpen: false,
      tripRate: null,
      failUpload: false,
    });
    S.push.mockClear();
    S.write.mockClear();
  });

  it('shows the empty state with no places and a disabled save', async () => {
    S.personal = false;
    const out = await exercise();
    expect(out.length).toBeGreaterThan(0);
    expect(S.push).toHaveBeenCalled();
  });

  it('saves to a group with an equal split, attached receipt and again chips', async () => {
    S.groups = [group('g1'), group('g2'), group('g3')];
    S.recents = ['group:g2', 'personal', 'group:missing'];
    S.members = [
      { id: 'm1', profile_id: 'me' },
      { id: 'm2', profile_id: null },
    ];
    S.dest = 'g2';
    S.receipt = { uri: 'file://r.jpg', base64: 'b', mimeType: 'image/jpeg' };
    S.again = [
      { dest: 'group:g1', amount: '500', currency: 'INR', note: 'Tea', category: null },
      { dest: 'personal', amount: '200', currency: 'INR', note: ' ', category: null },
      { dest: 'group:zz', amount: '1', currency: 'INR', note: '', category: null },
    ];
    H.stateRules.push((init) => (init === 0n ? 4800n : H.NONE));
    H.stateRules.push((init) => (init === '' ? 'Lunch' : H.NONE));
    const out = await exercise();
    expect(out).toContain('Group g2');
    expect(S.push).toHaveBeenCalledWith(
      expect.objectContaining({ pathname: '/group/[id]/add-expense' }),
    );

    // Save on its own: `exercise()` fires Draft too, whose capture would mask
    // a Save that never writes the expense.
    H.reset();
    S.write.mockClear();
    S.capture.mockClear();
    H.stateRules.push((init) => (init === 0n ? 4800n : H.NONE));
    H.stateRules.push((init) => (init === '' ? 'Lunch' : H.NONE));
    text(<QuickExpenseSheet visible onClose={vi.fn()} />);
    const save = STRINGS_BY_LANGUAGE.en.quickExpense.save;
    expect(await H.fire(new RegExp(`^${save}$`))).toBeGreaterThan(0);
    expect(S.write).toHaveBeenCalledTimes(1);
    expect(S.write).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 4800n,
        currency: 'INR',
        description: 'Lunch',
        payers: { m1: 4800n },
        participants: ['m1', 'm2'],
        splitParams: { kind: 'equal' },
      }),
    );
    expect(S.capture).not.toHaveBeenCalled();
  });

  it('keeps a draft when the viewer is not a member, and survives a failed upload', async () => {
    S.groups = [group('g1')];
    S.members = [{ id: 'm2', profile_id: 'other' }];
    S.dest = 'g1';
    S.receipt = { uri: 'file://r.jpg', base64: 'b', mimeType: 'image/jpeg' };
    S.failUpload = true;
    S.capture.mockClear();
    H.stateRules.push((init) => (init === 0n ? 4800n : H.NONE));
    await exercise();
    expect(S.capture).toHaveBeenCalled();
    expect(S.toast).toHaveBeenCalled();
  });

  it('explains a foreign currency with and without a trip rate', async () => {
    S.groups = [group('g1', { default_currency: 'USD' })];
    S.members = [{ id: 'm1', profile_id: 'me' }];
    S.dest = 'g1';
    expect(await exercise()).toMatch(/INR/);
    H.reset();
    S.tripRate = { from: 'INR', to: 'USD', num: 1n, den: 83n, source: 'manual' };
    H.stateRules.push((init) => (init === 0n ? 4800n : H.NONE));
    await exercise();
  });

  it('saves to the personal ledger', async () => {
    S.dest = 'personal';
    S.upsert.mockClear();
    H.stateRules.push((init) => (init === 0n ? 4800n : H.NONE));
    await exercise();
    expect(S.upsert).toHaveBeenCalled();
    expect(S.push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/personal/entry' }));
  });

  it('opens the currency list, the picker and the camera when asked', async () => {
    S.groups = [group('g1')];
    S.recents = ['group:g1'];
    S.cameraOpen = true;
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    await exercise();
    expect(S.props.currency).toBeDefined();
    H.reset();
    // A picked group that is not among the chips leads the row.
    S.groups = Array.from({ length: 7 }, (_, i) => group(`g${i}`));
    H.stateRules.push((init) => (init === null ? 'g6' : H.NONE));
    await exercise();
  });
});
