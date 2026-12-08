import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { test, expect as baseExpect, type BrowserContext } from '@playwright/test';

// `next dev` compiles each route on first visit, which can take well over the default 5 s.
const expect = baseExpect.configure({ timeout: 30_000 });

/**
 * Owner pays a weekly wage on /c/{id}/wages and downloads the payslip. The slip is the browser's
 * print document (printHtml: Save as PDF), so the test reads the print frame's HTML rather than a
 * file. Needs E2E_SUPABASE_URL / E2E_SUPABASE_ANON_KEY / E2E_SUPABASE_SERVICE_KEY; skipped without.
 */
const url = process.env.E2E_SUPABASE_URL;
const anonKey = process.env.E2E_SUPABASE_ANON_KEY;
const serviceKey = process.env.E2E_SUPABASE_SERVICE_KEY;
test.skip(
  !(url && anonKey && serviceKey),
  'needs a running Supabase stack: set E2E_SUPABASE_URL, E2E_SUPABASE_ANON_KEY and E2E_SUPABASE_SERVICE_KEY',
);

const PASSWORD = 'correct-horse-battery-1';
const stamp = Date.now();
const COMPANY = `E2E Payslip Co ${stamp}`;

let admin: SupabaseClient;
let ownerCtx: BrowserContext;
let groupId = '';

async function makeUser(label: string, name: string): Promise<string> {
  const email = `e2e-slip-${label}-${stamp}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error || !data.user) throw error ?? new Error('no user');
  const named = await admin.from('profiles').update({ display_name: name }).eq('id', data.user.id);
  if (named.error) throw named.error;
  return email;
}

test.describe.serial('company payslip', () => {
  test.beforeAll(async ({ browser }) => {
    admin = createClient(url!, serviceKey!, { auth: { persistSession: false } });
    const ownerEmail = await makeUser('owner', 'Olivia Owner');
    const employeeEmail = await makeUser('emp', 'Ravi Employee');
    ownerCtx = await browser.newContext();
    const page = await ownerCtx.newPage();
    await page.goto('/');
    await page.getByPlaceholder('you@email.com').fill(ownerEmail);
    await page.getByPlaceholder('Password').fill(PASSWORD);
    await page.getByRole('button', { name: /^sign in$/i }).click();
    await expect(page.getByPlaceholder('Password')).toHaveCount(0);
    await page.goto('/companies/new');
    await page.getByLabel('Business name').fill(COMPANY);
    await page.getByRole('button', { name: 'Create business' }).click();
    await page.waitForURL(/\/c\/[0-9a-f-]{36}/, { timeout: 30_000 });
    groupId = page.url().match(/\/c\/([0-9a-f-]{36})/)![1];
    await page.close();

    // A weekly-paid employee: the wage run needs no attendance for a fixed weekly amount.
    const { data: user } = await admin.from('profiles').select('id').eq('email', employeeEmail);
    const profileId =
      user?.[0]?.id ??
      (await admin.auth.admin.listUsers()).data.users.find((u) => u.email === employeeEmail)!.id;
    const added = await admin.from('group_members').insert({
      group_id: groupId,
      profile_id: profileId,
      role: 'member',
      pay_type: 'weekly',
      pay_amount_minor: 100000,
    });
    expect(added.error).toBeNull();
  });

  test.afterAll(async () => {
    await ownerCtx?.close();
  });

  test('owner pays wages and downloads the payslip', async () => {
    const page = await ownerCtx.newPage();
    // Keep the print frame's document; the headless print dialog does nothing.
    await page.addInitScript(() => {
      new MutationObserver(() => {
        for (const f of document.querySelectorAll('iframe[srcdoc]'))
          (window as unknown as { __slip: string }).__slip = f.getAttribute('srcdoc') ?? '';
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`/c/${groupId}/wages`);
    await page.getByRole('button', { name: /^record payment$/i }).click();
    await expect(page.getByText('Wages recorded')).toBeVisible();

    await page.getByRole('button', { name: /^download payslip$/i }).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __slip?: string }).__slip ?? ''))
      .toContain('Net pay');
    const html = await page.evaluate(() => (window as unknown as { __slip: string }).__slip);
    expect(html).toContain('Ravi Employee');
    expect(html).toMatch(/1,000(\.00)?/);
    expect(html).not.toContain('Still due');
    await page.close();
  });
});
