import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: null, profile: null, isGuest: true, refresh: vi.fn() }) }));
vi.mock('@/lib/flags', () => ({ useFlagEnabled: () => false }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => false }));

import { PhoneLinkPrompt } from '@/components/PhoneLinkPrompt';
import { html } from './render';

describe('PhoneLinkPrompt', () => {
  it('stays hidden before a signed-in social action requests the prompt', () => {
    expect(html(<PhoneLinkPrompt />)).toBe('');
  });
});
