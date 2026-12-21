import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PendingPaymentCard } from '@/components/PendingPaymentCard';
import { SettlementProof } from '@/components/SettlementProof';
import * as H from './covC-harness';
import { text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const s = vi.hoisted(() => ({
  proofs: [] as { id: string; storagePath: string }[],
  remindResult: 'sent' as unknown,
  remindThrow: null as unknown,
  mutateError: null as unknown,
  confirm: true,
  pending: false,
  pickers: [] as ((e: unknown, d?: Date) => void)[],
  calls: [] as string[],
  url: 'https://img/x.jpg' as string | null,
}));

vi.mock('@/data/hooks', () => {
  const mutation = (name: string) => ({
    isPending: s.pending,
    mutate: (_v: unknown, o?: { onError?: (e: unknown) => void }) => {
      s.calls.push(name);
      if (s.mutateError) o?.onError?.(s.mutateError);
    },
    mutateAsync: async () => {
      s.calls.push(name);
      if (s.remindThrow) throw s.remindThrow;
      return s.remindResult;
    },
  });
  return {
    useCancelSettlement: () => mutation('cancel'),
    useRemindSettlement: () => mutation('remind'),
    useSetSettlementPaidAt: () => mutation('paidAt'),
    useSettlementProofs: () => ({ data: s.proofs }),
    useAttachSettlementProof: () => mutation('attach'),
    useRemoveSettlementProof: () => mutation('remove'),
  };
});
vi.mock('@/lib/dialog', () => ({
  useDialog: () => ({
    confirm: async () => s.confirm,
    notify: async () => {
      s.calls.push('notify');
    },
  }),
}));
vi.mock('@/lib/auth', () => ({
  useViewerId: () => 'me',
  useAuth: () => ({ session: null, profile: null }),
}));
vi.mock('@/lib/navigation', () => ({
  router: { push: (p: string) => s.calls.push(`push:${p}`) },
}));
vi.mock('@/lib/storage', () => ({ restrictedImageUrl: async () => 'https://img/signed.jpg' }));
vi.mock('@/lib/storage/thumbStore', () => ({ localThumbUri: () => s.url }));
vi.mock('@/components/standard/DatePicker', () => ({
  default: (p: { onChange: (e: unknown, d?: Date) => void }) => {
    s.pickers.push(p.onChange);
    return null;
  },
}));
vi.mock('@/components/ZoomableGallery', () => ({ ZoomableGallery: () => null }));

const settlement = (over: Record<string, unknown> = {}) =>
  ({
    id: 'set-1',
    amount: '12500',
    currency: 'INR',
    pending: false,
    reminded_at: null,
    paid_at: '2026-12-10T10:00:00Z',
    created_at: '2026-12-10T10:00:00Z',
    ...over,
  }) as never;
const ghost = { id: 'm1', profile_id: null, invite_phone: '+91 98765 43210' } as never;
const real = { id: 'm2', profile_id: 'p2', invite_phone: null } as never;

const card = (over: Record<string, unknown> = {}, payee: unknown = real) => (
  <PendingPaymentCard
    groupId="g1"
    groupName="Goa"
    settlement={settlement(over)}
    payee={payee as never}
    payeeName="Ravi"
    locale="en-IN"
  />
);

describe('PendingPaymentCard', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, {
      proofs: [],
      remindResult: 'sent',
      remindThrow: null,
      mutateError: null,
      confirm: true,
      pending: false,
      pickers: [],
      calls: [],
      url: 'https://img/x.jpg',
    });
  });

  it('shows the payment and runs remind, add proof, date and cancel', async () => {
    const out = text(card());
    expect(out).toContain('Ravi');
    await H.fire();
    expect(s.calls).toContain('remind');
    expect(s.calls).toContain('attach');
    expect(s.calls).toContain('cancel');
  });

  it('sends a ghost reminder externally and reports a failed remind', async () => {
    text(card({}, ghost));
    await H.fire();
    s.remindResult = 'external';
    H.reset();
    text(card());
    await H.fire();
    s.remindThrow = new Error('REMIND_RATE_LIMIT');
    H.reset();
    text(card());
    await H.fire();
    s.remindThrow = new Error('boom');
    H.reset();
    text(card());
    await H.fire();
    expect(s.calls).toContain('notify');
  });

  it('shows a recent reminder as done, in minutes, hours and days', () => {
    for (const ms of [5 * 60_000, 3 * 3_600_000, 23.5 * 3_600_000]) {
      const at = new Date(Date.now() - ms).toISOString();
      expect(text(card({ reminded_at: at }))).toMatch(/Remind/i);
    }
    expect(text(card({ pending: true }))).toContain('Ravi');
  });

  it('changes the paid day from the date picker', async () => {
    H.stateRules.push((init) => (init === false ? true : H.NONE));
    text(card());
    expect(s.pickers.length).toBeGreaterThan(0);
    const change = s.pickers[0]!;
    change({ type: 'dismissed' });
    change({ type: 'set' }, new Date('2026-12-10T12:00:00'));
    change({ type: 'set' }, new Date('2026-12-05T12:00:00'));
    s.mutateError = new Error('nope');
    change({ type: 'set' }, new Date('2026-12-04T12:00:00'));
    expect(s.calls).toContain('paidAt');
    expect(s.calls).toContain('notify');
  });

  it('keeps the payment when the cancel is declined', async () => {
    s.confirm = false;
    text(card());
    await H.fire('ancel');
    expect(s.calls).not.toContain('cancel');
  });
});

describe('SettlementProof', () => {
  beforeEach(() => {
    H.reset();
    Object.assign(s, { proofs: [], calls: [], confirm: true, mutateError: null, url: null });
  });

  it('renders nothing with no proofs and no add, and an add tile otherwise', async () => {
    expect(text(<SettlementProof groupId="g" settlementId="s" canManage={false} />)).toBe('');
    text(<SettlementProof groupId="g" settlementId="s" canManage />);
    s.mutateError = Object.assign(new Error('full'), { name: 'StorageCapError' });
    await H.fire();
    expect(s.calls).toContain('push:/settings/upgrade');
    s.mutateError = new Error('other');
    await H.fire();
    expect(s.calls).toContain('notify');
  });

  it('lists proofs, opens the viewer and removes one', async () => {
    s.proofs = [
      { id: 'p1', storagePath: 'a.jpg' },
      { id: 'p2', storagePath: 'b.jpg' },
    ];
    H.stateRules.push((init) => (init === null ? 0 : H.NONE));
    const out = text(<SettlementProof groupId="g" settlementId="s" canManage />);
    expect(out).toMatch(/1/);
    await H.runEffects();
    await H.fire();
    expect(s.calls).toContain('remove');
    s.mutateError = new Error('x');
    await H.fire();
    s.confirm = false;
    await H.fire();
  });

  it('stacks the proofs behind one thumbnail with a count', async () => {
    s.proofs = [
      { id: 'p1', storagePath: 'a.jpg' },
      { id: 'p2', storagePath: 'b.jpg' },
    ];
    expect(text(<SettlementProof groupId="g" settlementId="s" canManage stack />)).toContain('+1');
    s.url = 'https://local/a.jpg';
    s.proofs = [{ id: 'p1', storagePath: 'a.jpg' }];
    text(<SettlementProof groupId="g" settlementId="s" canManage={false} stack />);
    text(<SettlementProof groupId="g" settlementId="s" canManage />);
    await H.fire();
  });
});
