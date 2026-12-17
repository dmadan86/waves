import { describe, expect, it, vi } from 'vitest';

import { NotificationPrompt } from '@/components/NotificationPrompt';
import { html } from './render';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ session: null }) }));
vi.mock('@/lib/push', () => ({ pushSupported: true, PushPermission: { Granted: 'granted' } }));
vi.mock('@/lib/promptQueue', () => ({ usePromptSlot: () => false }));

describe('NotificationPrompt', () => {
  it('does not prompt on launch before a group action', () => {
    expect(html(<NotificationPrompt />)).toBe('');
  });
});
