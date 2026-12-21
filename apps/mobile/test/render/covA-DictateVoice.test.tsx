// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Linking } from 'react-native';

import { DictateVoice } from '@/components/DictateVoice';
import { activeStrings } from '@/i18n';
import { cleanup, flush, mount, press } from './covA-dom';

type Handler = (event: never) => void;
const s = vi.hoisted(() => ({
  available: true as boolean | 'throw',
  handlers: new Map<string, Handler[]>(),
  start: vi.fn(),
  owns: true,
  claim: true,
  ended: true,
  permission: { granted: true, canAskAgain: true },
  release: vi.fn(),
  stop: vi.fn(),
  errored: vi.fn(),
}));
vi.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: {
    isRecognitionAvailable: () => {
      if (s.available === 'throw') throw new Error('no module');
      return s.available;
    },
    start: (...a: unknown[]) => s.start(...a),
    stop: vi.fn(),
    abort: vi.fn(),
  },
  useSpeechRecognitionEvent: (name: string, handler: Handler) => {
    const list = s.handlers.get(name) ?? [];
    list.push(handler);
    s.handlers.set(name, list);
  },
}));
vi.mock('@/lib/micPermission', () => ({ ensureMicPermission: async () => s.permission }));
vi.mock('@/lib/speechService', () => ({ androidSpeechService: () => undefined }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));
vi.mock('@/lib/speechMic', () => ({
  speechMic: {
    attach: vi.fn(),
    owns: () => s.owns,
    release: (...a: unknown[]) => s.release(...a),
    acquire: async () => s.claim,
    errored: (...a: unknown[]) => s.errored(...a),
    ended: () => s.ended,
    stop: (...a: unknown[]) => s.stop(...a),
    opened: vi.fn(),
  },
}));

const t = activeStrings().misc;
/** The newest registration of an event handler (the last render's closure). */
const fire = async (name: string, event: unknown) => {
  const list = s.handlers.get(name) ?? [];
  const { act } = await import('react');
  await act(async () => list[list.length - 1]?.(event as never));
};

beforeEach(() => {
  s.available = true;
  s.handlers.clear();
  s.owns = true;
  s.claim = true;
  s.ended = true;
  s.permission = { granted: true, canAskAgain: true };
  s.start.mockReset();
  s.release.mockReset();
  s.stop.mockReset();
});
afterEach(cleanup);

describe('DictateVoice', () => {
  it('starts listening, merges results onto the field, and stops', async () => {
    const onChange = vi.fn();
    const m = await mount(<DictateVoice value="Dinner" onChange={onChange} hints={['Ravi']} />);
    await press(t.dictateNote);
    await flush();
    expect(s.start).toHaveBeenCalledTimes(1);
    expect(s.start.mock.calls[0]![0].contextualStrings).toEqual(['Ravi']);
    expect(m.text()).toContain(t.listening);
    await fire('result', { results: [{ transcript: 'with Ravi' }] });
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls[0]![0]).toContain('with Ravi');
    await press(t.stopDictating);
    expect(s.stop).toHaveBeenCalled();
    await fire('end', {});
    expect(m.text()).not.toContain(t.listening);
  });

  it('ignores events it does not own', async () => {
    const onChange = vi.fn();
    await mount(<DictateVoice value="" onChange={onChange} />);
    s.owns = false;
    s.ended = false;
    await fire('result', { results: [] });
    await fire('error', { error: 'no-speech' });
    await fire('end', {});
    expect(onChange).not.toHaveBeenCalled();
    expect(s.errored).not.toHaveBeenCalled();
  });

  it('reports a recogniser error under a full mic, and to the host of a compact one', async () => {
    const m = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    await press(t.dictateNote);
    await fire('error', { error: 'no-speech' });
    expect(m.text()).toContain(t.dictationErrors.noSpeech);
    await cleanup();
    const onError = vi.fn();
    const c = await mount(<DictateVoice value="" onChange={vi.fn()} compact onError={onError} />);
    await press(t.dictateNote);
    await fire('error', { error: 'network' });
    expect(onError).toHaveBeenCalledWith(t.dictationErrors.network);
    expect(c.text()).not.toContain(t.dictationErrors.network);
  });

  it('explains a refused or blocked mic and links to settings', async () => {
    s.permission = { granted: false, canAskAgain: true };
    const m = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    await press(t.dictateNote);
    await flush();
    expect(m.text()).toContain(t.micPermission);
    expect(s.start).not.toHaveBeenCalled();
    const open = vi.fn(async () => undefined);
    (Linking as unknown as { openSettings: () => Promise<void> }).openSettings = open;
    await press(t.micPermission);
    expect(open).toHaveBeenCalled();
    await cleanup();
    s.permission = { granted: false, canAskAgain: false };
    const b = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    await press(t.dictateNote);
    await flush();
    expect(b.text()).toContain(t.micBlocked);
  });

  it('says dictation failed when the native start throws, and does nothing unclaimed', async () => {
    s.start.mockImplementation(() => {
      throw new Error('busy');
    });
    const m = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    await press(t.dictateNote);
    await flush();
    expect(m.text()).toContain(t.dictationFailed);
    await cleanup();
    s.claim = false;
    s.start.mockReset();
    await mount(<DictateVoice value="" onChange={vi.fn()} />);
    await press(t.dictateNote);
    await flush();
    expect(s.start).not.toHaveBeenCalled();
  });

  it('hides the mic on a phone with no recogniser', async () => {
    s.available = false;
    const a = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    expect(a.el.innerHTML).toBe('');
    s.available = 'throw';
    const b = await mount(<DictateVoice value="" onChange={vi.fn()} />);
    expect(b.el.innerHTML).toBe('');
  });
});
