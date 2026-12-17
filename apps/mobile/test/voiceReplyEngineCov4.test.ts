import { beforeEach, describe, expect, it, vi } from 'vitest';

import { deviceReplyEngine } from '../src/lib/voiceReplyEngine';

const deps = vi.hoisted(() => ({
  permission: { granted: true },
  streaming: true,
  capture: vi.fn(),
  session: vi.fn(),
  attach: vi.fn(),
  listener: undefined as
    | undefined
    | { onInterim: (s: string) => void; onFinal: (s: string) => void; onError: () => void },
  speech: {
    start: vi.fn(),
    stop: vi.fn(),
    abort: vi.fn(),
    addListener: vi.fn(() => ({ remove: vi.fn() })),
  },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('expo-speech-recognition', () => ({ ExpoSpeechRecognitionModule: deps.speech }));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: vi.fn(async () => deps.permission) }));
vi.mock('@/lib/dictation', () => ({
  englishSpeechLocale: (v: string) => v,
  isPermissionError: (v: string) => v === 'not-allowed',
}));
vi.mock('@/lib/speechService', () => ({ androidSpeechService: () => 'speech-service' }));
vi.mock('@/lib/voiceStream', () => ({
  streamingAvailable: () => deps.streaming,
  startCapture: (...a: unknown[]) => deps.capture(...a),
  getStreamSession: (...a: unknown[]) => deps.session(...a),
  attachStream: (...a: unknown[]) => deps.attach(...a),
}));

describe('device voice reply engine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('require', () => ({ ExpoSpeechRecognitionModule: deps.speech }));
    deps.permission = { granted: true };
    deps.streaming = true;
    deps.listener = undefined;
    deps.capture.mockResolvedValue({
      startedAt: Date.now(),
      discard: vi.fn(async () => undefined),
    });
    deps.session.mockResolvedValue({ kind: 'ok', session: { url: 'wss://relay', protocols: [] } });
    deps.attach.mockImplementation(async (_mic, _session, handlers) => {
      deps.listener = handlers;
      return {
        kind: 'ok',
        live: { stop: vi.fn(async () => '  rent paid  '), cancel: vi.fn(), alternatives: () => [] },
      };
    });
  });

  it('reports support from stream availability and cancellation suppresses completion', async () => {
    expect(deviceReplyEngine.supported()).toBe(true);
    const onEnd = vi.fn();
    const run = deviceReplyEngine.start(
      { groupId: 'g1', locale: 'en-IN' },
      { onCaptured: vi.fn(), onEnd },
    );
    run.cancel();
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('returns denied when microphone permission is unavailable and supports cancellation', async () => {
    deps.permission = { granted: false };
    const onEnd = vi.fn();
    deviceReplyEngine.start({ groupId: null, locale: 'hi-IN' }, { onCaptured: vi.fn(), onEnd });
    for (let i = 0; i < 4; i++) await Promise.resolve();
    expect(onEnd).toHaveBeenCalledWith({ kind: 'denied' });
    expect(deps.capture).not.toHaveBeenCalled();
  });
});
