// @vitest-environment happy-dom
import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { installDom, mount } from '../harness';

beforeAll(installDom);

type Cfg = { callback: (r: { credential?: string }) => void; nonce: string; client_id: string };

function fakeGsi(draws: boolean) {
  const seen: { cfg?: Cfg; options?: Record<string, unknown> } = {};
  const id = {
    initialize: vi.fn((cfg: Cfg) => {
      seen.cfg = cfg;
    }),
    renderButton: vi.fn((parent: HTMLElement, options: Record<string, unknown>) => {
      seen.options = options;
      if (draws) parent.appendChild(document.createElement('div'));
    }),
    prompt: vi.fn(),
    cancel: vi.fn(),
  };
  (window as unknown as { google: unknown }).google = { accounts: { id } };
  return { id, seen };
}

afterEach(() => {
  delete (window as unknown as { google?: unknown }).google;
  vi.unstubAllEnvs();
});

async function render(props: Partial<Record<string, unknown>> = {}) {
  const { GoogleIdentity } = await import('../../../src/components/GoogleIdentity');
  const calls = {
    onCredential: vi.fn(async () => {}),
    onUnavailable: vi.fn(),
    onReady: vi.fn(),
  };
  const out = mount(<GoogleIdentity {...calls} locale="en-GB" {...props} />);
  return { ...calls, ...out };
}

describe('GoogleIdentity', () => {
  it('gives up at once with no client id', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '');
    const { onUnavailable, onReady } = await render();
    await waitFor(() => expect(onUnavailable).toHaveBeenCalled());
    expect(onReady).not.toHaveBeenCalled();
  });

  it('draws Google’s button, hands over one credential at a time with the raw nonce', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'cid.apps');
    const { id, seen } = fakeGsi(true);
    let finish: () => void = () => {};
    const onCredential = vi.fn(
      () =>
        new Promise<void>((r) => {
          finish = r;
        }),
    );
    const { onReady, unmount } = await render({ onCredential });
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(seen.cfg!.client_id).toBe('cid.apps');
    expect(seen.cfg!.nonce).toMatch(/^[0-9a-f]{64}$/);
    expect(seen.options).toMatchObject({ shape: 'pill', locale: 'en-GB' });
    expect(id.prompt).toHaveBeenCalled();
    seen.cfg!.callback({});
    expect(onCredential).not.toHaveBeenCalled();
    seen.cfg!.callback({ credential: 'jwt1' });
    seen.cfg!.callback({ credential: 'jwt2' });
    expect(onCredential).toHaveBeenCalledTimes(1);
    const [token, raw] = onCredential.mock.calls[0] as unknown as [string, string];
    expect(token).toBe('jwt1');
    expect(raw).not.toBe(seen.cfg!.nonce);
    await act(async () => finish());
    seen.cfg!.callback({ credential: 'jwt3' });
    expect(onCredential).toHaveBeenCalledTimes(2);
    unmount();
    expect(id.cancel).toHaveBeenCalled();
  });

  it('gives up when Google renders nothing', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'cid.apps');
    fakeGsi(false);
    const { onUnavailable, onReady } = await render();
    await waitFor(() => expect(onUnavailable).toHaveBeenCalled());
    expect(onReady).not.toHaveBeenCalled();
  });

  it('loads the script when Google is not on the page, and gives up if it fails', async () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', 'cid.apps');
    const { onUnavailable } = await render();
    const script = await waitFor(() => {
      const s = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
      expect(s).toBeTruthy();
      return s!;
    });
    script.dispatchEvent(new Event('error'));
    await waitFor(() => expect(onUnavailable).toHaveBeenCalled());
    script.remove();
  });
});
