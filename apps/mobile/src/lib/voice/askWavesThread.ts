/**
 * The Ask Waves thread: finished turns of the voice screen, oldest first. Each
 * turn is what the person said and, when Waves had a plain line to say back
 * (an answer, "Added Coffee 80"), that line. The live turn is not here: it is
 * the screen's own state, so the thread only ever grows when a turn is closed.
 */

export interface ThreadMessage {
  id: number;
  role: 'user' | 'waves';
  text: string;
}

export interface Thread {
  next: number;
  messages: ThreadMessage[];
}

export const emptyThread: Thread = { next: 1, messages: [] };

/** Close a turn. Empty words add nothing; an empty reply adds only the user's line. */
export function closeTurn(thread: Thread, said: string, reply?: string | null): Thread {
  const user = said.trim();
  if (!user) return thread;
  const messages = [...thread.messages, { id: thread.next, role: 'user' as const, text: user }];
  const line = reply?.trim();
  if (line) messages.push({ id: thread.next + 1, role: 'waves', text: line });
  return { next: thread.next + 2, messages };
}

/** One line per expense saved during a turn: "Coffee · ₹80 · Goa trip". */
export function addedLines(
  items: readonly { description: string; amountText: string; where: string }[],
): string | null {
  const lines = items.map((i) =>
    [i.description.trim(), i.amountText, i.where.trim()].filter(Boolean).join(' · '),
  );
  return lines.length ? lines.join('\n') : null;
}
