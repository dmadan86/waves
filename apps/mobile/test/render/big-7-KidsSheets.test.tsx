import { describe, expect, it, vi } from 'vitest';
import { GenerateSheet } from '@/components/kids/KidsSheets';
import { html } from './render';
vi.mock('@waves/ui', async (load) => ({
  ...(await load<typeof import('@waves/ui')>()),
  Sheet: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }) }));

describe('KidsSheets', () => {
  it('renders term generation controls for the available room', () => {
    const out = html(
      <GenerateSheet currency="USD" room={4} onSave={async () => {}} onClose={() => {}} />,
    );
    expect(out.toLowerCase()).toContain('first due date');
    expect(out.toLowerCase()).toContain('add these terms');
  });
});
