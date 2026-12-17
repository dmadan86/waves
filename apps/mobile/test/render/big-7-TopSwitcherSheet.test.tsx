import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('react-native', async (load) => ({ ...(await load<typeof import('react-native')>()), Modal: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null }));
import { TopSwitcherSheet } from '@/components/standard/TopSwitcherSheet';
import { html } from './render';

describe('TopSwitcherSheet', () => {
  it('renders its title, subtitle and selectable content', () => {
    const out = html(<TopSwitcherSheet visible title="Your spaces" subtitle="Choose a space" closeLabel="Close" onClose={() => {}}><span>Family</span></TopSwitcherSheet>);
    expect(out).toContain('Your spaces');
    expect(out).toContain('Choose a space');
    expect(out).toContain('Family');
  });
});
