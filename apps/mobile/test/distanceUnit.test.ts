import { describe, expect, it } from 'vitest';

import { activeStrings } from '@/i18n';
import { distanceLabels } from '@/lib/distanceUnit';

describe('distanceLabels', () => {
  const t = activeStrings();
  it('names kilometres and miles', () => {
    expect(distanceLabels(t, 'km').ratePer).toBe(t.company.formRatePerKm);
    expect(distanceLabels(t, 'mi').ratePer).toBe(t.company.formRatePerMile);
    expect(distanceLabels(t, 'mi').mileageAt).toContain('mi');
    expect(distanceLabels(t, 'mi').short).toBe('mi');
  });
});
