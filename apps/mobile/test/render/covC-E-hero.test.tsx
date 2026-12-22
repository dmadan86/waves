import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as Plain from '@/components/ScreenHero';
import * as Scenic from '@/components/ScenicScreenHero';
import * as H from './covC-harness';
import { html, text } from './render';

vi.mock('react', async (orig) => (await import('./covC-harness')).patchReact(await orig()));
vi.mock('react-native', async (orig) =>
  (await import('./covC-harness')).patchRN(await orig(), await vi.importActual('react')),
);
vi.mock('react-native-gesture-handler', async () =>
  (await import('./covC-harness')).gestureModule(await vi.importActual('react')),
);

const statusBar = vi.hoisted(() => vi.fn());
vi.mock('expo-status-bar', () => ({ setStatusBarStyle: statusBar, StatusBar: () => null }));
vi.mock('expo-router', () => ({
  useFocusEffect: (cb: () => (() => void) | void) => {
    const clean = cb();
    if (typeof clean === 'function') clean();
  },
  useRouter: () => ({}),
}));
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => false }));

function StatusBarProbe({
  mod,
  style,
}: {
  mod: { useHeroStatusBar: (style?: 'light' | 'dark') => void };
  style?: 'light' | 'dark';
}) {
  mod.useHeroStatusBar(style);
  return null;
}

describe.each([
  ['ScreenHero', Plain],
  ['ScenicScreenHero', Scenic],
] as const)('%s', (_name, mod) => {
  beforeEach(() => H.reset());

  it('sets the status bar while focused and restores it after', () => {
    statusBar.mockClear();
    html(<StatusBarProbe mod={mod} />);
    html(<StatusBarProbe mod={mod} style="dark" />, 'dark');
    expect(statusBar).toHaveBeenCalledWith('light');
    expect(statusBar).toHaveBeenCalledWith('dark');
  });
});

describe('HeroPillButton', () => {
  beforeEach(() => H.reset());

  it('renders pill buttons and fires them', async () => {
    const press = vi.fn();
    const out = text(
      <>
        <Scenic.HeroPillButton
          label="Pay"
          spokenLabel="Pay now"
          icon="card"
          trailingIcon="chevron-forward"
          gradient={['#111']}
          onPress={press}
          onLongPress={press}
        />
        <Scenic.HeroPillButton
          label="Later"
          gradient={[]}
          variant="outline"
          disabled
          onPress={press}
          style={{ margin: 1 }}
        />
      </>,
    );
    expect(out).toContain('Pay');
    await H.fire();
    expect(press).toHaveBeenCalled();
    // Style callbacks are functions of the pressed state.
    for (const c of H.captured)
      if (typeof c.props.style === 'function') {
        (c.props.style as (s: { pressed: boolean }) => unknown)({ pressed: true });
        (c.props.style as (s: { pressed: boolean }) => unknown)({ pressed: false });
      }
  });
});
