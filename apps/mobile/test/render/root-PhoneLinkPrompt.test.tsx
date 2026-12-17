import { describe, expect, it, vi } from 'vitest';

import { PhoneLinkPrompt } from '@/components/PhoneLinkPrompt';
import { html } from './render';

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ session: null, profile: null, isGuest: true, refresh: vi.fn() }),
}));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => false }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => false }));

describe('PhoneLinkPrompt', () => {
  it('stays hidden before a signed-in social action requests the prompt', () => {
    expect(html(<PhoneLinkPrompt />)).toBe('');
  });
});
