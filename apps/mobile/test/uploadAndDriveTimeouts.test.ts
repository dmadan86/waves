/**
 * The stall caps on the presigned R2 PUT (120 s) and on Drive requests (60 s).
 * A stalled fetch must be aborted at the cap and surface the same retryable
 * failure as any other network error; a request that finishes must clear its
 * timer rather than leave an abort pending.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ invoke: vi.fn() }));

vi.mock('@/lib/backend', () => ({
  backend: { functions: { invoke: h.invoke } },
  backendConfigured: true,
}));

const { putImage } = await import('../src/lib/storage');
const { requestJson, requestRaw } = await import('../src/lib/cloud/http');

/** A fetch that never answers and rejects with an AbortError when its signal fires. */
function stalledFetch() {
  return vi.fn(
    (_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })),
        );
      }),
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  h.invoke.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete process.env.EXPO_PUBLIC_R2_ENABLED;
});

describe('presigned PUT timeout (120 s)', () => {
  const input = {
    bucket: 'receipts',
    path: 'g1/a.webp',
    base64: 'AAAA',
    contentType: 'image/webp',
  } as const;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_R2_ENABLED = 'true';
    h.invoke.mockImplementation(async (_name: string, { body }: { body: { action: string } }) => ({
      data: body.action === 'put' ? { url: 'https://r2.example/put', headers: {} } : {},
      error: null,
    }));
  });

  it('aborts at the cap, releases the reservation and fails with the usual upload error', async () => {
    const fetchMock = stalledFetch();
    vi.stubGlobal('fetch', fetchMock);

    const result = putImage(input).catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(119_999);
    expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
    const error = await result;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toBe('Upload failed: The operation was aborted');
    const actions = h.invoke.mock.calls.map(([, { body }]) => body.action);
    expect(actions).toEqual(['put', 'release']);
  });

  it('clears its timer once the PUT completes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200 }) as Response),
    );

    await putImage(input);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Drive request timeout (60 s)', () => {
  for (const [name, call] of [
    ['requestJson', () => requestJson('https://drive.example/files')],
    ['requestRaw', () => requestRaw('https://drive.example/up', { method: 'PUT', headers: {} })],
  ] as const) {
    it(`${name} aborts a stalled exchange at the cap with the fetch's own error`, async () => {
      const fetchMock = stalledFetch();
      vi.stubGlobal('fetch', fetchMock);

      const result = call().catch((e: Error) => e);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
      expect(await result).toMatchObject({ name: 'AbortError' });
    });

    it(`${name} clears its timer when the request completes`, async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => ({ ok: true, status: 200, text: async () => '{"id":"1"}' }) as Response),
      );

      await expect(call()).resolves.toEqual({ id: '1' });
      expect(vi.getTimerCount()).toBe(0);
    });
  }
});
