import { describe, expect, it } from 'vitest';

import { PendingMark } from '@/components/PendingMark';
import { html } from './render';

describe('PendingMark', () => {
  it('labels the pending sync state for assistive technology', () => {
    expect(html(<PendingMark size={20} />)).toContain('Not sent yet');
  });
});
