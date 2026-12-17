import { describe, expect, it, vi } from 'vitest';
import { PhoneLinkPrompt } from '@/components/PhoneLinkPrompt';
import { html } from './render';
vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: null, profile: null, isGuest: true, refresh: vi.fn() }),
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => false }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => false }));

describe('PhoneLinkPrompt', () => {
  it('stays out of the first render until a signed-in user requests it', () => {
    expect(html(<PhoneLinkPrompt />)).toBe('');
  });
});
