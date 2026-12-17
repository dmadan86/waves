import { describe, expect, it } from 'vitest';
import { TabHeader, TabIconButton } from '@/components/home/TabHeader';
import { html } from './render';

describe('TabHeader', () => {
  it('renders its leading content and child actions', () => {
    expect(
      html(
        <TabHeader left={<span>Personal</span>}>
          <TabIconButton icon="search" label="Search" dot onPress={() => {}} />
        </TabHeader>,
      ),
    ).toContain('Personal');
    expect(
      html(
        <TabHeader left={<span>Personal</span>}>
          <TabIconButton icon="search" label="Search" dot onPress={() => {}} />
        </TabHeader>,
      ),
    ).toContain('Search');
  });
});
