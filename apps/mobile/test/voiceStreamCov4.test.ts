import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  batchTranscription,
  checkOnline,
  getStreamSession,
  micIsLive,
} from '../src/lib/voiceStream';

const state = vi.hoisted(() => ({
  network: { isConnected: true, isInternetReachable: true },
  networkFails: false,
  session: { access_token: 'jwt-value' } as { access_token: string } | null,
  throwSession: false,
  call: vi.fn(),
}));
vi.mock('@waves/core', () => ({ VOICE_AGENT_SCHEMA_VERSION: 3 }));
vi.mock('expo-network', () => ({
  getNetworkStateAsync: async () => {
    if (state.networkFails) throw new Error('offline lookup failed');
    return state.network;
  },
}));
vi.mock('@/lib/backend', () => ({
  functionsUrl: 'https://project.example/functions/v1',
  backend: {
    auth: {
      getSession: async () => {
        if (state.throwSession) throw new Error('offline');
        return { data: { session: state.session } };
      },
    },
  },
}));
vi.mock('@/lib/voiceAgent', () => ({
  callVoiceAgent: (...args: unknown[]) => state.call(...args),
}));
vi.mock('@/lib/voiceRecorderAudio', () => ({ pcmToWav: (bytes: Uint8Array) => bytes }));
vi.mock('@/lib/voiceEnginePure', () => ({
  isOnline: (n: typeof state.network) => n.isConnected && n.isInternetReachable,
  STREAM_MAX_SESSION_MS: 20_000,
}));

describe('voice stream boundaries', () => {
  beforeEach(() => {
    state.network = { isConnected: true, isInternetReachable: true };
    state.networkFails = false;
    state.session = { access_token: 'jwt-value' };
    state.throwSession = false;
    state.call.mockReset();
  });

  it('resolves relay credentials from the current session and fails closed without them', async () => {
    expect(await getStreamSession({ groupId: 'g', locale: 'en-IN' })).toMatchObject({
      kind: 'ok',
      session: { url: expect.stringContaining('project.example') },
    });
    expect((await getStreamSession({ groupId: null, locale: 'en' })).kind).toBe('ok');
    state.session = null;
    expect(await getStreamSession({ groupId: 'g', locale: 'en' })).toEqual({ kind: 'error' });
    state.session = { access_token: 'x' };
    state.throwSession = true;
    expect(await getStreamSession({ groupId: 'g', locale: 'en' })).toEqual({ kind: 'error' });
  });

  it('checks network conservatively and returns false on connectivity errors', async () => {
    expect(await checkOnline()).toBe(true);
    state.network = { isConnected: false, isInternetReachable: false };
    expect(await checkOnline()).toBe(false);
    state.networkFails = true;
    expect(await checkOnline()).toBe(true);
  });

  it('turns a long enough recorded buffer into one batch request and supports cancel', async () => {
    const bytes = new Uint8Array(16_000);
    const stopRecorder = vi.fn(async () => undefined);
    const discard = vi.fn();
    const mic = {
      stopRecorder,
      discard,
      buffer: { chunks: () => [bytes.buffer], discard: vi.fn() },
      isLive: () => true,
    };
    expect(micIsLive(mic as never)).toBe(true);
    state.call.mockResolvedValue({ kind: 'ok', response: { transcript: '  paid rent  ' } });
    const session = batchTranscription(mic as never, {
      groupId: 'g',
      locale: 'en-IN',
      today: '2026-12-17',
    });
    expect(await session.stop()).toBe('paid rent');
    expect(state.call).toHaveBeenCalledWith(
      expect.objectContaining({ mimeType: 'audio/wav', groupId: 'g' }),
    );
    const cancelled = batchTranscription({ ...mic, discard: vi.fn() } as never, {
      groupId: null,
      locale: 'en',
      today: 'today',
    });
    cancelled.cancel();
    expect(cancelled.alternatives()).toEqual([]);
  });

  it('ignores clips shorter than the minimum and converts batch service failures to empty text', async () => {
    const buffer = { chunks: () => [new Uint8Array(100).buffer], discard: vi.fn() };
    const mic = {
      startedAt: Date.now(),
      stopRecorder: vi.fn(),
      discard: vi.fn(),
      buffer,
      isLive: () => false,
    };
    const short = batchTranscription(mic as never, { groupId: null, locale: 'en', today: 'today' });
    await expect(short.stop()).resolves.toBe('');
    expect(state.call).not.toHaveBeenCalled();
    expect(buffer.discard).toHaveBeenCalled();
    const longMic = {
      ...mic,
      buffer: { ...buffer, chunks: () => [new Uint8Array(16_000).buffer] },
    };
    state.call.mockResolvedValueOnce({ kind: 'error' });
    await expect(
      batchTranscription(longMic as never, { groupId: null, locale: 'en', today: 'today' }).stop(),
    ).resolves.toBe('');
  });
});
