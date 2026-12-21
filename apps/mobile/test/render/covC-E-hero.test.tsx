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
let reduced = false;
vi.mock('@/lib/reducedMotion', () => ({ useReducedMotion: () => reduced }));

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

  it('renders circles, figure lines and pill buttons and fires them', async () => {
    const press = vi.fn();
    const out = text(
      <>
        <mod.HeroActionCircle icon="add" label="Add" onPress={press} badge />
        <mod.HeroActionCircle label="Solid" onPress={press} solid ink="#123" disabled />
        <mod.HeroActionCircle label="Glyph" glyph={<></>} onPress={press} solid />
        <mod.HeroFigureLine label="Spent" trailing={<></>}>
          <></>
        </mod.HeroFigureLine>
        <mod.HeroFigureLine label="Left" colon={false}>
          <></>
        </mod.HeroFigureLine>
        <mod.HeroPillButton
          label="Pay"
          spokenLabel="Pay now"
          icon="card"
          trailingIcon="chevron-forward"
          gradient={['#111']}
          onPress={press}
          onLongPress={press}
        />
        <mod.HeroPillButton
          label="Later"
          gradient={[]}
          variant="outline"
          disabled
          onPress={press}
          style={{ margin: 1 }}
        />
      </>,
    );
    expect(out).toContain('Spent:');
    expect(out).toContain('Left');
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

  it('lays out the hero with back, icon, subtitle, actions and an overlay', async () => {
    const back = vi.fn();
    const act = vi.fn();
    const out = text(
      <mod.ScreenHero
        title="Trip"
        subtitle="3 people"
        icon="airplane"
        back={{ label: 'Back', onPress: back }}
        actions={[
          { label: 'Share', icon: 'share', onPress: act },
          { label: 'Add', icon: 'add', onPress: act, primary: true },
          { label: 'Custom', onPress: act, render: <></> },
          { label: 'CustomPrimary', onPress: act, render: <></>, primary: true },
        ]}
        overlay={{ active: true, content: <></> }}
        art={<></>}
      >
        <></>
      </mod.ScreenHero>,
    );
    expect(out).toContain('Trip');
    expect(out).toContain('3 people');
    await H.fire();
    await H.runEffects();
    expect(back).toHaveBeenCalled();
    expect(act).toHaveBeenCalled();
    H.reset();
    reduced = true;
    expect(
      text(<mod.ScreenHero title="Plain" icon="home" subtitle={<></>} gradient={['#000']} />),
    ).toContain('Plain');
    await H.runEffects();
    html(<mod.ScreenHero title="Off" overlay={{ active: false, content: <></> }} />);
    await H.runEffects();
    reduced = false;
  });
});
