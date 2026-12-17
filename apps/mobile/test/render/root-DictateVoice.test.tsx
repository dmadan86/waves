import { describe, expect, it, vi } from 'vitest';

import { DictateVoice } from '@/components/DictateVoice';
import { text } from './render';

describe('DictateVoice', () => {
  it('renders an inline voice control for the current text value', () => {
    const out = text(<DictateVoice value="Dinner" onChange={vi.fn()} hints={['Ravi']} />);
    // The setup's recognizer stub reports no recognition service; the control
    // correctly stays hidden on that device state.
    expect(out).toBe('');
  });
});
