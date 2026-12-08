/**
 * What the Android voice widget leaves behind, read back without any I/O.
 *
 * The widget's trampoline (`plugins/withWavesWidgets.js`) hears a sentence over
 * the home screen and writes it as one small JSON file in the app's private
 * files dir, then closes — the app never opens. The app turns each file into a
 * Review draft the next time it is open and unlocked. A file that does not read
 * cleanly is dropped rather than guessed at.
 */

import { todayIso } from '@/lib/expenseForm';
import { heardCaptureInput, worthFiling } from '@/lib/voiceDraftPure';

export interface WidgetVoiceDrop {
  /** Minted on the phone by the trampoline; becomes the capture id, so a replay never doubles. */
  readonly id: string;
  readonly heard: string;
  /** When it was heard (epoch ms). */
  readonly at: number;
}

/** The same cap the trampoline applies; anything longer was not written by it. */
export const MAX_HEARD = 500;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One drop file's text → a drop, or null when it is not one the trampoline wrote. */
export function parseWidgetVoiceDrop(text: string): WidgetVoiceDrop | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const { id, heard, at } = raw as Record<string, unknown>;
  if (typeof id !== 'string' || !UUID.test(id)) return null;
  if (typeof heard !== 'string') return null;
  const sentence = heard.trim();
  if (sentence.length > MAX_HEARD || !worthFiling(sentence)) return null;
  if (typeof at !== 'number' || !Number.isFinite(at) || at <= 0) return null;
  return { id: id.toLowerCase(), heard: sentence, at };
}

/**
 * The Review draft a drop is filed as: the same shape the voice screen files a
 * heard sentence as (amount and note when the on-device parser finds one clear
 * expense, else the sentence with "Amount?"), dated the day it was heard.
 */
export function widgetVoiceCaptureInput(drop: WidgetVoiceDrop, currency: string) {
  return {
    captureId: drop.id,
    ...heardCaptureInput(drop.heard, todayIso(new Date(drop.at)), currency),
    parsed: { voiceTranscript: drop.heard, source: 'widget' },
  };
}
