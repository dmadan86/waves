import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { InstalledPack } from '@/lib/voicePacks';
import { packFor } from '@/lib/voicePacksPure';
import { createPcmBuffer } from '@/lib/voiceStreamPure';

const native = vi.hoisted(() => ({
  load: vi.fn(),
  start: vi.fn(),
  push: vi.fn(),
  finish: vi.fn(),
  unload: vi.fn(),
}));
vi.mock('@/lib/voiceListenModule', () => ({ listenModule: () => native }));
vi.mock('@/lib/voicePacks', () => ({}));
vi.mock('@/lib/voiceStream', () => ({ ownRecorder: vi.fn(), releaseRecorder: vi.fn() }));

const { attachPack } = await import('@/lib/voiceListen');

const installed: InstalledPack = { pack: packFor('ta')!, uri: 'pack', vadUri: 'vad' };
const bytes = (...values: number[]): ArrayBuffer => new Uint8Array(values).buffer;

function recording() {
  const buffer = createPcmBuffer<ArrayBuffer>(1e6);
  let live = true;
  return {
    startedAt: 0,
    firstFrameAt: () => 0,
    buffer,
    isLive: () => live,
    stopRecorder: vi.fn(async () => {
      live = false;
    }),
    discard: vi.fn(async () => {
      live = false;
      buffer.discard();
    }),
  };
}
const handlers = () => ({ onInterim: vi.fn(), onFinal: vi.fn(), onError: vi.fn() });

beforeEach(() => {
  native.load.mockReset().mockResolvedValue(true);
  native.start.mockReset().mockResolvedValue(true);
  native.push.mockReset().mockResolvedValue('\u001f');
  native.finish.mockReset().mockResolvedValue('');
});

describe('listening with a language pack', () => {
  it('hears the words spoken before it was ready, in order, and ends clean', async () => {
    const mic = recording();
    mic.buffer.push(bytes(1, 2));
    mic.buffer.push(bytes(3, 4));
    native.push.mockResolvedValue('500\u001f ரூபா');
    native.finish.mockResolvedValue("500 ரூபாய்.'\u001f");
    const h = handlers();
    const got = await attachPack(mic, installed, ['Ravi'], h);
    if (got.kind !== 'ok') throw new Error('not attached');
    expect(native.start).toHaveBeenCalledWith('ta', ['Ravi']);
    mic.buffer.push(bytes(5, 6));
    expect(await got.live.stop()).toBe('500 ரூபாய்');
    const heard = native.push.mock.calls.flatMap(([pcm]) => [...(pcm as Uint8Array)]);
    expect(heard).toEqual([1, 2, 3, 4, 5, 6]);
    expect(h.onFinal).not.toHaveBeenCalledWith(expect.stringContaining('ரூபா'));
  });

  it('says no when the pack will not load, leaving the recording to the caller', async () => {
    native.load.mockResolvedValue(false);
    const mic = recording();
    expect((await attachPack(mic, installed, [], handlers())).kind).toBe('error');
    native.load.mockRejectedValue(new Error('gone'));
    expect((await attachPack(mic, installed, [], handlers())).kind).toBe('error');
    expect(mic.discard).not.toHaveBeenCalled();
  });

  it('reports an engine that stops mid-sentence, once', async () => {
    native.push.mockResolvedValue(null);
    const mic = recording();
    const h = handlers();
    await attachPack(mic, installed, [], h);
    mic.buffer.push(bytes(1, 2));
    await vi.waitFor(() => expect(h.onError).toHaveBeenCalledTimes(1));
    expect(mic.discard).toHaveBeenCalled();
  });

  it('never lets an earlier sentence end a later one', async () => {
    const first = await attachPack(recording(), installed, [], handlers());
    const second = await attachPack(recording(), installed, [], handlers());
    if (first.kind !== 'ok' || second.kind !== 'ok') throw new Error('not attached');
    first.live.cancel();
    await first.live.stop();
    expect(native.finish).not.toHaveBeenCalled();
    second.live.cancel();
    expect(native.finish).toHaveBeenCalledTimes(1);
  });
});
