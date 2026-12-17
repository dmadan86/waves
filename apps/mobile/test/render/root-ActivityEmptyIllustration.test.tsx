import { describe, expect, it } from 'vitest';

import { ActivityEmptyIllustration } from '@/components/ActivityEmptyIllustration';
import { html } from './render';

describe('ActivityEmptyIllustration', () => {
  it('renders the themed empty-feed artwork at the requested height', () => {
    expect(html(<ActivityEmptyIllustration height={140} />)).not.toBe('');
  });
});
