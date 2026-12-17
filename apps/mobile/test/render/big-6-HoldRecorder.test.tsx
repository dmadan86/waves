import { describe, expect, it } from 'vitest';
import { HoldRecorder } from '@/components/voice/HoldRecorder';
import { html } from './render';

describe('HoldRecorder', () => {
  it('mounts without opening a native recognizer during server render', () => {
    const out = html(<HoldRecorder finish={false} onWords={() => {}} onDone={() => {}} />);
    expect(out).toBe('');
  });
});
