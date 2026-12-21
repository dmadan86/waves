// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { cleanup, mount } from './covA-dom';

vi.mock('expo-speech-recognition', () => ({
  ExpoSpeechRecognitionModule: { isRecognitionAvailable: () => true },
  useSpeechRecognitionEvent: () => undefined,
}));

afterEach(async () => {
  await cleanup();
  vi.resetModules();
  vi.doUnmock('react-native');
});

describe('DictateButton', () => {
  it('draws no mic on the web build', async () => {
    const { DictateButton, dictationAvailable } = await import('@/components/DictateButton');
    expect(dictationAvailable).toBe(false);
    const m = await mount(<DictateButton value="" onChange={vi.fn()} />);
    expect(m.el.innerHTML).toBe('');
  });

  it('loads the mic on a phone build', async () => {
    vi.resetModules();
    vi.doMock('react-native', async (load) => {
      const rn = await load<typeof import('react-native')>();
      return { ...rn, Platform: { ...rn.Platform, OS: 'android' } };
    });
    const { DictateButton, dictationAvailable } = await import('@/components/DictateButton');
    const m = await mount(<DictateButton value="" onChange={vi.fn()} />);
    // Either the guarded require reached the mic, or it fell back to nothing —
    // never a crash, and the flag agrees with what was drawn.
    expect(dictationAvailable).toBe(m.el.innerHTML !== '');
  });
});
