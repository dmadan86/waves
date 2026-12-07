import { test, expect, type Browser, type BrowserContext, type Page } from '@playwright/test';

/**
 * Duplicate members: the join page's "Which one are you?" prompt.
 *
 * Voice made "testing 1" with the placeholders Joseph and Vivian Anthony. The
 * people who join are separate browsers (contexts), each signed in as its own
 * account, against one shared mock of `invite-accept` that holds the group's
 * placeholders. What is pinned is what the page offers and sends:
 *
 *   - "Vivin Antony" lands with Vivian Anthony pre-selected; "Salath Joseph" with
 *     Joseph pre-selected; sending the join files that claim (the server then asks
 *     an admin, so the member count does not move);
 *   - "Josephine" is NOT pre-selected for Joseph, and sends no claim unless she
 *     picks one;
 *   - "None of these" (the "I'm new" way) sends a plain join, no claim;
 *   - a placeholder already claimed is not in the preview, so it is not offered.
 *
 * The merge card is a phone feature (Members screen); the web has no Members
 * screen to put it on, so it is covered by the mobile unit tests and the DB suite.
 */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
};

const GROUP = { id: 'g-1', name: 'testing 1', cover_emoji: null, default_currency: 'INR' };

/** One shared server: the placeholders still free, and every join that was sent. */
function newServer() {
  return {
    placeholders: [
      { memberId: 'm-joseph', name: 'Joseph' },
      { memberId: 'm-vivian', name: 'Vivian Anthony' },
    ],
    joins: [] as { claimMemberId: string | null }[],
  };
}
type Server = ReturnType<typeof newServer>;

async function serve(context: BrowserContext, server: Server) {
  await context.route('**/functions/v1/invite-accept', async (route) => {
    const request = route.request();
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body = request.postDataJSON() as { mode?: string; claimMemberId?: string | null };
    const headers = { ...CORS, 'content-type': 'application/json' };
    if (body.mode === 'join') {
      server.joins.push({ claimMemberId: body.claimMemberId ?? null });
      const claimed = server.placeholders.find((p) => p.memberId === body.claimMemberId);
      return route.fulfill({
        status: 200,
        headers,
        body: JSON.stringify(
          claimed
            ? { group: GROUP, pending: true, claimId: 'c-1' }
            : { group: GROUP, memberId: 'm-new', claimed: false },
        ),
      });
    }
    return route.fulfill({
      status: 200,
      headers,
      body: JSON.stringify({ group: GROUP, memberCount: 3, claimable: server.placeholders }),
    });
  });
}

/** A signed-in, non-anonymous account with this display name. */
async function signedInAs(context: BrowserContext, fullName: string, id: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const user = {
    id,
    aud: 'authenticated',
    role: 'authenticated',
    is_anonymous: false,
    email: `${id}@example.com`,
    app_metadata: {},
    user_metadata: { full_name: fullName },
    created_at: new Date().toISOString(),
  };
  const session = {
    access_token: `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({
      sub: id,
      exp,
      role: 'authenticated',
    })}.sig`,
    refresh_token: 'refresh-not-real',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user,
  };
  await context.addInitScript((value) => {
    window.localStorage.setItem('sb-example-auth-token', JSON.stringify(value));
  }, session);
}

async function openAs(browser: Browser, server: Server, fullName: string, id: string) {
  const context = await browser.newContext();
  await serve(context, server);
  await signedInAs(context, fullName, id);
  const page = await context.newPage();
  await page.goto('/join#tok-123');
  await expect(page.getByRole('heading', { name: /invited to testing 1/i })).toBeVisible();
  return { context, page };
}

const chip = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.describe('the join prompt pre-selects the placeholder you probably are', () => {
  test('Vivin Antony gets Vivian Anthony, Salath Joseph gets Joseph; each sends that claim', async ({
    browser,
  }) => {
    const server = newServer();

    const vivin = await openAs(browser, server, 'Vivin Antony', 'u-vivin');
    await expect(chip(vivin.page, 'Vivian Anthony')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(vivin.page, 'Joseph')).toHaveAttribute('aria-pressed', 'false');
    await vivin.page.getByRole('button', { name: /ask to join as vivian anthony/i }).click();
    expect(server.joins).toEqual([{ claimMemberId: 'm-vivian' }]);

    // Vivian's place is no longer free once an admin approves; the next browser sees only Joseph.
    server.placeholders = server.placeholders.filter((p) => p.memberId !== 'm-vivian');
    const salath = await openAs(browser, server, 'Salath Joseph', 'u-salath');
    await expect(chip(salath.page, 'Vivian Anthony')).toHaveCount(0);
    await expect(chip(salath.page, 'Joseph')).toHaveAttribute('aria-pressed', 'true');
    await salath.page.getByRole('button', { name: /ask to join as joseph/i }).click();
    expect(server.joins).toEqual([{ claimMemberId: 'm-vivian' }, { claimMemberId: 'm-joseph' }]);

    await vivin.context.close();
    await salath.context.close();
  });

  test('Salath can pick "None of these": a plain join, no claim', async ({ browser }) => {
    const server = newServer();
    const salath = await openAs(browser, server, 'Salath Joseph', 'u-salath');
    await expect(chip(salath.page, 'Joseph')).toHaveAttribute('aria-pressed', 'true');
    await chip(salath.page, 'None of these').click();
    await expect(chip(salath.page, 'None of these')).toHaveAttribute('aria-pressed', 'true');
    await salath.page.getByRole('button', { name: /^join testing 1$/i }).click();
    await expect.poll(() => server.joins.length).toBe(1);
    expect(server.joins).toEqual([{ claimMemberId: null }]);
    await salath.context.close();
  });

  test('Josephine is not pre-selected for Joseph, and nobody is claimed by default', async ({
    browser,
  }) => {
    const server = newServer();
    const josephine = await openAs(browser, server, 'Josephine', 'u-josephine');
    await expect(chip(josephine.page, 'Joseph')).toHaveAttribute('aria-pressed', 'false');
    await expect(chip(josephine.page, 'Vivian Anthony')).toHaveAttribute('aria-pressed', 'false');
    await expect(chip(josephine.page, 'None of these')).toHaveAttribute('aria-pressed', 'true');
    await josephine.page.getByRole('button', { name: /^join testing 1$/i }).click();
    await expect.poll(() => server.joins.length).toBe(1);
    expect(server.joins).toEqual([{ claimMemberId: null }]);
    await josephine.context.close();
  });
});
