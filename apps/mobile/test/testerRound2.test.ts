import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

describe('the demo group is sample data, everywhere the same way', () => {
  it('its list row shows no balance, since Home does not count it', () => {
    expect(read('src/components/home/GroupRow.tsx')).toMatch(/amount=\{\s*isDemo \? undefined/);
  });
  it('the clone picker leaves it out', () => {
    expect(read('src/app/clone-group.tsx')).toMatch(/!isDemoGroupId\(g\.id\)/);
  });
  it('Invite people explains it instead of loading forever', () => {
    const invite = read('src/app/group/[id]/invite.tsx');
    expect(invite).toMatch(/isDemoGroupId\(groupId\) \? \(\s*\/\/[^\n]*\n[^\n]*\n\s*<EmptyState/);
  });
});

describe('team list', () => {
  it('says "No employee matches" only after a search or filter', () => {
    expect(read('src/components/company/bar/CompanyPeople.tsx')).toMatch(
      /!filtersOn\s*\?\s*t\.company\.noEmployeesTitle/,
    );
  });
});
