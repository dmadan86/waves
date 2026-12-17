import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }), useViewerId: () => null }));
vi.mock('@/data/hooks', () => ({
  useExpenseGroups: () => ({ data: [] }),
  useGroupLabeller: () => () => 'Group',
  useRecentDestinations: () => ({ data: [] }),
  useHomeSummary: () => ({ memberCountFor: () => 0 }),
  useQuickReceipt: () => ({ ready: false, pending: false, capture: vi.fn() }),
}));

import { QuickExpenseSheet } from '@/components/QuickExpenseSheet';
import { html } from './render';

describe('QuickExpenseSheet', () => {
  it('renders nothing while closed', () => {
    expect(html(<QuickExpenseSheet visible={false} onClose={vi.fn()} />)).toBe('');
  });
});
