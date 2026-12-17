import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { DepartedResplitSheet } from '@/components/DepartedResplitSheet';
import { html } from './render';

const state = vi.hoisted(() => ({ loading: true, members: [] as any[], everyone: [] as any[] }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({
    group: { data: null },
    members: { data: state.members, isLoading: state.loading },
    everyone: { data: state.everyone, isLoading: state.loading },
    expenses: { rows: [] },
  }),
  useGroupLedger: () => ({ myMemberId: null, net: new Map() }),
  useResplitDeparted: () => ({ isPending: false, isError: false, mutate: vi.fn() }),
}));
vi.mock('@/sync', () => ({
  SyncStatus: { Offline: 'offline' },
  useSync: () => ({ status: 'online' }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'viewer' }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));

describe('DepartedResplitSheet', () => {
  it('shows a loading state while member data is being read', () => {
    state.loading = true;
    state.members = [];
    state.everyone = [];
    const out = html(<DepartedResplitSheet groupId="g1" memberId="m1" onClose={() => {}} />);
    expect(out).toContain('progressbar');
  });

  it('explains when the requested member is not present', () => {
    state.loading = false;
    state.members = [];
    state.everyone = [];
    const out = html(<DepartedResplitSheet groupId="g1" memberId="m1" onClose={() => {}} />);
    expect(out).toContain('Member not found');
  });

  it('limits a departed expense resplit to an active administrator', () => {
    state.loading = false;
    state.members = [];
    state.everyone = [
      { id: 'm1', left_at: '2026-12-01T00:00:00Z', profile_id: 'former', ghost_name: 'Ravi' },
    ];
    const out = html(<DepartedResplitSheet groupId="g1" memberId="m1" onClose={() => {}} />);
    expect(out).toMatch(/admin/i);
  });
});
