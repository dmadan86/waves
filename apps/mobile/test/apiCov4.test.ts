import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  canAddExpenseAttachment,
  canAddReceipt,
  expenseReceiptPath,
  groupPhotoUrl,
  myStorageUsage,
} from '../src/data/api';

const backend = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'uuid' }));
vi.mock('@/lib/backend', () => ({ backend, authedRpc: vi.fn(), authedMyProfile: vi.fn() }));
vi.mock('@/demo/ids', () => ({
  isDemoGroupId: (v: string | null) => v === 'demo-group',
  isDemoId: (v: string) => v === 'demo-expense',
}));
vi.mock('@/lib/storage', () => ({
  imageUrl: vi.fn(async (_bucket, path) => (path ? `signed:${path}` : null)),
  putImage: vi.fn(),
  removeImage: vi.fn(),
}));
vi.mock('@/lib/personPrivacy', () => ({ withoutCoMemberEmail: vi.fn() }));
vi.mock('@/lib/events', () => ({ trackFeature: vi.fn() }));
vi.mock('@/lib/referral', () => ({ parseClaimOutcome: vi.fn(), parseMyReferral: vi.fn() }));
vi.mock('@/lib/phone', () => ({ normaliseContactPhone: vi.fn() }));
vi.mock('@/lib/safeBig', () => ({ safeBig: (v: unknown) => BigInt(v as string) }));
vi.mock('@/lib/phoneAuth', () => ({ attachPhoneCode: vi.fn(), sendPhoneCode: vi.fn() }));
vi.mock('@/lib/fxStale', () => ({
  readFxReply: vi.fn(),
  StaleFxRateError: class extends Error {},
}));
vi.mock('@/lib/device', () => ({ appVersion: vi.fn() }));
vi.mock('@/i18n', () => ({ activeStrings: () => ({}), withDialCode: vi.fn() }));

describe('data API affordance helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    backend.rpc.mockResolvedValue({ data: true, error: null });
  });
  it('uses stable receipt paths and passes private image paths through signing', async () => {
    expect(expenseReceiptPath('g1', 'e2')).toBe('g1/e2.jpg');
    await expect(groupPhotoUrl('g1/photo.jpg')).resolves.toBe('signed:g1/photo.jpg');
    await expect(groupPhotoUrl(null)).resolves.toBeNull();
  });
  it('allows demo affordances locally and obeys the server boolean for real ids', async () => {
    await expect(canAddReceipt('demo-group')).resolves.toBe(true);
    await expect(canAddExpenseAttachment('demo-expense')).resolves.toBe(true);
    await expect(canAddReceipt('real-group')).resolves.toBe(true);
    backend.rpc.mockResolvedValueOnce({ data: false, error: null });
    await expect(canAddExpenseAttachment('real-expense')).resolves.toBe(false);
    expect(backend.rpc).toHaveBeenCalledWith('waves_can_add_expense_attachment', {
      p_expense_id: 'real-expense',
    });
  });
  it('normalises storage usage and surfaces backend errors', async () => {
    backend.rpc.mockResolvedValueOnce({
      data: [{ used_bytes: '14', cap_bytes: '99' }],
      error: null,
    });
    await expect(myStorageUsage()).resolves.toEqual({ usedBytes: 14, capBytes: 99 });
    backend.rpc.mockResolvedValueOnce({ data: null, error: { message: 'unavailable' } });
    await expect(canAddReceipt('real-group')).rejects.toThrow('unavailable');
  });
});
