import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
import { NewGroupMenu } from '@/components/home/NewGroupMenu';
import { html } from './render';

describe('NewGroupMenu', () => {
  it('shows the available group actions', () => {
    const out = html(<NewGroupMenu open anchor={null} onClose={() => {}} onCreate={() => {}} />);
    expect(out.toLowerCase()).toContain('create');
    expect(out.toLowerCase()).toContain('join');
  });
});
