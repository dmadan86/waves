import { test, expect, type Route } from '@playwright/test';

import { GROUP, OWNER_PROFILE, EMP_PROFILE, mockBackend, signInAs } from './support/company';

/**
 * Batch 3: one expense with two payers, in euros against a rupee group, with a
 * receipt attached. Everything the browser would send is captured; nothing
 * reaches a real project. Fixture ids and names only.
 */

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const SUPABASE = 'https://example.supabase.co';
const R2 = 'https://r2.example.test';
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};
// A 1x1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

test.describe('expense parity (fixtures, no real account)', () => {
  test('adds a two-payer euro expense with a receipt', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    await mockBackend(page, {
      changes: [],
      rpc: { waves_can_add_expense_attachment: true },
      rest: {
        groups: [
          {
            id: GROUP,
            name: 'Goa trip',
            type: 'trip',
            cover_emoji: null,
            default_currency: 'INR',
            simplify_debts: true,
            fx_rates: null,
            units: null,
          },
        ],
        group_members: [
          {
            id: A,
            group_id: GROUP,
            profile_id: OWNER_PROFILE,
            ghost_name: null,
            left_at: null,
            role: 'admin',
            profile: { display_name: 'Olivia' },
          },
          {
            id: B,
            group_id: GROUP,
            profile_id: EMP_PROFILE,
            ghost_name: null,
            left_at: null,
            role: 'member',
            profile: { display_name: 'Ravi' },
          },
        ],
      },
    });

    const json = (route: Route, body: unknown) =>
      route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });

    let written: Record<string, any> | null = null;
    const signed: string[] = [];
    const attached: Record<string, unknown>[] = [];
    await page.route(`${SUPABASE}/functions/v1/fx-rate**`, (route) => {
      // The real function answers 400 for a day after UTC's today (IST mornings).
      const q = new URL(route.request().url()).searchParams;
      const day = q.get('date');
      if (q.get('from') !== 'EUR' || (day && day > new Date().toISOString().slice(0, 10)))
        return route.fulfill({ status: 400, headers: CORS, body: '{}' });
      return json(route, {
        num: '9125',
        den: '100',
        from: 'EUR',
        to: 'INR',
        ts: '2026-12-06T00:00:00Z',
        source: 'ecb',
      });
    });
    await page.route(`${SUPABASE}/functions/v1/expense-write`, (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: CORS });
      written = route.request().postDataJSON();
      return json(route, { expenseId: written?.expenseId, versionId: 'v1', versionNo: 1 });
    });
    await page.route(`${SUPABASE}/functions/v1/r2-sign`, (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: CORS });
      const body = route.request().postDataJSON() as { action: string };
      signed.push(body.action);
      return json(route, body.action === 'put' ? { url: `${R2}/object`, headers: {} } : {});
    });
    await page.route(`${R2}/**`, (route) => route.fulfill({ status: 200, headers: CORS }));
    await page.route(`${SUPABASE}/rest/v1/rpc/waves_attach_expense_attachment`, (route) => {
      if (route.request().method() === 'OPTIONS')
        return route.fulfill({ status: 204, headers: CORS });
      attached.push(route.request().postDataJSON());
      return json(route, null);
    });

    await page.goto(`/g/${GROUP}/add`);
    await page.getByLabel(/what was it/i).fill('Dinner in Lisbon');
    await page.getByRole('textbox', { name: /^amount in/i }).fill('50');

    // Euros, at the rate the server hands back.
    await page.getByRole('combobox', { name: /^currency/i }).fill('eur');
    await page.getByRole('option', { name: /^EUR/ }).click();
    await expect(page.getByLabel(/rate: 1 eur equals/i)).toHaveValue('91.25');
    await expect(page.getByText(/about .*4,562\.50.* in inr/i)).toBeVisible();

    // Two payers: Olivia typed at 30, Ravi takes the rest.
    const payers = page
      .getByRole('heading', { name: /who paid/i })
      .locator('xpath=ancestor::section');
    await payers.getByRole('button', { name: 'Ravi' }).click();
    await payers.getByLabel(/amount paid by you|amount paid by olivia/i).fill('30');
    await expect(payers.getByLabel(/amount paid by ravi/i)).toHaveAttribute('placeholder', '20.00');

    // A receipt, uploaded after the expense is saved.
    await page
      .getByTestId('receipt-input')
      .setInputFiles({ name: 'bill.png', mimeType: 'image/png', buffer: PNG });
    await expect(page.getByRole('img', { name: 'bill.png' })).toBeVisible();

    await page.getByRole('button', { name: /^save$/i }).click();
    await expect.poll(() => written).not.toBeNull();

    expect(written).toMatchObject({ groupId: GROUP, currency: 'EUR', amount: '5000' });
    expect(written!.payers).toEqual({ [A]: '3000', [B]: '2000' });
    expect(written!.fx).toMatchObject({ num: '9125', den: '100', from: 'EUR', to: 'INR' });

    await expect.poll(() => attached.length).toBe(1);
    expect(attached[0]).toMatchObject({
      p_expense_id: written!.expenseId,
      p_visibility: 'group',
    });
    expect(String(attached[0]!.p_storage_path)).toMatch(new RegExp(`^${written!.expenseId}/`));
    expect(signed).toEqual(expect.arrayContaining(['put', 'commit']));
  });
});
