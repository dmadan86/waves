import { describe, expect, it } from 'vitest';
import { formatVoiceDiag } from '../src/lib/voiceDiagPure';

describe('voice diagnostic display', () => {
  it('formats stream timing and failure without losing empty measurements', () => {
    expect(
      formatVoiceDiag({
        engine: 'cloud-stream',
        firstFrameMs: 12.6,
        attachMs: null,
        attachFailed: 'timeout',
        chars: null,
      }),
    ).toContain('attach failed: timeout');
    expect(
      formatVoiceDiag({
        engine: 'cloud-batch',
        firstFrameMs: null,
        attachMs: 8,
        attachFailed: null,
        chars: 14,
      }),
    ).toContain('1st frame -');
  });
  it('shows the phone service only for phone recognition', () => {
    expect(
      formatVoiceDiag({
        engine: 'phone',
        firstFrameMs: 2,
        attachMs: null,
        attachFailed: null,
        chars: 0,
        service: 'com.google.android.speech',
      }),
    ).toContain('svc speech');
  });
});
