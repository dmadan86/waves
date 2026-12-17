import { describe, expect, it, vi } from 'vitest';
import { TopSwitcherSheet } from '@/components/standard/TopSwitcherSheet';
import { html } from './render';
vi.mock('react-native', async (load) => ({
  ...(await load<typeof import('react-native')>()),
  Modal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) =>
    visible ? children : null,
}));

describe('TopSwitcherSheet', () => {
  it('renders its title, subtitle and selectable content', () => {
    const out = html(
      <TopSwitcherSheet
        visible
        title="Your spaces"
        subtitle="Choose a space"
        closeLabel="Close"
        onClose={() => {}}
      >
        <span>Family</span>
      </TopSwitcherSheet>,
    );
    expect(out).toContain('Your spaces');
    expect(out).toContain('Choose a space');
    expect(out).toContain('Family');
  });
});
