import { describe, expect, it, vi } from 'vitest';
import { NewGroupMenu } from '@/components/home/NewGroupMenu';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));

describe('NewGroupMenu', () => {
  it('shows the available group actions', () => {
    const out = html(<NewGroupMenu open anchor={null} onClose={() => {}} onCreate={() => {}} />);
    expect(out.toLowerCase()).toContain('create');
    expect(out.toLowerCase()).toContain('join');
  });
});
