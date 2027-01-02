/**
 * How a new Ask Waves answer comes on screen. An answer worked out on the phone is ready in the
 * same instant as its question, which reads as a page swap, not a reply. So it is held for a short
 * beat behind the "Thinking" card, then arrives. An answer that really took time is never held.
 */

import type { AskMessage } from './types';

/** How long an instant answer is held. Long enough to be seen, short enough not to be a wait. */
export const HOLD_MS = 650;

/**
 * The newest message's id while it should be held, else null. `releasedId` is the last one let
 * through. Only the newest is ever held, so asking again at once shows the one before it in full.
 */
export function heldAnswerId(
  messages: readonly AskMessage[],
  openedAt: number,
  releasedId: string | null,
): string | null {
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'answer' || last.at < openedAt || last.id === releasedId) return null;
  // The model and an export already showed "Thinking" while they worked.
  if (last.source === 'ai' || last.source === 'export') return null;
  // A nudge that follows another answer comes with it.
  return messages[messages.length - 2]?.role === 'question' ? last.id : null;
}
