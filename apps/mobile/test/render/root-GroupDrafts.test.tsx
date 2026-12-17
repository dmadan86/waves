import { describe, expect, it } from 'vitest';

import { GroupDrafts } from '@/components/GroupDrafts';
import { html } from './render';

describe('GroupDrafts', () => {
  it('omits the group draft section when there are no captures', () => {
    expect(html(<GroupDrafts groupId="g1" captures={[]} />)).toBe('');
  });
});
