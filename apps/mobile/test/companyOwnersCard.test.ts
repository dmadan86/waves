import { describe, expect, it, vi } from 'vitest';

vi.mock('@/data/companyEntries', () => ({ useCompanyPeople: () => ({ data: [] }) }));
vi.mock('@/components/PersonAvatar', () => ({ PersonAvatar: () => null }));
vi.mock('@/components/standard', () => ({}));
vi.mock('@/i18n', () => ({ useStrings: () => ({ t: {} }) }));
vi.mock('@waves/ui', () => ({ Badge: () => null, useTheme: () => ({}) }));

const { ownersForStaff } = await import('@/components/company/CompanyOwnersCard');

const p = (member_id: string, display_name: string, role: string) => ({
  member_id,
  display_name,
  role,
});

describe('owners shown to staff', () => {
  it('lists every owner by name, and nobody else', () => {
    const people = [
      p('e1', 'Esha', 'member'),
      p('o2', 'Zara', 'admin'),
      p('m1', 'Mani', 'manager'),
      p('o1', 'Arun', 'admin'),
      p('v1', 'Ravi', 'vendor'),
    ];
    expect(ownersForStaff(people, 'e1').map((o) => o.display_name)).toEqual(['Arun', 'Zara']);
  });
  it('leaves the viewer out when they are an owner too', () => {
    expect(ownersForStaff([p('o1', 'Arun', 'admin')], 'o1')).toEqual([]);
  });
});
