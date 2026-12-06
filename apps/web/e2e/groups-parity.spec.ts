import { test, expect } from '@playwright/test';

import { OWNER_PROFILE, mockBackend, signInAs } from './support/company';

const GROUP = '44444444-4444-4444-8444-444444444444';
const ME = 'bbbbbbbb-0000-4000-8000-000000000001';
const RAVI = 'bbbbbbbb-0000-4000-8000-000000000002';

const groupRow = (over: Record<string, unknown> = {}) => ({
  id: GROUP,
  name: 'Goa',
  type: 'trip',
  country_code: 'IN',
  default_currency: 'INR',
  simplify_debts: true,
  convert_to_group_currency: false,
  cover_emoji: '🏖️',
  cover_color: null,
  photo_path: null,
  units: null,
  start_date: null,
  end_date: null,
  time_zone: 'UTC',
  budget_minor: null,
  budget_currency: null,
  archived_at: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_seq: 1,
  ...over,
});

test.describe('groups depth (fixtures, no real account)', () => {
  test('create a trip with dates and a budget', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    const patches: Record<string, unknown>[] = [];
    let budget: Record<string, unknown> | null = null;
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && request.url().includes('/rest/v1/groups')) {
        patches.push(request.postDataJSON() as Record<string, unknown>);
      }
    });
    await mockBackend(page, {
      changes: [],
      rest: { groups: [groupRow()] },
      rpc: {
        waves_create_group: GROUP,
        waves_set_group_budget: (args: Record<string, unknown>) => {
          budget = args;
          return null;
        },
      },
    });
    await page.goto('/new');
    await page.getByPlaceholder(/goa trip/i).fill('Goa');
    await page.getByRole('button', { name: /^trip$/i }).click();
    await page.getByLabel(/^starts/i).fill('2027-01-02');
    await page.getByLabel(/^ends/i).fill('2027-01-09');
    await page.getByLabel(/starting budget/i).fill('12500.50');
    await page.getByRole('button', { name: /^create/i }).click();
    await expect.poll(() => budget).not.toBeNull();
    expect(budget).toMatchObject({
      p_group_id: GROUP,
      p_amount_minor: '1250050',
      p_currency: 'INR',
    });
    expect(patches[0]).toMatchObject({ start_date: '2027-01-02', end_date: '2027-01-09' });
  });

  test('settle up shows the payment history', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    const recorded: Record<string, unknown>[] = [];
    const settled = {
      id: 'cccccccc-0000-4000-8000-000000000001',
      group_id: GROUP,
      from_member_id: RAVI,
      to_member_id: ME,
      currency: 'INR',
      amount: '10000',
      status: 'confirmed',
      initiated_at: '2026-12-02T10:00:00Z',
      confirmed_at: '2026-12-02T11:00:00Z',
      allocations: [],
    };
    await mockBackend(page, {
      changes: [],
      rest: {
        groups: [groupRow()],
        group_members: [
          {
            id: ME,
            group_id: GROUP,
            profile_id: OWNER_PROFILE,
            ghost_name: null,
            role: 'admin',
            left_at: null,
            profile: { id: OWNER_PROFILE, display_name: 'Me' },
          },
          {
            id: RAVI,
            group_id: GROUP,
            profile_id: null,
            ghost_name: 'Ravi',
            role: 'member',
            left_at: null,
            profile: null,
          },
        ],
        expenses: [
          {
            id: 'dddddddd-0000-4000-8000-000000000001',
            group_id: GROUP,
            deleted_at: null,
            created_at: '2026-12-01T00:00:00Z',
            currentVersion: {
              id: 'v1',
              version_no: 1,
              description: 'Dinner',
              category: null,
              expense_date: '2026-12-01',
              currency: 'INR',
              amount: '45000',
              split_type: 'equal',
              split_params: { kind: 'equal' },
              payers: [{ member_id: RAVI, amount: '45000' }],
              shares: [
                { member_id: ME, amount: '22500' },
                { member_id: RAVI, amount: '22500' },
              ],
            },
          },
        ],
        settlements: [settled],
      },
      rpc: {
        waves_record_settlement: (args: Record<string, unknown>) => {
          recorded.push(args);
          return 'eeeeeeee-0000-4000-8000-000000000001';
        },
      },
    });
    await page.goto(`/settle?group=${GROUP}`);
    await expect(page.getByRole('heading', { name: /payment history/i })).toBeVisible();
    await expect(page.getByText(/Ravi paid You/)).toBeVisible();
    await page.getByRole('button', { name: /^settle up$/i }).click();
    await page.getByRole('button', { name: /^mark as paid/i }).click();
    await expect.poll(() => recorded.length).toBe(1);
    expect(recorded[0]).toMatchObject({ p_amount: '32500' });
  });
});
