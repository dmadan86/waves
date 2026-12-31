/**
 * Live transcription on the phone from a downloaded language pack: the same mic
 * capture as the cloud stream, with the words made here. No audio leaves the
 * phone and no connection is needed.
 *
 * Any failure is a typed "no", and the caller goes on to the phone's own
 * recogniser.
 */

import { listenModule } from '@/lib/voiceListenModule';
import type { InstalledPack } from '@/lib/voicePacks';
import { finishedText, readHeard } from '@/lib/voicePacksPure';
import {
  ownRecorder,
  releaseRecorder,
  type AttachResult,
  type CaptureInternals,
  type LiveTranscription,
  type LiveTranscriptionHandlers,
  type MicCapture,
} from '@/lib/voiceStream';
import { joinChunks } from '@/lib/voiceStreamPure';

/**
 * Which sentence the engine is on. It holds one at a time, so a handle from an
 * earlier one must not reach it again.
 */
let turn = 0;

/**
 * Listen to a running capture with `installed`: everything heard since the press
 * first, then the mic live.
 */
export async function attachPack(
  mic: MicCapture,
  installed: InstalledPack,
  hints: readonly string[],
  handlers: LiveTranscriptionHandlers,
): Promise<AttachResult> {
  const native = listenModule();
  const capture = mic as CaptureInternals;
  if (!native || !capture.isLive()) return { kind: 'error' };
  const mine = ++turn;
  try {
    if (!(await native.load(installed.uri, installed.vadUri))) return { kind: 'error' };
    if (!(await native.start(installed.pack.code, [...hints]))) return { kind: 'error' };
  } catch {
    return { kind: 'error' };
  }
  if (!capture.isLive() || mine !== turn) return { kind: 'error' };

  let heard = '';
  let settled = '';
  let finished = false;
  let waiting: ArrayBuffer[] = [];
  let working: Promise<void> | null = null;

  /** Hand over what has piled up, one call at a time, until there is none. */
  const work = async (): Promise<void> => {
    while (waiting.length > 0 && mine === turn) {
      const pcm = joinChunks(waiting);
      waiting = [];
      const answer = await native.push(pcm);
      if (answer === null) throw new Error('listener stopped');
      const text = readHeard(answer);
      heard = text.all;
      if (finished) continue;
      if (text.settled !== settled) {
        settled = text.settled;
        handlers.onFinal(settled);
      }
      handlers.onInterim(heard);
    }
  };
  const failed = (): void => {
    waiting = [];
    if (finished) return;
    finished = true;
    releaseRecorder(handle);
    void capture.discard();
    handlers.onError();
  };
  const hear = (chunk: ArrayBuffer): void => {
    waiting.push(chunk);
    working ??= work()
      .catch(failed)
      .finally(() => {
        working = null;
      });
  };

  const handle: LiveTranscription = {
    stop: async () => {
      releaseRecorder(handle);
      if (finished) return finishedText(heard);
      finished = true;
      await capture.stopRecorder();
      capture.buffer.discard();
      try {
        await working;
        // What arrived while the last call was being settled.
        await work();
        const answer = mine === turn ? await native.finish() : null;
        if (answer !== null) heard = readHeard(answer).all;
      } catch {
        // Keep the words heard so far.
      }
      return finishedText(heard);
    },
    alternatives: () => [],
    cancel: () => {
      releaseRecorder(handle);
      waiting = [];
      if (finished) return;
      finished = true;
      void capture.discard();
      if (mine === turn) void native.finish().catch(() => null);
    },
  };
  ownRecorder(handle);
  capture.buffer.attach(hear);
  return { kind: 'ok', live: handle };
}

/** Give the pack's memory back; the next sentence loads it again. */
export function coolPack(): void {
  void listenModule()
    ?.unload()
    .catch(() => false);
}
