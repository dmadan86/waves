// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(installDom);

async function open(query: string) {
  window.history.replaceState({}, '', `/auth/callback${query}`);
  const Page = (await import('../../../src/app/auth/callback/page')).default;
  return mount(<Page />);
}
const called = (p: string) => api.calls.filter((c) => c.path === p);

describe('auth callback', () => {
  it('exchanges a code and goes home', async () => {
    api.handlers['auth.exchangeCodeForSession'] = () => ({ error: null });
    await open('?code=abc');
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/'));
    expect(called('auth.exchangeCodeForSession')[0]!.args[0]).toBe('abc');
  });

  it('shows a friendly error when the exchange fails', async () => {
    api.handlers['auth.exchangeCodeForSession'] = () => ({ error: new Error('bad grant') });
    await open('?code=abc');
    await screen.findByText(/sign/i, { selector: 'p.error' });
    expect(api.router.replace).not.toHaveBeenCalled();
  });

  it('treats an empty redirect with a live session (an identity link) as success', async () => {
    api.handlers['auth.getSession'] = () => ({ data: { session: { user: { id: 'u1' } } } });
    await open('');
    await waitFor(() => expect(api.router.replace).toHaveBeenCalledWith('/'));
  });

  it('reports an empty redirect with no session, and a provider refusal', async () => {
    api.handlers['auth.getSession'] = () => ({ data: { session: null } });
    const { unmount } = await open('');
    expect((await screen.findByText(/./, { selector: 'p.error' })).textContent).not.toMatch(
      /without a code/,
    );
    unmount();
    await open('#error=access_denied&error_description=Nope');
    await screen.findByText(/./, { selector: 'p.error' });
    expect(api.router.replace).not.toHaveBeenCalled();
  });

  it('offers a guest whose login is taken a switch, counting what stays behind', async () => {
    window.localStorage.setItem(
      'waves.guestJoins',
      JSON.stringify({ guestId: 'g', tokens: ['t1'] }),
    );
    api.handlers['auth.getSession'] = () => ({
      data: { session: { user: { id: 'g', is_anonymous: true } } },
    });
    api.handlers['from:group_members'] = () => ({
      data: [{ id: 'gm1', joined_via: 'invite' }],
      error: null,
    });
    api.handlers['from:expenses'] = () => ({ count: 2, error: null });
    api.handlers['from:expense_shares'] = () => ({ count: 0, error: null });
    api.handlers['from:expense_payers'] = () => ({ count: 0, error: null });
    api.handlers['from:settlements'] = () => ({ count: 0, error: null });
    api.handlers['auth.signOut'] = () => ({ error: null });
    await open('?error=server_error&error_code=identity_already_exists');
    await screen.findByText('This Google account already has Waves');
    expect(document.body.textContent).toContain('The 2 expenses you added as a guest stay');
    fireEvent.click(screen.getByText('Switch to my account'));
    await waitFor(() => expect(called('signInWithGoogle').length).toBe(1));
    expect(called('auth.signOut')[0]!.args[0]).toEqual({ scope: 'local' });
    expect(JSON.parse(window.localStorage.getItem('waves.afterSignIn')!)).toMatchObject({
      kind: 'rejoin',
      tokens: ['t1'],
    });
    window.localStorage.removeItem('waves.afterSignIn');
  });

  it('stops the switch when the guest cannot be signed out, and can stay', async () => {
    window.localStorage.setItem('waves.oauthProvider', JSON.stringify('apple'));
    api.handlers['auth.getSession'] = () => ({ data: { session: null } });
    api.handlers['auth.signOut'] = () => ({ error: new Error('nope') });
    await open('?error=server_error&error_code=identity_already_exists');
    await screen.findByText(/This (Apple|Google) account already has Waves/);
    fireEvent.click(screen.getByText('Switch to my account'));
    await screen.findByText(/./, { selector: 'p.error' });
    expect(called('signInWithGoogle').length + called('signInWithApple').length).toBe(0);
    fireEvent.click(screen.getByText('Stay as a guest'));
    expect(api.router.replace).toHaveBeenCalledWith('/');
  });

  it('says it cannot count when the guest read fails', async () => {
    api.handlers['auth.getSession'] = () => ({
      data: { session: { user: { id: 'g', is_anonymous: true } } },
    });
    api.handlers['from:group_members'] = () => ({ data: null, error: new Error('x') });
    await open('?error=server_error&error_code=identity_already_exists');
    await screen.findByText('Anything you added as a guest stays with the guest.');
  });
});
