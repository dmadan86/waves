/**
 * The column step of an import, without React: remembering the person's
 * mapping per header row, and reading a whole file a slice at a time.
 *
 * A mapping the person corrected is kept on this phone under the header row's
 * signature, so the next export from the same app reads in one tap. Only the
 * column choices are kept, never anything from the file itself.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  ledgerParseSteps,
  restoreLedgerMapping,
  storableLedgerMapping,
  type LedgerCell,
  type LedgerDetection,
  type LedgerMapping,
  type LedgerParse,
  type LedgerParseOptions,
} from '@waves/core';

const keyFor = (signature: string): string => `waves.ledgerImport.columns.${signature}`;

/** The mapping kept for this header row, when it still fits the file. */
export async function loadSavedColumns(detection: LedgerDetection): Promise<LedgerMapping | null> {
  if (detection.mapping.headerRow < 0) return null;
  try {
    const raw = await AsyncStorage.getItem(keyFor(detection.signature));
    return raw ? restoreLedgerMapping(JSON.parse(raw), detection) : null;
  } catch {
    return null;
  }
}

export async function saveColumns(
  detection: LedgerDetection,
  mapping: LedgerMapping,
): Promise<void> {
  if (detection.mapping.headerRow < 0) return;
  await AsyncStorage.setItem(
    keyFor(detection.signature),
    JSON.stringify(storableLedgerMapping(mapping)),
  );
}

/**
 * Read the whole file, letting the screen paint between slices so a 20,000-row
 * history keeps its progress moving. Never throws.
 */
export async function parseInSlices(
  rows: readonly (readonly LedgerCell[])[],
  mapping: LedgerMapping,
  options: LedgerParseOptions,
  deps: {
    readonly yieldToUi: () => Promise<void>;
    readonly onProgress?: (done: number, total: number) => void;
  },
): Promise<LedgerParse> {
  const steps = ledgerParseSteps(rows, mapping, options);
  const total = Math.max(1, rows.length - mapping.headerRow - 1);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
    deps.onProgress?.(Math.min(next.value, total), total);
    await deps.yieldToUi();
  }
}
