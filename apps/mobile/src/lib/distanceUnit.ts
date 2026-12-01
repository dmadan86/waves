/** Company mileage labels for the unit an entry (or the company) uses. Rates are per one unit. */
import type { DistanceUnit } from '@waves/core';

import type { UiStrings } from '@/i18n';

export function distanceLabels(t: UiStrings, unit: DistanceUnit) {
  const mi = unit === 'mi';
  return {
    distance: mi ? t.company.formDistanceMi : t.company.formDistance,
    ratePer: mi ? t.company.formRatePerMile : t.company.formRatePerKm,
    mileageAt: mi ? t.company.mileageAtMi : t.company.mileageAt,
    needDistance: mi ? t.company.needDistanceMi : t.company.needDistance,
    needRate: mi ? t.company.needMileageRateMi : t.company.needMileageRate,
    rateRow: mi ? t.company.mileageRateMi : t.company.mileageRate,
    short: mi ? t.company.unitMi : t.company.unitKm,
  };
}
