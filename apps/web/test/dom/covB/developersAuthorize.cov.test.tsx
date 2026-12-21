// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_WAVES_API_URL', 'https://api.example.test');
  await installDom();
});

let replace: ReturnType<typeof vi.fn>;
beforeEach(() => {
  replace = vi.fn();
  vi.spyOn(window.location, 'replace').mockImplementation(replace);
});

const CHALLENGE = 'a'.repeat(43);
const QUERY = `client_id=app1&redirect_uri=https://cb.example/x&scope=expenses:read+groups:read&code_challenge=${CHALLENGE}&state=s1`;
const PREVIEW = {
  appId: 'app1',
  name: 'Ledger Sync',
  description: 'Copies your ledger',
  websiteUrl: 'https://cb.example',
  ownerName: 'Dev Co',
  scopes: ['expenses:read', 'custom:thing'],
  scope_descriptions: [
    { scope: 'expenses:read', description: 'x' },
    { scope: 'custom:thing', description: 'Does a custom thing' },
  ],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function serve(consent: () => Response, authorize?: () => Response, session = true) {
  api.handlers['auth.getSession'] = () => ({
    data: { session: session ? { access_token: 'tok' } : null },
    error: null,
  });
  api.handlers.fetch = (url) =>
    String(url).includes('/oauth/authorize') ? authorize!() : consent();
}

async function open(query: string) {
  api.search = new URLSearchParams(query);
  const Page = (await import('../../../src/app/developers/authorize/page')).default;
  return mount(<Page />);
}

describe('developer consent', () => {
  it('refuses a malformed request and goes back', async () => {
    await open('client_id=x');
    await screen.findByText(/missing something Waves needs/);
    fireEvent.click(screen.getByText('Back to developers'));
    expect(api.router.push).toHaveBeenCalledWith('/developers');
  });

  it('shows the server refusal and no Approve', async () => {
    serve(() => json({ error: { code: 'invalid_scope', message: 'Scope not registered' } }, 400));
    await open(QUERY);
    await screen.findByText('Waves will not show this request.');
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it('asks to sign in again when the session is gone', async () => {
    serve(() => json({}), undefined, false);
    await open(QUERY);
    await waitFor(() => expect(screen.queryByText('Waves will not show this request.')).toBeNull());
    expect(document.querySelector('p.error')?.textContent).toBeTruthy();
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it('renders the request and approves to the server address', async () => {
    let body = '';
    serve(
      () => json(PREVIEW),
      () => json({ redirect_to: 'https://cb.example/x?code=9' }),
    );
    const original = api.handlers.fetch!;
    api.handlers.fetch = (url, init) => {
      if (String(url).includes('/oauth/authorize')) body = String((init as RequestInit).body);
      return original(url, init);
    };
    await open(QUERY);
    await screen.findByText('Ledger Sync would like to act for you');
    expect(document.body.textContent).toContain('Registered by Dev Co');
    expect(document.body.textContent).toContain('Does a custom thing');
    expect(document.body.textContent).toContain('https://cb.example/x');
    fireEvent.click(screen.getByText('Approve'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://cb.example/x?code=9'));
    expect(JSON.parse(body)).toMatchObject({
      client_id: 'app1',
      code_challenge: CHALLENGE,
      code_challenge_method: 'S256',
      state: 's1',
    });
  });

  it('keeps the page with a message when approving fails, and cancels', async () => {
    serve(
      () => json({ ...PREVIEW, ownerName: null, description: null, websiteUrl: null }),
      () => json({ error: 'invalid_request', error_description: 'Redirect not registered' }, 400),
    );
    await open(QUERY);
    fireEvent.click(await screen.findByText('Approve'));
    await screen.findByRole('alert');
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Cancel'));
    expect(api.router.push).toHaveBeenCalledWith('/developers');
  });
});
