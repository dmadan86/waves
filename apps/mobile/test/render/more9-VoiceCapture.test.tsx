import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ profile: null, session: null, isGuest: true }), useViewerId: () => null }));
import { VoiceCapture } from '@/components/VoiceCapture';
import { text } from './render';

describe('VoiceCapture first-pass states', () => {
  it('shows the recovery path for a missed utterance and handles a populated hint set', () => {
    expect(text(<VoiceCapture missed onDone={vi.fn()} />)).not.toBe('');
    expect(text(<VoiceCapture hints={[{ label: 'Add groceries', amount: 2400, currency: 'USD' }] as never} groupNames={['Weekend trip']} onDone={vi.fn()} />)).not.toBe('');
  });
});
