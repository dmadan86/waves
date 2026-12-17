import { describe, expect, it } from 'vitest';
import { HoldRecorder } from '@/components/voice/HoldRecorder';
import { html } from './render';

describe('HoldRecorder SSR states', () => {
  it('draws nothing itself (it only records), whatever the finish flag', () => {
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
