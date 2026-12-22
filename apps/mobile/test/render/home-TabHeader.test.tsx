import { describe, expect, it } from 'vitest';
import { TabIconButton } from '@/components/home/TabHeader';
import { html } from './render';

describe('TabIconButton', () => {
  it('names its icon button', () => {
    expect(html(<TabIconButton icon="search" label="Search" dot onPress={() => {}} />)).toContain(
      'Search',
    );
  });
});
