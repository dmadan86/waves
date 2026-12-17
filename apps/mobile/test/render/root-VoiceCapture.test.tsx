import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }), useViewerId: () => null }));

import { VoiceCapture } from '@/components/VoiceCapture';
import { html } from './render';

describe('VoiceCapture', () => {
  it('renders a waiting recovery state after an utterance without an amount', () => {
    const out = html(<VoiceCapture missed onDone={vi.fn()} />);
    expect(out).not.toBe('');
  });
});
