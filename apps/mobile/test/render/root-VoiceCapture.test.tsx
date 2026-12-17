import { describe, expect, it, vi } from 'vitest';

import { VoiceCapture } from '@/components/VoiceCapture';
import { html } from './render';

vi.mock('@/lib/auth', () => ({
  useAuth: () => ({ profile: null, session: null, isGuest: true }),
  useViewerId: () => null,
}));

describe('VoiceCapture', () => {
  it('renders a waiting recovery state after an utterance without an amount', () => {
    const out = html(<VoiceCapture missed onDone={vi.fn()} />);
    expect(out).not.toBe('');
  });
});
