/**
 * What the Android voice widget leaves behind, read back without any I/O.
 *
 * The widget's trampoline (`plugins/withWavesWidgets.js`) hears a sentence over
 * the home screen and writes it as one small JSON file in the app's private
 * files dir, then closes — the app never opens. The app turns each file into a
 * Review draft the next time it is open and unlocked. A file that does not read
 * cleanly is dropped rather than guessed at.
 */

import { WIDGET_SRC } from '@/lib/captureSource';
import { todayIso } from '@/lib/expenseForm';
import { heardCaptureInput, heardExpenseParts, worthFiling } from '@/lib/voiceDraftPure';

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
    ...heardCaptureInput(drop.heard, todayIso(new Date(drop.at)), currency, WIDGET_SRC),
  };
}

/**
 * Every Review draft a drop is filed as. A sentence the parser reads as
 * expenses in more than one currency ("$10 dress, 500 rupees tea") becomes one
 * draft per currency — the split the voice screen makes — sharing one
 * `voiceBatchId`, so Review folds them together. Items in one currency are one
 * summed expense (the owner rule), so they stay one draft. Anything else is the
 * single draft above.
 *
 * Every id is derived from the drop id, never random: the first draft keeps the
 * drop id itself, so a replay after a crash rewrites the same drafts rather than
 * adding more.
 */
export function widgetVoiceCaptureInputs(drop: WidgetVoiceDrop, currency: string) {
  const parts = heardExpenseParts(drop.heard, currency);
  if (parts.length < 2) return [widgetVoiceCaptureInput(drop, currency)];
  const expenseDate = todayIso(new Date(drop.at));
  const voiceBatchId = derivedId(drop.id, 'batch');
  return parts.map((part, index) => ({
    captureId: index === 0 ? drop.id : derivedId(drop.id, String(index)),
    description: part.description,
    expenseDate,
    currency: part.currency,
    amount: part.amount,
    rawText: drop.heard,
    parsed: { voiceTranscript: drop.heard, voiceBatchId, source: WIDGET_SRC },
  }));
}

/**
 * A UUID-shaped id fixed by `base` and `salt`: four FNV-1a 32-bit hashes with
 * different seeds, with the v4 version and variant bits set so it passes as a
 * uuid anywhere one is checked. Not a security boundary — only a stable name.
 */
export function derivedId(base: string, salt: string): string {
  const text = `${base.toLowerCase()}:${salt}`;
  const words = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b].map((seed) => {
    let hash = seed >>> 0;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, '0');
  });
  const hex = words.join('').split('');
  hex[12] = '4';
  hex[16] = ((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  const h = hex.join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
