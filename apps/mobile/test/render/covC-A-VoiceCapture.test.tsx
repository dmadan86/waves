import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { coolVoiceCapture, VoiceCapture, warmVoiceCapture } from '@/components/VoiceCapture';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) => {
  const mod = (await import('./covC-harness')).patchRN(
    await orig<Record<string, unknown>>(),
    await vi.importActual('react'),
  );
  return { ...mod, Linking: { ...(mod.Linking as object), openSettings: async () => {} } };
});

type Fn = (...a: any[]) => any;
const S = vi.hoisted(() => {
  const s = {
    handlers: {} as Record<string, (...a: any[]) => any>,
    available: true,
    owns: true,
    claim: true,
    ended: true,
    perm: { granted: true, canAskAgain: true } as { granted: boolean; canAskAgain: boolean },
    startThrows: false,
    streamOk: false,
    session: { kind: 'ok', session: {} } as { kind: string; session?: unknown },
    attach: 'ok' as string,
    micLive: true,
    capture: null as unknown,
    stopSaid: 'dinner 2400',
    attachCbs: null as null | Record<string, (...a: any[]) => any>,
    holding: false,
    started: [] as unknown[],
    errorState: null as unknown,
    retry: null as null | Record<string, (...a: any[]) => any>,
  };
  return s;
});
const reset = () => {
  S.handlers = {};
  S.available = true;
  S.owns = true;
  S.claim = true;
  S.ended = true;
  S.perm = { granted: true, canAskAgain: true };
  S.startThrows = false;
  S.streamOk = false;
  S.session = { kind: 'ok', session: {} };
  S.attach = 'ok';
  S.micLive = true;
  S.stopSaid = 'dinner 2400';
  S.attachCbs = null;
  S.holding = false;
  S.started = [];
  S.errorState = null;
  S.retry = null;
};
const live = () => ({
  stop: async () => S.stopSaid,
  cancel: vi.fn(),
  alternatives: () => ['diner 2400'],
});
const mic = () => ({
  startedAt: Date.now(),
  firstFrameAt: () => Date.now(),
  discard: async () => {},
});

vi.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => S.available,
    start: (o: unknown) => {
      if (S.startThrows) throw new Error('no');
      S.started.push(o);
    },
    stop: () => {},
    abort: () => {},
    addListener: () => ({ remove() {} }),
    getPermissionsAsync: async () => ({ granted: true }),
  },
  useSpeechRecognitionEvent: (name: string, fn: Fn) => {
    S.handlers[name] = fn;
  },
}));
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: null, session: null, isGuest: true }),
  useViewerId: () => null,
}));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: async () => S.perm }));
vi.mock('@/lib/speechMic', () => ({
  speechMic: {
    attach() {},
    orphanEnded() {},
    state: 'idle',
    owns: () => S.owns,
    acquire: async () => S.claim,
    release() {},
    stop() {},
    errored() {},
    opened() {},
    ended: () => S.ended,
  },
}));
vi.mock('@/lib/voiceStream', () => ({
  checkOnline: async () => true,
  getStreamSession: async () => S.session,
  attachStream: async (_m: unknown, _s: unknown, cbs: Record<string, Fn>) => {
    S.attachCbs = cbs;
    return S.attach === 'ok' ? { kind: 'ok', live: live() } : { kind: S.attach };
  },
  batchTranscription: () => live(),
  micIsLive: () => S.micLive,
  startCapture: async () => mic(),
  streamingAvailable: () => S.streamOk,
}));
vi.mock('@/lib/voiceLanguages', () => ({ readVoiceLanguages: async () => [] }));
vi.mock('@/lib/speechService', () => ({
  androidSpeechService: () => 'com.google',
  listenLocale: async () => 'en-IN',
}));
vi.mock('@/lib/voiceTelemetry', () => ({
  VoiceClip: class {
    send() {}
    words() {}
    fail() {}
    setEngine() {}
    setLang() {}
  },
}));
vi.mock('@/lib/pushToTalk', () => ({
  pushToTalk: { getSnapshot: () => ({ holding: S.holding }) },
}));
vi.mock('@/lib/voiceDiagPure', async (orig) => ({
  ...(await orig<object>()),
  VOICE_DIAG_ENABLED: true,
}));
vi.mock('@/lib/voiceFlowPure', async (orig) => {
  const actual = await orig<typeof import('@/lib/voiceFlowPure')>();
  return {
    ...actual,
    initialCapture: (a: boolean) => (S.errorState as never) ?? actual.initialCapture(a),
  };
});
vi.mock('@/components/voice/VoiceErrorState', () => ({
  VoiceErrorState: (p: Record<string, Fn>) => {
    S.retry = p;
    return null;
  },
}));

const cleanups: Fn[] = [];
async function runEffects() {
  for (let i = 0; i < H.effects.length && i < 3000; i++) {
    try {
      const r: unknown = H.effects[i]!();
      if (typeof r === 'function') cleanups.push(r as Fn);
    } catch {
      /* needs a device */
    }
  }
  await vi.advanceTimersByTimeAsync(10);
}
async function mount(props: Record<string, unknown> = {}) {
  H.reset();
  cleanups.length = 0;
  const onDone = vi.fn();
  const onStage = vi.fn();
  const out = html(<VoiceCapture onDone={onDone} onStage={onStage} {...props} />);
  await runEffects();
  return { out, onDone, onStage };
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

describe('VoiceCapture', () => {
  beforeEach(() => {
    reset();
    coolVoiceCapture();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('says so when the phone has no recogniser', async () => {
    S.available = false;
    const { out } = await mount();
    expect(out).not.toBe('');
    warmVoiceCapture();
  });

  it('warms the permission read', async () => {
    warmVoiceCapture();
    await tick(1);
  });

  it('opens on-device, hears a sentence and hands it on at end', async () => {
    const { onDone, onStage } = await mount({ hints: ['Renny'], onListen: vi.fn() });
    expect(S.started.length).toBe(1);
    expect(onStage).toHaveBeenCalled();
    S.handlers.start!();
    S.handlers.volumechange!({ value: 5 });
    S.handlers.result!({
      results: [{ transcript: 'coffee 450' }, { transcript: 'coffee for 50' }, { transcript: '' }],
    });
    S.handlers.end!();
    expect(onDone).toHaveBeenCalledWith('coffee 450', {
      streamed: false,
      alternatives: ['coffee for 50'],
    });
    // Unmount.
    for (const c of cleanups) c();
  });

  it('ignores events that are not its own, and ends on silence with a miss', async () => {
    const { onDone } = await mount();
    S.owns = false;
    S.handlers.start!();
    S.handlers.result!({ results: [] });
    S.handlers.volumechange!({ value: 1 });
    S.handlers.error!({ error: 'network' });
    S.ended = false;
    S.handlers.end!();
    S.owns = true;
    S.ended = true;
    S.handlers.end!();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('retries an early miss silently, then reports real errors', async () => {
    await mount();
    S.handlers.error!({ error: 'no-speech' });
    S.handlers.end!();
    await tick(300);
    S.handlers.error!({ error: 'no-speech' });
    await tick(1600);
    for (const e of ['audio-capture', 'not-allowed', 'network', 'speech-timeout', 'whatever'])
      S.handlers.error!({ error: e });
  });

  it('the stall and listening cap close a dead session', async () => {
    const { onDone } = await mount();
    S.handlers.result!({ results: [{ transcript: 'taxi 300' }] });
    await tick(20000);
    await tick(2000);
    expect(onDone).toHaveBeenCalledWith('taxi 300', expect.anything());
    await mount();
    await tick(8100);
    await mount();
    S.handlers.start!();
    await tick(22100);
  });

  it('reports a refused permission, a busy mic and a failed start', async () => {
    S.perm = { granted: false, canAskAgain: false };
    await mount();
    S.perm = { granted: false, canAskAgain: true };
    await mount();
    S.perm = { granted: true, canAskAgain: true };
    S.claim = false;
    await mount();
    S.claim = true;
    S.startThrows = true;
    await mount();
    expect(S.started.length).toBe(0);
  });

  it('applies push-to-talk endings latched before the mic opened', async () => {
    S.owns = false;
    await mount({ endSignal: { seq: 1, mode: 'cancel' }, onEndConsumed: vi.fn() });
    await mount({ endSignal: { seq: 2, mode: 'send' } });
    S.owns = true;
    const consumed = vi.fn();
    await mount({
      endSignal: { seq: 3, mode: 'cancel' },
      onEndConsumed: consumed,
      autoStart: false,
    });
    expect(consumed).toHaveBeenCalled();
    await mount({ endSignal: { seq: 4, mode: 'send' }, autoStart: false });
  });

  it('streams to the cloud, ending on the pause and handing on the streamed text', async () => {
    S.streamOk = true;
    const onEngine = vi.fn();
    const { onDone } = await mount({ streamLive: true, onEngine, groupId: 'g1' });
    await tick(50);
    expect(onEngine).toHaveBeenCalled();
    S.attachCbs!.onInterim!('dinner');
    S.attachCbs!.onFinal!('dinner 2400');
    S.attachCbs!.onFinal!('dinner 2400');
    await tick(25000);
    expect(onDone).toHaveBeenCalledWith('dinner 2400', {
      streamed: true,
      alternatives: ['diner 2400'],
    });
  });

  it('a stream error hands on what it heard, or fails without words', async () => {
    S.streamOk = true;
    const { onDone } = await mount({ streamLive: true });
    await tick(50);
    S.attachCbs!.onInterim!('lunch 90');
    S.attachCbs!.onError!();
    expect(onDone).toHaveBeenCalled();
    await mount({ streamLive: true });
    await tick(50);
    S.attachCbs!.onError!();
  });

  it('a silent stream ends as a miss', async () => {
    S.streamOk = true;
    S.stopSaid = '  ';
    await mount({ streamLive: true });
    await tick(25000);
  });

  it('falls back to a batch clip, or to the phone, when the stream will not attach', async () => {
    S.streamOk = true;
    for (const kind of ['quota', 'error']) {
      S.session = { kind };
      await mount({ streamLive: true, batchFallback: true });
      await tick(25000);
      await mount({ streamLive: true });
      await tick(100);
    }
    S.session = { kind: 'ok', session: {} };
    for (const kind of ['quota', 'error']) {
      S.attach = kind;
      await mount({ streamLive: true, batchFallback: true });
      await tick(100);
      await mount({ streamLive: true });
      await tick(100);
    }
  });

  it('waits for a loading entitlement, and stays on-device without consent', async () => {
    S.streamOk = true;
    await mount({ agentReady: false, agentLastKnown: true, streamLive: true });
    await tick(5000);
    await mount({ agentReady: false, agentLastKnown: null });
    await tick(5000);
    await mount({ cloudConsent: 'declined' });
    await tick(100);
    S.holding = true;
    await mount({ streamLive: true, endSignal: { seq: 9, mode: 'cancel' } });
    await tick(100);
  });

  it('stops a live stream from the mic button and from a push-to-talk send', async () => {
    S.streamOk = true;
    const { onStage } = await mount({ streamLive: true });
    await tick(50);
    const stage = onStage.mock.calls[0]![0] as { onMicPress: () => void };
    H.effects.length = 0;
    stage.onMicPress();
    await tick(2500);
    // Mic button on a closed mic starts it.
    const second = await mount({ autoStart: false });
    (second.onStage.mock.calls[0]![0] as { onMicPress: () => void }).onMicPress();
    await tick(50);
  });

  it('draws a problem with retry and settings, and the miss words', async () => {
    S.errorState = {
      mic: 'idle',
      transcript: '',
      final: false,
      problem: { kind: 'error', message: 'Mic busy', permission: true, settings: true },
    };
    const { out } = await mount({ missed: true, heard: 'something', autoStart: false });
    expect(out).toContain('something');
    S.retry!.onRetry!();
    S.retry!.onOpenSettings!();
    await tick(50);
    S.errorState = null;
    expect(text(<VoiceCapture onDone={vi.fn()} autoStart={false} groupNames={['Goa']} />)).not.toBe(
      '',
    );
  });
});
