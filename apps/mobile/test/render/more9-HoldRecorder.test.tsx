import { describe, expect, it } from 'vitest';
import { HoldRecorder } from '@/components/voice/HoldRecorder';
import { html } from './render';

describe('HoldRecorder SSR states', () => {
  it('does not start a recognizer or expose transcript text during the first render', () => {
    expect(html(<HoldRecorder finish={false} onWords={() => {}} onDone={() => {}} />)).toBe('');
    expect(
      html(
        <HoldRecorder
          finish
          cloud={{ consented: true } as never}
          hints={['coffee'] as never}
          onWords={() => {}}
          onDone={() => {}}
        />,
      ),
    ).toBe('');
  });
});
