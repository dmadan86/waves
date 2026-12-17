import { describe, expect, it } from 'vitest';

import { GroupTypeTag } from '@/components/GroupTypeTag';
import { GroupType } from '@/data/types';
import { text } from './render';

describe('GroupTypeTag', () => {
  it('shows the custom group label in the tag', () => {
    expect(
      text(<GroupTypeTag tag={{ type: GroupType.Other, label: 'Book club', custom: true }} />),
    ).toContain('Book club');
  });
});
