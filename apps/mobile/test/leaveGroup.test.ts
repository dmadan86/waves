import { describe, expect, it } from 'vitest';

import { isLastCompanyOwner, isLastMember } from '../src/lib/leaveGroup';

it('is the last member when nobody else is still in the group', () => {
  expect(isLastMember([{ left_at: null }])).toBe(true);
  expect(isLastMember([{ left_at: null }, { left_at: '2026-11-01T00:00:00Z' }])).toBe(true);
  expect(isLastMember([{ left_at: null }, { left_at: null }])).toBe(false);
});

const m = (profile_id: string | null, role: 'admin' | 'member', left_at: string | null = null) => ({
  profile_id,
  role,
  left_at,
});

describe('isLastCompanyOwner', () => {
  it('sole owner with an employee still in the company', () => {
    expect(isLastCompanyOwner([m('me', 'admin'), m('e', 'member')], 'me')).toBe(true);
  });
  it('another live owner, an owner alone, or a departed co-owner', () => {
    expect(isLastCompanyOwner([m('me', 'admin'), m('o', 'admin'), m('e', 'member')], 'me')).toBe(
      false,
    );
    expect(isLastCompanyOwner([m('me', 'admin'), m('e', 'member', '2026-11-01')], 'me')).toBe(
      false,
    );
    expect(
      isLastCompanyOwner([m('me', 'admin'), m('o', 'admin', '2026-11-01'), m('e', 'member')], 'me'),
    ).toBe(true);
  });
  it('an employee is never the last owner; placeholders do not count as people', () => {
    expect(isLastCompanyOwner([m('o', 'admin'), m('me', 'member')], 'me')).toBe(false);
    expect(isLastCompanyOwner([m('me', 'admin'), m(null, 'member')], 'me')).toBe(false);
  });
});
