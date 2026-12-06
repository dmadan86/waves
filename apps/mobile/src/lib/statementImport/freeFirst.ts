/**
 * The first statement is free. What a person sees is decided by what the server
 * says (`parse-statement` with `{ status: true }`), never by the phone alone.
 *
 *   full        Pro: read and review as always.
 *   free-first  Free, and this account has not had its one free import yet:
 *               the whole statement is read and every draft offered.
 *   teaser      Free, and the free one is used (or the server could not say): the
 *               3-row preview, then the paywall.
 */

export type ImportMode = 'full' | 'free-first' | 'teaser';

export function importMode(isPaid: boolean, freeFirst: boolean): ImportMode {
  if (isPaid) return 'full';
  return freeFirst ? 'free-first' : 'teaser';
}

/** The line under the picker for a Free person, or null for Pro. */
export function pickerNote(mode: ImportMode, freeFirst: string, freeNote: string): string | null {
  if (mode === 'full') return null;
  return mode === 'free-first' ? freeFirst : freeNote;
}
