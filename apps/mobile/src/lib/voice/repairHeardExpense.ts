/**
 * The agent sometimes returns an amount with no words ("10,000 rupees. For food." came
 * back as just "₹10,000"). The sentence still holds them, so when an expense has no
 * description, or none of a category, they are filled from the phone's own read of the
 * transcript. A description or category the agent did give is never replaced.
 */

import { guessCategory } from '@waves/core';
import { parseVoiceExpenses } from '@/lib/voiceExpense';

const GENERIC =
  /^(?:an?\s+)?(?:expense|spend|spending|payment|paid|amount|money|something|it|item)$/i;

export function isBlankDescription(text: string | null | undefined): boolean {
  const t = (text ?? '').trim();
  return t.length === 0 || GENERIC.test(t);
}

export function repairExpenseWords<
  A extends { type: string; description?: string; category?: string | null },
>(action: A, transcript: string): A {
  if (action.type !== 'add_expense' && action.type !== 'add_personal') return action;
  const needsWords = isBlankDescription(action.description);
  const needsCategory = !action.category;
  if (!needsWords && !needsCategory) return action;
  const heard = parseVoiceExpenses(transcript, []).items[0];
  if (!heard) return action;
  const note = heard.note.trim();
  const description = needsWords && note ? note : (action.description ?? '');
  const category =
    action.category ??
    heard.category ??
    (description.trim() ? guessCategory(description) : null) ??
    undefined;
  return {
    ...action,
    description,
    ...(category ? { category } : null),
  } as A;
}
