// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';
import { MEMBERS } from '../fixtures';

beforeAll(installDom);

const base = {
  id: 'v1',
  version_no: 1,
  description: 'Dinner',
  amount: '90000',
  currency: 'INR',
  expense_date: '2026-01-03',
  created_at: '2026-01-03T10:00:00Z',
  author_member_id: 'm1',
  category: 'food',
  category_meta: null,
  split_type: 'equal',
  split_params: { kind: 'equal' },
  location: null,
  payers: [{ member_id: 'm1', amount: '90000' }],
  shares: [
    { member_id: 'm1', amount: '45000' },
    { member_id: 'm2', amount: '45000' },
  ],
};

async function render(versions: unknown[], myMemberId: string | null = 'm1') {
  const { ExpenseHistory } = await import('../../../src/components/ExpenseHistory');
  return mount(
    <ExpenseHistory
      groupId="g1"
      expenseId="e1"
      versions={versions as never[]}
      members={MEMBERS as never[]}
      myMemberId={myMemberId}
    />,
  );
}

const diffText = () =>
  [...document.querySelectorAll('.diff-line')].map((row) => row.textContent ?? '');

describe('ExpenseHistory', () => {
  it('spells out every field an edit moved, by a member who has since left', async () => {
    api.handlers.expenseImageEvents = () => [];
    api.handlers.allMembers = () => [
      ...MEMBERS,
      {
        id: 'm9',
        group_id: 'g1',
        profile_id: null,
        ghost_name: 'Dee',
        role: 'member',
        left_at: '2026-01-05',
        profile: null,
      },
    ];
    const v2 = {
      ...base,
      id: 'v2',
      version_no: 2,
      created_at: '2026-01-04T10:00:00Z',
      author_member_id: 'm9',
      description: 'Lunch',
      amount: '60000',
      category: null,
      category_meta: { label: 'Snacks' },
      split_type: 'exact',
      expense_date: '2026-01-02',
      location: { lat: 12.97161, lng: 77.59456, name: null },
      payers: [{ member_id: 'm2', amount: '60000' }],
      shares: [
        { member_id: 'm1', amount: '30000' },
        { member_id: 'm3', amount: '30000' },
      ],
    };
    const v3 = {
      ...v2,
      id: 'v3',
      version_no: 3,
      created_at: '2026-01-05T10:00:00Z',
      author_member_id: 'mX',
    };
    await render([v3, v2, base]);
    expect(await screen.findByText('Dee edited this')).toBeTruthy();
    expect(screen.getByText('You added this')).toBeTruthy();
    expect(screen.getByText('Someone edited this')).toBeTruthy();
    expect(screen.getByText('No tracked field changed')).toBeTruthy();
    const lines = diffText().join('\n');
    expect(lines).toMatch(/Dinner→Lunch/);
    expect(lines).toMatch(/Snacks/);
    expect(lines).toMatch(/Split equally→Exact amounts/);
    expect(lines).toMatch(/12\.9716, 77\.5946/);
    expect(lines).toMatch(/You, Bo→You, Cy/);
    expect(document.querySelector('.diff-now.neg')).toBeTruthy();
  });

  it('shows a reallocation with figures and a named pin', async () => {
    api.handlers.expenseImageEvents = () => [];
    api.handlers.allMembers = () => {
      throw new Error('roster down');
    };
    const v2 = {
      ...base,
      id: 'v2',
      version_no: 2,
      created_at: '2026-01-04T10:00:00Z',
      location: { lat: 1, lng: 2, name: 'Cafe' },
      shares: [
        { member_id: 'm1', amount: '30000' },
        { member_id: 'm2', amount: '60000' },
      ],
    };
    await render([v2, base]);
    expect(await screen.findByText('You edited this')).toBeTruthy();
    const lines = diffText().join('\n');
    expect(lines).toMatch(/Cafe/);
    expect(lines).toMatch(/₹300\.00/);
    expect(document.querySelector('.diff-now.pos')).toBeTruthy();
  });

  it('puts image events on the timeline, private ones badged', async () => {
    api.handlers.allMembers = () => MEMBERS;
    api.handlers.expenseImageEvents = () => [
      {
        id: 'i1',
        expense_id: 'e1',
        actor_member_id: 'm2',
        kind: 'receipt',
        action: 'added',
        visibility: 'group',
        created_at: '2026-01-03T11:00:00Z',
      },
      {
        id: 'i2',
        expense_id: 'e1',
        actor_member_id: 'm2',
        kind: 'receipt',
        action: 'removed',
        visibility: 'group',
        created_at: '2026-01-03T12:00:00Z',
      },
      {
        id: 'i3',
        expense_id: 'e1',
        actor_member_id: 'm1',
        kind: 'attachment',
        action: 'added',
        visibility: 'parties',
        created_at: null,
      },
      {
        id: 'i4',
        expense_id: 'e1',
        actor_member_id: 'm1',
        kind: 'attachment',
        action: 'removed',
        visibility: 'group',
        created_at: '2026-01-03T13:00:00Z',
      },
    ];
    await render([base], null);
    expect(await screen.findByText('Bo added the receipt')).toBeTruthy();
    expect(screen.getByText('Bo removed the receipt')).toBeTruthy();
    expect(screen.getByText('Ana added an attachment')).toBeTruthy();
    expect(screen.getByText('Ana removed an attachment')).toBeTruthy();
    expect(document.querySelectorAll('.timeline-row')).toHaveLength(5);
  });

  it('draws nothing for a bill entered once and left alone', async () => {
    api.handlers.expenseImageEvents = () => [];
    const { container } = await render([base]);
    await new Promise((r) => setTimeout(r, 20));
    expect(container.textContent).toBe('');
  });
});
