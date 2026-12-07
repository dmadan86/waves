/**
 * A stored expense version, read back into what the form's split editor holds.
 * Pure, so the same reading serves Edit, Duplicate and "same split as last time".
 * `null` means the split is one the form cannot express (itemised), and the
 * caller says so instead of flattening it.
 */

import {
  money as coreMoney,
  parseSplitParams,
  toMajorString,
  type CurrencyCode,
  type UnitsParams,
} from '@waves/core';
import type { ExpenseVersion } from '@waves/api-client';

export type EditorKind = 'equal' | 'exact' | 'percent' | 'shares' | 'adjustment';

export interface EditorSplit {
  kind: EditorKind;
  exact: Record<string, string>;
  percent: Record<string, string>;
  weights: Record<string, string>;
  adjust: Record<string, string>;
  snapshot: UnitsParams | null;
  familyBySize: boolean;
}

const mapValues = <T>(source: Readonly<Record<string, T>>, map: (value: T) => string) =>
  Object.fromEntries(Object.entries(source).map(([id, value]) => [id, map(value)]));

export function editorFromVersion(version: ExpenseVersion): EditorSplit | null {
  const currency = version.currency as CurrencyCode;
  const out: EditorSplit = {
    kind: 'equal',
    exact: {},
    percent: {},
    weights: {},
    adjust: {},
    snapshot: null,
    familyBySize: false,
  };
  try {
    const parsed = parseSplitParams(version.split_params);
    switch (parsed.kind) {
      case 'equal':
        return out;
      case 'units':
        out.kind =
          parsed.mode === 'exact'
            ? 'exact'
            : parsed.mode === 'percent'
              ? 'percent'
              : parsed.mode === 'weights'
                ? 'shares'
                : 'equal';
        out.snapshot = parsed;
        out.familyBySize = parsed.bySize ?? false;
        out.weights = mapValues(parsed.weights ?? {}, String);
        out.percent = mapValues(parsed.basisPoints ?? {}, (value) => String(value / 100));
        out.exact = mapValues(parsed.amounts ?? {}, (value) =>
          toMajorString(coreMoney(value, currency)),
        );
        return out;
      case 'exact':
        out.kind = 'exact';
        out.exact = mapValues(parsed.amounts, (minor) => toMajorString(coreMoney(minor, currency)));
        return out;
      case 'percent':
        out.kind = 'percent';
        out.percent = mapValues(parsed.basisPoints, (bp) => String(bp / 100));
        return out;
      case 'shares':
        out.kind = 'shares';
        out.weights = mapValues(parsed.weights, String);
        return out;
      case 'adjustment':
        out.kind = 'adjustment';
        out.adjust = mapValues(parsed.adjustments, (minor) =>
          toMajorString(coreMoney(minor, currency)),
        );
        return out;
      default:
        return null;
    }
  } catch {
    return null;
  }
}
