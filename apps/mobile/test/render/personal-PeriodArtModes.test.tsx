import { describe, expect, it } from 'vitest';
import { PeriodArt } from '@/components/personal/PeriodArt';
import { html } from './render';

describe('PeriodArt', () => {
  it('supports each illustration variant', () => {
    for (const kind of ['wallet', 'calendar', 'target'] as const)
      expect(html(<PeriodArt kind={kind} />)).toContain('width:96');
  });
});
