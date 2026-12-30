/**
 * What a person uses Waves for: the answer to the one first-run question ("What brings
 * you to Waves?"). It lives in `profiles.ui_prefs`, so the phone and the web agree, and
 * it decides what is offered: business tools stay out of sight until they are wanted.
 */

export const PURPOSES = ['trip', 'flat', 'family', 'work', 'own'] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface PurposeAnswer {
  picks: Purpose[];
  /** When it was answered (ms); the newest answer wins across devices. 0: never asked. */
  at: number;
}

export const NO_PURPOSES: PurposeAnswer = { picks: [], at: 0 };

/** Read the answer out of `ui_prefs`. Answers saved before `intentAt` existed count as the oldest. */
export function purposesFromPrefs(
  prefs: Record<string, unknown> | null | undefined,
): PurposeAnswer {
  const raw = prefs?.intent;
  if (!Array.isArray(raw)) return NO_PURPOSES;
  const at = prefs?.intentAt;
  return {
    picks: raw.filter(
      (v, i): v is Purpose => (PURPOSES as readonly unknown[]).includes(v) && raw.indexOf(v) === i,
    ),
    at: typeof at === 'number' && at > 0 ? at : 1,
  };
}

/** The bag with this answer in it; every other preference is kept. */
export function prefsWithPurposes(
  prefs: Record<string, unknown>,
  answer: PurposeAnswer,
): Record<string, unknown> {
  return { ...prefs, intent: [...answer.picks], intentAt: answer.at };
}

/** Tapping a choice adds it at the end (the first pick stays the lead) or removes it. */
export const togglePurpose = (now: readonly Purpose[], key: Purpose): Purpose[] =>
  now.includes(key) ? now.filter((k) => k !== key) : [...now, key];

/** Business is offered to people who say they use Waves for it, and to anyone already in one. */
export function showsBusiness(picks: readonly Purpose[], inCompany: boolean): boolean {
  return inCompany || picks.includes('work');
}
