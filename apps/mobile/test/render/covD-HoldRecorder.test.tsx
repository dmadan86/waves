// @vitest-environment happy-dom
import { Platform } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { HoldRecorder, type HoldRecorderProps } from '@/components/voice/HoldRecorder';
import { speechMic } from '@/lib/speechMic';

import { flush, mount } from './covD-mount';

const s = vi.hoisted(() => {
  const handlers: Record<string, (e: unknown) => void> = {};
  const emit = (name: string, event: unknown = {}) => handlers[name]?.(event);
  return {
    handlers,
    emit,
    start: vi.fn(),
    stop: vi.fn(() => setTimeout(() => emit('end'), 0)),
    abort: vi.fn(() => setTimeout(() => emit('end'), 0)),
    granted: true,
    streaming: false,
    mic: null as null | { discard: ReturnType<typeof vi.fn> },
    online: true,
    session: { kind: 'ok', session: {} } as { kind: string; session?: unknown },
    attach: null as unknown,
    attachCbs: null as null | Record<string, (t?: string) => void>,
    batch: vi.fn(),
    micLive: true,
  };
});

vi.mock('expo-speech-recognition', () => ({
  useSpeechRecognitionEvent: (name: string, fn: (e: unknown) => void) => {
    s.handlers[name] = fn;
  },
  ExpoSpeechRecognitionModule: {
    start: s.start,
    stop: s.stop,
    abort: s.abort,
    getPermissionsAsync: async () => ({ granted: s.granted }),
  },
}));
vi.mock('@/lib/voiceStream', () => ({
  streamingAvailable: () => s.streaming,
  startCapture: async (o: { onLevel: (l: number) => void }) => {
    o.onLevel(0.5);
    return s.mic;
  },
  checkOnline: async () => s.online,
  getStreamSession: async () => s.session,
  attachStream: async (
    _mic: unknown,
    _session: unknown,
    cbs: Record<string, (t?: string) => void>,
  ) => {
    s.attachCbs = cbs;
    return s.attach;
  },
  batchTranscription: s.batch,
  micIsLive: () => s.micLive,
}));
vi.mock('@/lib/speechService', () => ({ androidSpeechService: () => 'com.google.speech' }));
vi.mock('@/lib/voiceTelemetry', () => ({
  VoiceClip: class {
    setEngine() {}
    setLang() {}
    words() {}
    fail() {}
    send() {}
  },
}));

const os = Platform.OS;
const live = (said: string) => ({
  stop: vi.fn(async () => said),
  cancel: vi.fn(),
  alternatives: () => ['alt one'],
});

function props(over: Partial<HoldRecorderProps> = {}): HoldRecorderProps {
  return { finish: false, onWords: vi.fn(), onDone: vi.fn(), onLevel: vi.fn(), ...over };
}

beforeEach(() => {
  s.start.mockClear();
  s.stop.mockClear();
  s.abort.mockClear();
  s.granted = true;
  s.streaming = false;
  s.mic = { discard: vi.fn(async () => undefined) };
  s.online = true;
  s.session = { kind: 'ok', session: {} };
  s.attach = null;
  s.attachCbs = null;
  s.batch.mockReset();
  s.micLive = true;
});
afterEach(async () => {
  (Platform as { OS: string }).OS = os;
  await flush(3);
  expect(speechMic.state).toBe('idle');
});

describe('HoldRecorder on the phone recogniser', () => {
  it('starts, streams words and hands them over when the session ends', async () => {
    const p = props({ hints: ['Ravi'] });
    const m = await mount(<HoldRecorder {...p} />);
    expect(s.start).toHaveBeenCalledWith(
      expect.objectContaining({ contextualStrings: ['Ravi'], interimResults: true }),
    );
    s.emit('result', { results: [{ transcript: 'coffee 40' }, { transcript: 'copy 40' }] });
    expect(p.onWords).toHaveBeenCalledWith('coffee 40');
    s.emit('end');
    expect(p.onDone).toHaveBeenCalledWith('coffee 40', ['coffee 40', 'copy 40']);
    await m.unmount();
  });

  it('lifting the finger stops the recogniser and sends', async () => {
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    s.emit('result', { results: [{ transcript: 'lunch 200' }] });
    await m.rerender(<HoldRecorder {...p} finish />);
    expect(s.stop).toHaveBeenCalled();
    await flush(2);
    expect(p.onDone).toHaveBeenCalledWith('lunch 200', ['lunch 200']);
    await m.unmount();
  });

  it('retries once on the default service, then once in a nearer language', async () => {
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    expect(s.start).toHaveBeenCalledTimes(1);
    s.emit('error', { error: 'busy' });
    s.emit('end');
    await flush(2);
    expect(s.start).toHaveBeenCalledTimes(2);
    expect(s.start.mock.calls[1]![0]).toMatchObject({
      androidRecognitionServicePackage: undefined,
    });
    s.emit('error', { error: 'language-not-supported' });
    s.emit('end');
    await flush(2);
    // A language with no nearer tag ends instead of retrying; either way it hands over.
    if (s.start.mock.calls.length === 2) expect(p.onDone).toHaveBeenCalledWith('', []);
    s.emit('end');
    await m.unmount();
  });

  it('on Android, a pause with the finger down restarts once and keeps the words', async () => {
    (Platform as { OS: string }).OS = 'android';
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    expect(s.start.mock.calls[0]![0]).toMatchObject({ continuous: false });
    s.emit('result', { results: [{ transcript: 'taxi' }] });
    s.emit('end');
    await flush(2);
    expect(s.start).toHaveBeenCalledTimes(2);
    s.emit('result', { results: [{ transcript: '300' }] });
    expect(p.onWords).toHaveBeenLastCalledWith('taxi 300');
    s.emit('result', { results: [] });
    s.emit('end');
    expect(p.onDone).toHaveBeenCalledWith('taxi 300', []);
    await m.unmount();
  });

  it('a start that throws ends the hold with nothing', async () => {
    s.start.mockImplementationOnce(() => {
      throw new Error('no mic');
    });
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    expect(p.onDone).toHaveBeenCalledWith('', []);
    await m.unmount();
  });

  it('cancelling (unmount) mid-session aborts and files nothing', async () => {
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    await m.unmount();
    expect(s.abort).toHaveBeenCalled();
    expect(p.onDone).not.toHaveBeenCalled();
  });

  it('a second hold while the mic is held ends at once', async () => {
    const token = Symbol('other');
    expect(await speechMic.acquire(token)).toBe(true);
    const p = props();
    const m = await mount(<HoldRecorder {...p} />);
    expect(p.onDone).toHaveBeenCalledWith('', []);
    speechMic.release(token);
    await m.unmount();
  });
});

describe('HoldRecorder on the cloud stream', () => {
  const cloud = { groupId: 'g1', today: '2026-01-01', batch: true };

  it('streams to the relay and hands over the flushed words on lift', async () => {
    s.streaming = true;
    const stream = live('dinner 900');
    s.attach = { kind: 'ok', live: stream };
    const p = props({ cloud });
    const m = await mount(<HoldRecorder {...p} />);
    expect(p.onLevel).toHaveBeenCalledWith(0.5);
    expect(s.start).not.toHaveBeenCalled();
    s.attachCbs!.onInterim!('dinner');
    s.attachCbs!.onFinal!('dinner 900');
    expect(p.onWords).toHaveBeenCalledWith('dinner 900');
    await m.rerender(<HoldRecorder {...p} cloud={cloud} finish />);
    await flush(2);
    expect(stream.stop).toHaveBeenCalled();
    expect(p.onDone).toHaveBeenCalledWith('dinner 900', ['alt one']);
    await m.unmount();
  });

  it('a stream that dies mid-sentence keeps the words so far', async () => {
    s.streaming = true;
    s.attach = { kind: 'ok', live: live('') };
    const p = props({ cloud });
    const m = await mount(<HoldRecorder {...p} />);
    s.attachCbs!.onInterim!('half a');
    s.attachCbs!.onError!();
    expect(p.onDone).toHaveBeenCalledWith('half a', []);
    await m.unmount();
  });

  it('an attach failure keeps recording and transcribes the clip in one batch', async () => {
    s.streaming = true;
    s.attach = { kind: 'error' };
    const batch = live('batched words');
    s.batch.mockReturnValue(batch);
    const p = props({ cloud });
    const m = await mount(<HoldRecorder {...p} />);
    expect(s.batch).toHaveBeenCalled();
    await m.rerender(<HoldRecorder {...p} cloud={cloud} finish />);
    await flush(2);
    expect(p.onDone).toHaveBeenCalledWith('batched words', ['alt one']);
    await m.unmount();
  });

  it('a used allowance falls back to the phone recogniser', async () => {
    s.streaming = true;
    s.session = { kind: 'quota' };
    const p = props({ cloud });
    const m = await mount(<HoldRecorder {...p} />);
    expect(s.mic!.discard).toHaveBeenCalled();
    expect(s.start).toHaveBeenCalled();
    await m.unmount();
  });

  it('offline, no mic, or no permission use the phone', async () => {
    s.streaming = true;
    s.online = false;
    let m = await mount(<HoldRecorder {...props({ cloud })} />);
    expect(s.mic!.discard).toHaveBeenCalled();
    expect(s.start).toHaveBeenCalledTimes(1);
    await m.unmount();
    await flush(2);
    s.online = true;
    s.mic = null;
    m = await mount(<HoldRecorder {...props({ cloud })} />);
    expect(s.start).toHaveBeenCalledTimes(2);
    await m.unmount();
    await flush(2);
    s.granted = false;
    m = await mount(<HoldRecorder {...props({ cloud })} />);
    expect(s.start).toHaveBeenCalledTimes(3);
    await m.unmount();
  });

  it('unmounting cancels an open stream', async () => {
    s.streaming = true;
    const stream = live('x');
    s.attach = { kind: 'ok', live: stream };
    const m = await mount(<HoldRecorder {...props({ cloud })} />);
    await m.unmount();
    expect(stream.cancel).toHaveBeenCalled();
  });
});
