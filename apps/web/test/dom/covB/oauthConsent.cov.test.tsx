// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

beforeAll(installDom);

const oauth = {
  getAuthorizationDetails: vi.fn(),
  approveAuthorization: vi.fn(),
  denyAuthorization: vi.fn(),
};
let replace: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  const { supabase } = (await import('@/lib/waves')) as unknown as {
    supabase: { auth: unknown };
  };
  const base = supabase.auth as Record<string, unknown>;
  supabase.auth = new Proxy({}, { get: (_t, k) => (k === 'oauth' ? oauth : base[k as string]) });
  Object.values(oauth).forEach((f) => f.mockReset());
  replace = vi.fn();
  vi.spyOn(window.location, 'replace').mockImplementation(replace);
});

const DETAILS = {
  authorization_id: 'az1',
  redirect_uri: 'https://agent.example/cb',
  client: { id: 'c1', name: 'Helper Bot', uri: 'https://agent.example' },
  user: { email: 'ana@example.com' },
};

async function open(query: string) {
  api.search = new URLSearchParams(query);
  const Page = (await import('../../../src/app/oauth/consent/page')).default;
  return mount(<Page />);
}

describe('oauth consent', () => {
  it('refuses a link with no authorization id without asking the server', async () => {
    await open('');
    await screen.findByText(/missing something Waves needs/);
    expect(oauth.getAuthorizationDetails).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Back to developers'));
    expect(api.router.push).toHaveBeenCalledWith('/');
  });

  it('renders no Approve when the details call fails', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: null, error: new Error('spent') });
    await open('authorization_id=az1');
    await screen.findByText('Waves will not show this request.');
    expect(screen.queryByText('Approve')).toBeNull();
  });

  it('forwards when consent was already given', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({
      data: { redirect_url: 'https://agent.example/cb?code=1' },
      error: null,
    });
    await open('authorization_id=az1');
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://agent.example/cb?code=1'));
  });

  it('approves, binding no company first, then follows the server redirect', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null });
    oauth.approveAuthorization.mockResolvedValue({
      data: { redirect_url: 'https://agent.example/cb?code=2' },
      error: null,
    });
    await open('authorization_id=az1');
    await screen.findByText('Helper Bot would like to act for you');
    expect(document.body.textContent).toContain('https://agent.example/cb');
    const approve = screen.getByText('Approve');
    await waitFor(() => expect((approve as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(approve);
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://agent.example/cb?code=2'));
    const bind = api.calls.find((c) => c.path === 'rpc:waves_company_agent_link');
    expect(bind?.args[0]).toEqual({ p_group_id: null, p_client_id: 'c1' });
    expect(oauth.approveAuthorization.mock.calls[0]).toEqual([
      'az1',
      { skipBrowserRedirect: true },
    ]);
  });

  it('makes a company be chosen, and shows a failed deny', async () => {
    oauth.getAuthorizationDetails.mockResolvedValue({ data: DETAILS, error: null });
    api.handlers['from:groups'] = () => ({ data: [{ id: 'co1', name: 'Acme' }], error: null });
    api.handlers['rpc:waves_company_agent_link'] = () => ({ error: null });
    oauth.denyAuthorization.mockResolvedValue({ data: null, error: new Error('down') });
    await open('authorization_id=az1');
    const select = (await screen.findByRole('combobox')) as HTMLSelectElement;
    expect((screen.getByText('Approve') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(select, { target: { value: 'co1' } });
    expect((screen.getByText('Approve') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByText('Deny'));
    await screen.findByRole('alert');
    expect(replace).not.toHaveBeenCalled();
    oauth.approveAuthorization.mockResolvedValue({
      data: { redirect_url: 'https://x/' },
      error: null,
    });
    fireEvent.click(screen.getByText('Approve'));
    await waitFor(() => expect(replace).toHaveBeenCalledWith('https://x/'));
    const bind = api.calls.find((c) => c.path === 'rpc:waves_company_agent_link');
    expect(bind?.args[0]).toEqual({ p_group_id: 'co1', p_client_id: 'c1' });
  });
});
