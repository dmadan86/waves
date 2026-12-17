import { api } from './harness';

export const GROUP = {
  id: 'g1',
  name: 'Goa trip',
  type: 'trip',
  default_currency: 'INR',
  simplify_debts: true,
  cover_emoji: '🏖️',
  photo_path: null,
  country_code: 'IN',
  start_date: '2026-01-01',
  end_date: '2026-01-07',
  units: null,
};

export const MEMBERS = [
  {
    id: 'm1',
    group_id: 'g1',
    profile_id: 'p1',
    ghost_name: null,
    role: 'admin',
    left_at: null,
    profile: { id: 'p1', display_name: 'Ana', avatar_url: null },
  },
  {
    id: 'm2',
    group_id: 'g1',
    profile_id: 'p2',
    ghost_name: null,
    role: 'member',
    left_at: null,
    profile: { id: 'p2', display_name: 'Bo', avatar_url: null },
  },
  {
    id: 'm3',
    group_id: 'g1',
    profile_id: null,
    ghost_name: 'Cy',
    role: 'member',
    left_at: null,
    profile: null,
  },
];

const version = (over: Record<string, unknown> = {}) => ({
  id: 'v1',
  version_no: 1,
  description: 'Dinner at Zeta',
  category: 'food',
  category_meta: null,
  expense_date: '2026-01-03',
  currency: 'INR',
  amount: '90000',
  split_type: 'equal',
  split_params: { kind: 'equal' },
  location: null,
  payers: [{ member_id: 'm1', amount: '90000' }],
  shares: [
    { member_id: 'm1', amount: '30000' },
    { member_id: 'm2', amount: '30000' },
    { member_id: 'm3', amount: '30000' },
  ],
  ...over,
});

export const EXPENSES = [
  {
    id: 'e1',
    group_id: 'g1',
    deleted_at: null,
    created_at: '2026-01-03T10:00:00Z',
    currentVersion: version(),
  },
  {
    id: 'e2',
    group_id: 'g1',
    deleted_at: null,
    created_at: '2026-01-04T10:00:00Z',
    currentVersion: version({
      id: 'v2',
      description: 'Taxi to airport',
      amount: '45000',
      category: 'transport',
      expense_date: '2026-01-04',
      payers: [{ member_id: 'm2', amount: '45000' }],
      shares: [
        { member_id: 'm1', amount: '22500' },
        { member_id: 'm2', amount: '22500' },
      ],
    }),
  },
];

export const SETTLEMENTS = [
  {
    id: 's1',
    group_id: 'g1',
    from_member_id: 'm2',
    to_member_id: 'm1',
    currency: 'INR',
    amount: '10000',
    status: 'pending',
    initiated_at: '2026-01-05T10:00:00Z',
    confirmed_at: null,
  },
];

export const PROFILE = {
  id: 'p1',
  display_name: 'Ana',
  avatar_url: null,
  payment_rail: null,
  payment_handle: null,
  default_vpa: null,
  country_code: 'IN',
  address: null,
  default_currency: 'INR',
  locale: 'en',
  notification_prefs: null,
};

/** The usual group, as the api client would return it. */
export function seedGroup(): void {
  const h = api.handlers;
  h.group = () => ({ ...GROUP, members: MEMBERS });
  h.groupRow = () => GROUP;
  h.allGroups = () => [GROUP];
  h.myGroups = () => [GROUP];
  h.members = () => MEMBERS;
  h.allMembers = () => MEMBERS;
  h.membersByGroup = () => new Map([['g1', MEMBERS]]);
  h.expenses = () => EXPENSES;
  h.expense = () => EXPENSES[0];
  h.settlements = () => SETTLEMENTS;
  h.myProfile = () => PROFILE;
  h.myBalances = () => [{ group_id: 'g1', member_id: 'm1', currency: 'INR', balance: '20000' }];
}
