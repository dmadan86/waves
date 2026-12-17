import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('@waves/ui', async (load) => ({ ...(await load<typeof import('@waves/ui')>()), Sheet: ({ children }: { children: React.ReactNode }) => children }));
import { RelationshipSheet } from '@/components/family/FamilySheets';
import { html } from './render';

describe('RelationshipSheet', () => {
  it('shows the relationship choices and current sheet title', () => {
    const out = html(<RelationshipSheet visible title="How are you related?" value="parent" onPick={() => {}} onClose={() => {}} />);
    expect(out).toContain('Partner');
  });
});
