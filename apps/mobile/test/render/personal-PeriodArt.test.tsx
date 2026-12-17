import { describe, expect, it } from 'vitest';
import { PeriodArt } from '@/components/personal/PeriodArt';
import { html } from './render';

describe('PeriodArt', () => {
  it('renders the artwork for each period view kind', () => {
    const kinds = (['wallet', 'calendar', 'target'] as const).map((kind) =>
      html(<PeriodArt kind={kind} />),
    );
    expect(kinds.every((out) => out !== '')).toBe(true);
    expect(new Set(kinds).size).toBe(3);
  });
});
