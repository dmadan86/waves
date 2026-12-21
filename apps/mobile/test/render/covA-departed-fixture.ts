/** Shared fixtures for the covA departed-member tests: one group, one departed member (Ravi). */
export const departedMember = {
  id: 'm1',
  group_id: 'g1',
  profile_id: null,
  ghost_name: 'Ravi',
  role: 'member',
  left_at: '2026-12-01T00:00:00Z',
};
export const adminMe = {
  id: 'me',
  group_id: 'g1',
  profile_id: 'viewer',
  ghost_name: null,
  role: 'admin',
  left_at: null,
};
export const otherMember = {
  id: 'm2',
  group_id: 'g1',
  profile_id: null,
  ghost_name: 'Asha',
  role: 'member',
  left_at: null,
};

/** An equal three-way bill paid by me, Ravi holding a third. */
export function bill(i: number, date: string, opts: { split?: string; params?: object } = {}) {
  return {
    id: `e${i}`,
    group_id: 'g1',
    deleted_at: null,
    created_at: `${date}T10:00:00Z`,
    currentVersion: {
      id: `v${i}`,
      version_no: 1,
      description: `Bill ${i}`,
      category: 'food',
      expense_date: date,
      currency: 'INR',
      amount: '3000',
      split_type: opts.split ?? 'equal',
      split_params: opts.params ?? { kind: 'equal' },
      payers: [{ member_id: 'me', amount: '3000' }],
      shares: [
        { member_id: 'me', amount: '1000' },
        { member_id: 'm1', amount: '1000' },
        { member_id: 'm2', amount: '1000' },
      ],
      fx: null,
    },
  };
}
