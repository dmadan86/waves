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

/** A spreadsheet no preset recognised: somebody's own sheet, or an app we have no preset for. */
export const SPREADSHEET_IMPORT_SOURCE = 'spreadsheet';

/** The preset for Waves' own export: bringing it back is not switching from anywhere. */
const OWN_EXPORT_PRESET = 'waves';

/**
 * The tag for one import: Money Manager's, the detected app preset's id
 * ('wallet', 'ynab', ...), or 'spreadsheet'. Null for Waves' own export, which
 * marks nothing as imported.
 */
export function importSourceFor(mode: 'mm' | 'any', preset: string | null): string | null {
  if (mode === 'mm') return MM_IMPORT_SOURCE;
  if (preset === OWN_EXPORT_PRESET) return null;
  return preset ?? SPREADSHEET_IMPORT_SOURCE;
}

/** The `carried` fields that mark an entry as imported from `source`. */
export function importSourceCarried(source: string): Readonly<Record<string, unknown>> {
  return { [IMPORT_SOURCE_KEY]: source };
}

/** The import source an entry's data names, or null for an entry typed in by hand. */
export function importSourceOf(data: Readonly<Record<string, unknown>>): string | null {
  const value = data[IMPORT_SOURCE_KEY];
  return typeof value === 'string' && value !== '' ? value : null;
}
