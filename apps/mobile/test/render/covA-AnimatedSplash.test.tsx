// @vitest-environment happy-dom
import { Platform } from 'react-native';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { cleanup, flush, mount } from './covA-dom';

const h = vi.hoisted(() => ({
  ready: true,
  reduce: true,
  mark: vi.fn(),
  hide: vi.fn(async () => undefined),
}));

vi.mock('expo-splash-screen', () => ({ hideAsync: h.hide }));
vi.mock('@/lib/launchReady', () => ({ useLaunchReady: () => h.ready }));
vi.mock('@/lib/startupMarks', () => ({ startupMark: h.mark }));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => h.reduce }));
vi.mock('@/components/WaveMark', () => ({ WaveMark: () => <div data-testid="wave-mark" /> }));

let AnimatedSplash: typeof import('@/components/AnimatedSplash').AnimatedSplash;

beforeAll(async () => {
  // The overlay only exists on a phone; the module reads the platform at load.
  (Platform as { OS: string }).OS = 'android';
  ({ AnimatedSplash } = await import('@/components/AnimatedSplash'));
});
afterAll(() => {
  (Platform as { OS: string }).OS = 'web';
});
afterEach(cleanup);

describe('AnimatedSplash on a phone', () => {
  it('paints the mark, then lifts once the app is ready', async () => {
    h.ready = true;
    h.reduce = true;
    const m = await mount(<AnimatedSplash />);
    expect(m.el.querySelector('[data-testid="wave-mark"]')).not.toBeNull();
    await flush(10);
    expect(h.hide).toHaveBeenCalled();
    expect(h.mark).toHaveBeenCalledWith('splashLift');
    // Hold, two frames, then the fade's guard timer finishes it.
    await flush(1100);
    expect(m.el.innerHTML).toBe('');
  });

  it('keeps the field up while the app is not ready and the sweep plays', async () => {
    vi.clearAllMocks();
    h.ready = false;
    h.reduce = false;
    const m = await mount(<AnimatedSplash />);
    await flush(10);
    // Not ready and still sweeping: nothing lifts.
    expect(h.mark).not.toHaveBeenCalled();
    expect(m.el.querySelector('[data-testid="wave-mark"]')).not.toBeNull();
    await m.unmount();
  });
});
