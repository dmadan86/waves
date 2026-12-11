/**
 * Where an imported ledger entry came from.
 *
 * Every entry an import writes (Money Manager today, any app's CSV next) carries
 * `importSource` in its data blob. Decoders do not know the field, so it rides in
 * `carried` and survives an edit. The server reads it for one thing only: the
 * once-ever switcher bonus (`waves_switcher_bonus_claim` counts live, synced
 * entries that carry it). The value is a short lowercase slug.
 */

export const IMPORT_SOURCE_KEY = 'importSource';

/** Realbyte's Money Manager, from its Excel export. */
export const MM_IMPORT_SOURCE = 'money_manager';

/** The `carried` fields that mark an entry as imported from `source`. */
export function importSourceCarried(source: string): Readonly<Record<string, unknown>> {
  return { [IMPORT_SOURCE_KEY]: source };
}

/** The import source an entry's data names, or null for an entry typed in by hand. */
export function importSourceOf(data: Readonly<Record<string, unknown>>): string | null {
  const value = data[IMPORT_SOURCE_KEY];
  return typeof value === 'string' && value !== '' ? value : null;
}
