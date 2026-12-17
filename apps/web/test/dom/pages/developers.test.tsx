// @vitest-environment happy-dom
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { api, installDom, mount } from '../harness';

// The page asks for four lists at once; each one's lazy import of the client races the mock factory, so
// the page runs against the wire functions replaced by per-test handlers. The wire itself is covered below,
// one call at a time.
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
  return {
    ...actual,
    listTokens: via('listTokens'),
    listApps: via('listApps'),
    listConnections: via('listConnections'),
    listScopes: via('listScopes'),
    createToken: via('createToken'),
    revokeToken: via('revokeToken'),
    createApp: via('createApp'),
    deleteApp: via('deleteApp'),
    rotateSecret: via('rotateSecret'),
  };
});

beforeAll(async () => {
  vi.stubEnv('NEXT_PUBLIC_WAVES_API_URL', 'https://api.example.test');
  await installDom();
});

const TOKEN = {
  id: 't1',
  name: 'Backup script',
  kind: 'pat',
  token_prefix: 'wv_abc',
  scopes: ['expenses:read'],
  expires_at: null,
  last_used_at: null,
  revoked_at: null,
  created_at: '2026-01-01T00:00:00Z',
  app_id: null,
};

function serve(routes: Record<string, unknown>) {
  api.handlers['auth.getSession'] = () => ({
    data: { session: { access_token: 'tok' } },
    error: null,
  });
  api.handlers.fetch = (url, init) => {
    const path = String(url).replace('https://api.example.test', '');
    const method = (init as RequestInit | undefined)?.method ?? 'GET';
    const hit = routes[`${method} ${path}`];
    if (hit instanceof Response) return hit;
    if (hit === undefined)
      return new Response(JSON.stringify({ error: { code: 'not_found', message: 'no route' } }), {
        status: 404,
      });
    return hit;
  };
}

const open = async () => {
  const { default: Page } = await import('../../../src/app/developers/page');
  return mount(<Page />);
};

const SCOPES = [{ scope: 'expenses:read', description: 'Read your expenses' }];

describe('developers page', () => {
  it('lists tokens with their permissions', async () => {
    api.handlers['dev.listTokens'] = () => [TOKEN];
    api.handlers['dev.listScopes'] = () => SCOPES;
    await open();
    expect((await screen.findAllByText('Backup script')).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Read your expenses/).length).toBeGreaterThan(0);
  });

  it('creates a token and shows it once', async () => {
    api.handlers['dev.listScopes'] = () => SCOPES;
    api.handlers['dev.createToken'] = () => ({ ...TOKEN, token: 'wv_secret_value' });
    await open();
    fireEvent.change(await screen.findByPlaceholderText('My backup script'), {
      target: { value: 'Backup script' },
    });
    fireEvent.click((await screen.findAllByRole('checkbox'))[0]!);
    fireEvent.click(screen.getByText('Create token'));
    expect((await screen.findAllByText(/wv_secret_value/)).length).toBeGreaterThan(0);
    expect(JSON.stringify(api.calls.find((c) => c.path === 'dev.createToken')!.args)).toContain(
      'Backup script',
    );
  });

  it('says what went wrong when the api refuses', async () => {
    const { DeveloperApiError } = await import('../../../src/lib/developerApi');
    api.handlers['dev.listTokens'] = () => {
      throw new DeveloperApiError('internal', 'Database is down', 500, null);
    };
    await open();
    expect((await screen.findAllByText(/Database is down/)).length).toBeGreaterThan(0);
  });

  it('explains a deployment with no api address', async () => {
    vi.stubEnv('NEXT_PUBLIC_WAVES_API_URL', '');
    try {
      await open();
      expect((await screen.findAllByText(/not configured/)).length).toBeGreaterThan(0);
    } finally {
      vi.stubEnv('NEXT_PUBLIC_WAVES_API_URL', 'https://api.example.test');
    }
  });
});

describe('developer api wire', () => {
  it('sends the session token and reads rows', async () => {
    serve({
      'GET /developer/tokens': { data: [TOKEN] },
      'DELETE /developer/tokens/t1': new Response(null, { status: 204 }),
    });
    const real = await vi.importActual<typeof import('../../../src/lib/developerApi')>(
      '../../../src/lib/developerApi',
    );
    expect((await real.listTokens()).map((t) => t.name)).toEqual(['Backup script']);
    const call = api.calls.find((c) => c.path === 'fetch')!;
    expect((call.args[1] as { headers: Record<string, string> }).headers.Authorization).toBe(
      'Bearer tok',
    );
    await real.revokeToken('t1');
  });

  it('refuses without a session and surfaces the server sentence', async () => {
    const real = await vi.importActual<typeof import('../../../src/lib/developerApi')>(
      '../../../src/lib/developerApi',
    );
    api.handlers['auth.getSession'] = () => ({ data: { session: null }, error: null });
    await expect(real.listTokens()).rejects.toMatchObject({ code: 'unauthorized' });
    serve({
      'GET /developer/apps': new Response(
        JSON.stringify({ error: { code: 'forbidden', message: 'No' } }),
        { status: 403 },
      ),
    });
    await expect(real.listApps()).rejects.toMatchObject({ code: 'forbidden', status: 403 });
  });
});

describe('hidden web features', () => {
  for (const route of ['/me', '/me/import', '/settings/devices', '/settings/two-step']) {
    it(`${route} sends a bookmarked url home`, async () => {
      const load = import.meta.glob('../../../src/app/**/page.tsx')[
        `../../../src/app${route}/page.tsx`
      ]!;
      const Page = ((await load()) as { default: () => JSX.Element }).default;
      expect(() => mount(<Page />)).toThrow('redirect:/');
    });
  }
});
