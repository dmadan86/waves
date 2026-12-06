import { test, expect } from '@playwright/test';

import {
  GROUP,
  OWNER_PROFILE,
  companyGroup,
  entry,
  member,
  mockBackend,
  OWNER_MEMBER,
  EMP_MEMBER,
  EMP_PROFILE,
  people,
  signInAs,
} from './support/company';

/** Owner, one employee, two claims waiting: "Approve all shown" waits 5 s so Undo can cancel it. */
const mirror = () => [
  companyGroup(),
  member(OWNER_MEMBER, OWNER_PROFILE, 'Olivia Owner', 'admin'),
  member(EMP_MEMBER, EMP_PROFILE, 'Ravi Employee'),
  entry({ note: 'diesel', amount: '45000' }),
  entry({ note: 'tolls', amount: '12000' }),
];

test.describe('company pending: approve all and undo', () => {
  test('approve all, then Undo: nothing is sent and the claims come back', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    const backend = await mockBackend(page, {
      changes: mirror(),
      rpc: { waves_company_people: people },
    });
    await page.goto(`/c/${GROUP}/pending`);
    await page.getByRole('button', { name: 'Approve all shown' }).click();
    const confirm = page.getByRole('group', { name: 'Approve all shown' });
    await expect(confirm).toContainText('Approve 2 requests');
    await confirm.getByRole('button', { name: /^approve$/i }).click();
    const status = page.getByRole('status');
    await expect(status).toContainText('2 approved');
    await expect(page.getByText('diesel')).toHaveCount(0);
    await status.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('diesel')).toBeVisible();
    await page.waitForTimeout(6000);
    expect(backend.mutations).toHaveLength(0);
  });

  test('approve all without Undo sends both reviews after the wait', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    const backend = await mockBackend(page, {
      changes: mirror(),
      rpc: { waves_company_people: people },
    });
    await page.goto(`/c/${GROUP}/pending`);
    await page.getByRole('button', { name: 'Approve all shown' }).click();
    await page
      .getByRole('group', { name: 'Approve all shown' })
      .getByRole('button', { name: /^approve$/i })
      .click();
    await expect.poll(() => backend.mutations.length, { timeout: 15_000 }).toBe(2);
    for (const m of backend.mutations) {
      expect(m.kind).toBe('company_entry.transition');
      expect(m.payload).toMatchObject({ to: 'approved', expectedVersion: 1 });
    }
  });
});
