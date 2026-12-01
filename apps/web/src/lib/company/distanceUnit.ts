import { normaliseDistanceUnit, type DistanceUnit } from '@waves/core';

/** The unit new entries use: the company's, km when an older row has none. */
export const groupDistanceUnit = (
  group: { distance_unit?: string | null } | null | undefined,
): DistanceUnit => normaliseDistanceUnit(group?.distance_unit);
