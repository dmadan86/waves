import { describe, expect, it, vi } from 'vitest';

import { FamilyInviteForm } from '@/components/FamilyInviteForm';
import { text } from './render';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: { country_code: 'IN' } }) }));
vi.mock('@/data/hooks', () => ({
  useGroup: () => ({ group: { data: { name: 'Weekend family', type: 'family' } } }),
  useInviteFamilyByPhone: () => ({ mutateAsync: vi.fn() }),
  useGroupFamilyInvites: () => ({ data: [], isLoading: false }),
  useCancelFamilyInvite: () => ({ isPending: false, mutate: vi.fn() }),
}));

describe('FamilyInviteForm', () => {
  it('shows the phone invite form and family add-child option', () => {
    const out = text(<FamilyInviteForm groupId="family-1" onAddChild={vi.fn()} />);
    expect(out).toMatch(/invite/i);
    expect(out).toMatch(/contacts/i);
  });
});
