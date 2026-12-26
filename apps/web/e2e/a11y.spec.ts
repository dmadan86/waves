import { expect, test } from '@playwright/test';

import { OWNER_PROFILE, mockBackend, signInAs } from './support/company';

/** Focus, page titles and Next's route announcer: only a real browser has all three. */
test.describe('accessibility (fixtures, no real account)', () => {
  test('moving between pages names the tab and announces the new page', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    await mockBackend(page, { changes: [] });
    await page.goto('/groups');
    await expect(page).toHaveTitle(/.+ · Waves$/);
    const first = await page.title();
    await page.locator('.sidebar a[href="/settings"]').click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page).toHaveTitle(/.+ · Waves$/);
    await expect.poll(() => page.title()).not.toBe(first);
    const announced = () =>
      page.evaluate(
        () =>
          document.querySelector('next-route-announcer')?.shadowRoot?.querySelector('[aria-live]')
            ?.textContent,
      );
    await expect.poll(announced).toMatch(/ · Waves$/);
    expect(await announced()).not.toBe(first);
  });

  test('the account menu takes focus and gives it back on Escape', async ({ page }) => {
    await signInAs(page, OWNER_PROFILE);
    await mockBackend(page, { changes: [] });
    await page.goto('/groups');
    const button = page.locator('.acct-button');
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.acct-menu [role="menuitem"]:focus')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.acct-menu')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('the name prompt starts in its field, keeps Tab inside, and closes on Escape', async ({
    page,
  }) => {
    await signInAs(page, OWNER_PROFILE);
    await mockBackend(page, {
      changes: [],
      rpc: { waves_my_profile: [{ id: OWNER_PROFILE, display_name: null }] },
    });
    // The prompt asks the auth server who this is before it reads the profile.
    await page.route('**/auth/v1/user', (route) =>
      route.fulfill({
        headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' },
        json: { id: OWNER_PROFILE, aud: 'authenticated', email: 'qa@example.test' },
      }),
    );
    await page.goto('/groups');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('textbox')).toBeFocused();
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      // Focus may rest on the browser's own chrome (body), never on the page behind.
      expect(
        await page.evaluate(
          () =>
            document.activeElement === document.body ||
            !!document.activeElement?.closest('dialog[open]'),
        ),
      ).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});
