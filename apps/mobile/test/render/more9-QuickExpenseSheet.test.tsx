import { describe, expect, it, vi } from 'vitest';
import { QuickExpenseSheet } from '@/components/QuickExpenseSheet';
import { html, text } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children, visible }: { children: React.ReactNode; visible: boolean }) =>
    visible ? children : null,
}));
vi.mock('@/components/DestinationPicker', () => ({
  DestinationPicker: () => <span>Choose a destination</span>,
}));
vi.mock('@/components/QuickCategoryRow', () => ({
  QuickCategoryRow: () => <span>Choose a category</span>,
}));
vi.mock('@/components/standard', async (load) => ({
  ...(await load<typeof import('@/components/standard')>()),
  useSaveMoment: () => ({ done: false, play: vi.fn() }),
  SaveMomentButton: ({ label }: { label: string }) => <button>{label}</button>,
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: { display_name: 'Mina' }, session: null, isGuest: false }),
  useViewerId: () => 'v1',
}));
vi.mock('@/data/hooks', async (load) => ({
  ...(await load<typeof import('@/data/hooks')>()),
  useExpenseGroups: () => ({
    data: [{ id: 'g1', name: 'Weekend trip', default_currency: 'USD', type: 'trip' }],
  }),
  useGroupLabeller: () => () => 'Weekend trip',
  useRecentDestinations: () => ({ data: [] }),
  useHomeSummary: () => ({ memberCountFor: () => 2 }),
  useWriteExpense: () => ({ mutateAsync: vi.fn() }),
  useGroup: () => ({
    members: { data: [{ id: 'm1', profile_id: 'v1', profile: { display_name: 'Mina' } }] },
    group: { data: { id: 'g1' } },
  }),
  useGroupFxRates: () => ({ data: [] }),
  useCreateCapture: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/lib/quickReceipt', () => ({
  useQuickReceipt: () => ({
    receipt: null,
    busy: false,
    attach: vi.fn(),
    clear: vi.fn(),
    cameraOpen: false,
    closeCamera: vi.fn(),
    onShot: vi.fn(),
    onLibrary: vi.fn(),
    onDenied: vi.fn(),
  }),
}));
vi.mock('@/lib/currency', () => ({ useDefaultCurrency: () => 'USD' }));
vi.mock('@/data/personal', () => ({
  todayIso: () => '2026-12-17',
  useUpsertPersonalRecord: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock('@/lib/guestGuard', () => ({ usePersonalOffered: () => false }));

describe('QuickExpenseSheet open shell', () => {
  it('retains the mounted sheet contract when open and closed', () => {
    expect(html(<QuickExpenseSheet visible={false} onClose={vi.fn()} />)).toBe('');
    const out = text(<QuickExpenseSheet visible onClose={vi.fn()} />);
    expect(out).toContain('Weekend trip');
    expect(out).toContain('Where does it go?');
    expect(out).toContain('Split equally');
  });
});
