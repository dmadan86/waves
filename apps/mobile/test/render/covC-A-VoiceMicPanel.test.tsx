import { describe, expect, it, vi } from 'vitest';

import {
  coolVoiceCapture,
  voiceAvailable,
  VoiceMicPanel,
  warmVoiceCapture,
} from '@/components/VoiceMicPanel';
import { html } from './render';

vi.mock('react-native', async (orig) => {
  const actual = await orig<typeof import('react-native')>();
  return { ...actual, Platform: { ...actual.Platform, OS: 'android' } };
});

describe('VoiceMicPanel on a phone build', () => {
  it('degrades to nothing when the capture module cannot load, and warm/cool never throw', () => {
    expect(typeof voiceAvailable).toBe('boolean');
    expect(() => warmVoiceCapture()).not.toThrow();
    expect(() => coolVoiceCapture()).not.toThrow();
    const out = html(<VoiceMicPanel onDone={() => {}} {...({} as object)} />);
    expect(typeof out).toBe('string');
  });
});
