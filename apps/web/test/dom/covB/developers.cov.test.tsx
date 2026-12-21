// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

vi.mock('@/lib/developerApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/lib/developerApi')>();
  const { api: a } = await import('../harness');
  const via =
    (name: string) =>
    async (...args: unknown[]) => {
      const h = a.handlers[`dev.${name}`];
      a.calls.push({ path: `dev.${name}`, args });
      if (!h) return [];
      return h(...args);
    };
  const names = [
    'listTokens',
    'listApps',
    'listConnections',
    'listScopes',
    'createToken',
    'revokeToken',
    'createApp',
    'updateApp',
    'deleteApp',
    'rotateSecret',
    'disconnect',
  ];
  return { ...actual, ...Object.fromEntries(names.map((n) => [n, via(n)])) };
});

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_WAVES_API_URL', 'https://api.example.test');
  await installDom();
});

const SCOPES = [
  { scope: 'expenses.read', description: 'x' },
  { scope: 'groups.read', description: 'y' },
];
const APP = {
  id: 'a1',
  name: 'Trip Splitter',
  description: 'Splits trips',
  website_url: null,
  client_id: 'cid-1',
  redirect_uris: ['https://ts.example/cb'],
  scopes: ['expenses.read'],
  disabled_at: null,
  created_at: '2026-01-01T00:00:00Z',
  confidential: true,
};
const TOKEN = {
  id: 't1',
  name: 'Backup script',
  kind: 'pat',
  token_prefix: 'wv_abc',
  scopes: ['expenses.read'],
  expires_at: '2099-01-01T00:00:00Z',
  last_used_at: '2026-01-02T00:00:00Z',
  revoked_at: null,
  created_at: '2026-01-01T00:00:00Z',
  app_id: null,
};
const called = (p: string) => api.calls.filter((c) => c.path === p);

async function open() {
  const { default: Page } = await import('../../../src/app/developers/page');
  return mount(<Page />);
}

describe('developers page actions', () => {
  it('rotates, disables, deletes on a second click, and copies a client id', async () => {
    api.handlers['dev.listScopes'] = () => SCOPES;
    api.handlers['dev.listApps'] = () => [
      APP,
      {
        ...APP,
        id: 'a2',
        client_id: 'cid-2',
        name: 'Phone app',
        confidential: false,
        disabled_at: '2026-01-03',
      },
    ];
    api.handlers['dev.rotateSecret'] = () => ({ client_secret: 'shh-new' });
    const write = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: write },
      configurable: true,
    });
    await open();
    await screen.findByText('cid-1');
    expect(screen.getAllByText('New secret')).toHaveLength(1);
    expect(screen.getByText('Disabled')).toBeTruthy();
    fireEvent.click(screen.getByText('New secret'));
    await screen.findByText('shh-new');
    expect(screen.getByText(/Trip Splitter · Copy it now/)).toBeTruthy();
    fireEvent.click(screen.getAllByText('Disable')[0]!);
    await waitFor(() =>
      expect(called('dev.updateApp')[0]!.args).toEqual(['a1', { disabled: true }]),
    );
    fireEvent.click(await screen.findByText('Enable'));
    await waitFor(() =>
      expect(called('dev.updateApp')[1]!.args).toEqual(['a2', { disabled: false }]),
    );
    const del = screen.getAllByText('Delete')[0]!;
    fireEvent.click(del);
    expect(called('dev.deleteApp')).toHaveLength(0);
    fireEvent.click(await screen.findByText('Delete for good?'));
    await waitFor(() => expect(called('dev.deleteApp')[0]!.args).toEqual(['a1']));
    const row = screen.getByText('cid-1').closest('.item') as HTMLElement;
    fireEvent.click(within(row).getByText('Copy'));
    await within(row).findByText('Copied');
    expect(write).toHaveBeenCalledWith('cid-1');
  });

  it('says to copy by hand when the clipboard is refused', async () => {
    api.handlers['dev.listApps'] = () => [APP];
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await open();
    fireEvent.click(await screen.findByText('Copy'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Copy it by hand/);
  });

  it('registers a public app from the form', async () => {
    api.handlers['dev.listScopes'] = () => SCOPES;
    api.handlers['dev.createApp'] = () => ({ ...APP, client_secret: undefined });
    await open();
    fireEvent.change(await screen.findByPlaceholderText('Trip Splitter'), {
      target: { value: ' My app ' },
    });
    fireEvent.change(screen.getByPlaceholderText('https://'), {
      target: { value: 'https://my.example' },
    });
    const form = screen.getByPlaceholderText('Trip Splitter').closest('form')!;
    fireEvent.change(within(form).getByRole('textbox', { name: /Redirect addresses/ }), {
      target: { value: 'https://my.example/cb\nhttps://my.example/cb2' },
    });
    fireEvent.click(within(form).getByLabelText(/On a phone or in a browser/));
    expect(within(form).getByText(/A public client has no secret/)).toBeTruthy();
    const boxes = within(form).getAllByRole('checkbox');
    fireEvent.click(boxes[0]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(boxes[1]!);
    fireEvent.click(within(form).getByText('Register application'));
    await waitFor(() => expect(called('dev.createApp')).toHaveLength(1));
    expect(called('dev.createApp')[0]!.args[0]).toEqual({
      name: 'My app',
      description: '',
      websiteUrl: 'https://my.example',
      redirectUris: ['https://my.example/cb', 'https://my.example/cb2'],
      scopes: ['expenses.read'],
      confidential: false,
    });
    expect(screen.queryByText('Your new client secret')).toBeNull();
  });

  it('revokes a token, disconnects an app, and reports a failed action', async () => {
    const { DeveloperApiError } = await import('../../../src/lib/developerApi');
    api.handlers['dev.listTokens'] = () => [
      TOKEN,
      { ...TOKEN, id: 't2', name: 'Old', revoked_at: '2026-01-02', last_used_at: null },
    ];
    api.handlers['dev.listConnections'] = () => [
      {
        app_id: 'a9',
        name: 'Budget Buddy',
        description: null,
        website_url: null,
        scopes: ['groups.read'],
        connected_at: '2026-01-01T00:00:00Z',
        last_used_at: null,
      },
    ];
    api.handlers['dev.disconnect'] = () => {
      throw new DeveloperApiError('forbidden', 'Not yours to disconnect', 403, null);
    };
    await open();
    await screen.findByText('Budget Buddy');
    expect(screen.getByText(/Not used yet/)).toBeTruthy();
    expect(screen.getAllByText('Revoke')).toHaveLength(1);
    fireEvent.click(screen.getByText('Revoke'));
    await waitFor(() => expect(called('dev.revokeToken')[0]!.args).toEqual(['t1']));
    fireEvent.click(screen.getByText('Disconnect'));
    expect((await screen.findByRole('alert')).textContent).toBe('Not yours to disconnect');
  });

  it('retries a page that failed to load', async () => {
    let fail = true;
    api.handlers['dev.listTokens'] = () => {
      if (fail) {
        fail = false;
        throw new Error('down');
      }
      return [TOKEN];
    };
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /try again/i }));
    await screen.findByText('Backup script');
  });
});
