/**
 * ValueTick: still on first mount, ticks the new figure in when it changes, still under reduced motion.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TICK_MS, ValueTick } from '../src/components/standard/ValueTick';
import { renderHook, type FakeElement } from './support/fakeReact';

vi.mock('react', async () => (await import('./support/fakeReact')).reactModule());
vi.mock('react/jsx-runtime', async () => (await import('./support/fakeReact')).jsxModule());

const env = vi.hoisted(() => ({ reduce: false }));
vi.mock('../src/lib/reducedMotion', () => ({ useReducedMotion: () => env.reduce }));
vi.mock('../src/lib/anim', () => ({ EASE_OUT: 'ease-out' }));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'Animated.View' },
  withTiming: (to: number, config: unknown) => ({ timing: to, config }),
}));

beforeEach(() => {
  env.reduce = false;
});

const render = (value: string) =>
  renderHook((p: string) => ValueTick({ value: p, children: p }), {
    props: value,
  });

describe('ValueTick', () => {
  it('stays still on first mount, then ticks a changed figure in', () => {
    const hook = render('₹100');
    let el = hook.result.current as FakeElement;
    expect(el.type).toBe('Animated.View');
    expect(el.props.entering).toBeUndefined();

    hook.rerender('₹250');
    el = hook.result.current as FakeElement;
    expect(el.key ?? el.props.key).toBe('₹250');
    const frame = (
      el.props.entering as () => {
        initialValues: unknown;
        animations: { opacity: unknown };
      }
    )();
    expect(frame.initialValues).toEqual({ opacity: 0, transform: [{ translateY: 4 }] });
    expect(frame.animations.opacity).toEqual({
      timing: 1,
      config: { duration: TICK_MS, easing: 'ease-out' },
    });
  });

  it('never animates under reduced motion', () => {
    env.reduce = true;
    const hook = render('₹100');
    hook.rerender('₹250');
    expect((hook.result.current as FakeElement).props.entering).toBeUndefined();
  });
});
