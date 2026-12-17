import { describe, expect, it, vi } from 'vitest';
import './setup-extra-more8';

import { SpaceSwitchSheet } from '@/components/SpaceSwitcher';
import { html } from './render';

const data = vi.hoisted(() => ({ groups: [] as any[] }));
vi.mock('@/data/hooks', () => ({
  useGroups: () => ({ data: data.groups }),
  useGroupLabeller: () => () => 'Group',
  useHomeSummary: () => ({ membersFor: () => [], memberCountFor: () => 3 }),
}));
vi.mock('@/lib/auth', () => ({ useViewerId: () => 'me' }));
vi.mock('@/lib/viewerIdentity', () => ({
  useViewerIdentity: () => ({ id: 'me', name: 'Asha', isGuest: false }),
}));
vi.mock('@/lib/useCompanyTab', () => ({
  useViewerCompanyIds: () => [],
  useViewerRole: () => null,
}));
vi.mock('@/lib/useSpaces', () => ({ useRememberSpace: () => vi.fn() }));
vi.mock('@/lib/companyPending', () => ({ usePendingCount: () => 0 }));
vi.mock('@/lib/toast', () => ({ useToast: () => ({ show: vi.fn() }) }));

describe('SpaceSwitchSheet', () => {
  it('shows the available personal and family destinations', () => {
    data.groups = [];
    const out = html(
      <SpaceSwitchSheet current="personal" open onClose={() => {}} onSelect={() => {}} />,
    );
    expect(out).toContain('Personal');
    expect(out).toContain('Your own money');
  });

  it('labels a family destination with its group name and member count', () => {
    data.groups = [{ id: 'g1', name: 'Cabin', type: 'home' }];
    const out = html(
      <SpaceSwitchSheet current="personal" open onClose={() => {}} onSelect={() => {}} />,
    );
    expect(out).toContain('Cabin');
    expect(out).toContain('3 members');
  });
});
